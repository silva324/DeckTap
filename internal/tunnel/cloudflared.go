// Package tunnel manages an ephemeral cloudflared "quick tunnel" (SPEC-SEC-001 §2).
//
// Lifecycle: spawn `cloudflared tunnel --url http://127.0.0.1:<port> --no-autoupdate`,
// scan stderr for the https://<name>.trycloudflare.com URL, wait for the first
// "Registered tunnel connection" so the URL is actually routable, keep draining stderr
// (a full pipe would block cloudflared), and kill the process on Stop.
package tunnel

import (
	"archive/tar"
	"bufio"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/volaroai/DeckTap/internal/procutil"
)

var (
	urlRe        = regexp.MustCompile(`https://[a-zA-Z0-9-]+\.trycloudflare\.com`)
	registeredRe = regexp.MustCompile(`(?i)registered tunnel connection`)
)

// ErrNotInstalled is returned when no cloudflared binary can be found.
var ErrNotInstalled = errors.New("cloudflared not found (macOS: brew install cloudflared · Windows: winget install --id Cloudflare.cloudflared)")

// FindBinary looks in PATH and in the usual install locations. GUI apps on macOS do
// not inherit the shell PATH, so Homebrew locations are checked explicitly.
func FindBinary(explicit string) (string, error) {
	if explicit != "" {
		if _, err := os.Stat(explicit); err != nil {
			return "", fmt.Errorf("cloudflared at %s: %w", explicit, err)
		}
		return explicit, nil
	}
	if p, err := exec.LookPath("cloudflared"); err == nil {
		return p, nil
	}
	var candidates []string
	exe, _ := os.Executable()
	exeDir := filepath.Dir(exe)
	switch runtime.GOOS {
	case "darwin":
		candidates = []string{
			filepath.Join(exeDir, "cloudflared"),
			filepath.Join(exeDir, "..", "Resources", "cloudflared"), // inside DeckTap.app
			"/opt/homebrew/bin/cloudflared", "/usr/local/bin/cloudflared",
		}
	case "windows":
		pf := os.Getenv("ProgramFiles")
		pf86 := os.Getenv("ProgramFiles(x86)")
		candidates = []string{
			filepath.Join(exeDir, "cloudflared.exe"),
			filepath.Join(pf, "cloudflared", "cloudflared.exe"),
			filepath.Join(pf86, "cloudflared", "cloudflared.exe"),
			filepath.Join(os.Getenv("LOCALAPPDATA"), "Microsoft", "WinGet", "Links", "cloudflared.exe"),
		}
	default:
		candidates = []string{filepath.Join(exeDir, "cloudflared"), "/usr/local/bin/cloudflared", "/usr/bin/cloudflared"}
	}
	for _, c := range candidates {
		if st, err := os.Stat(c); err == nil && !st.IsDir() {
			return c, nil
		}
	}

	// Autonomous dependency management: download official release if not installed
	homeDir, err := os.UserHomeDir()
	if err != nil {
		homeDir = "."
	}
	binName := "cloudflared"
	if runtime.GOOS == "windows" {
		binName = "cloudflared.exe"
	}
	// The directory name changed when verification was added, so that a binary cached
	// without it is never run again.
	cacheDir := filepath.Join(homeDir, ".decktap", "cloudflared")
	cachedPath := filepath.Join(cacheDir, binName)

	cached, statErr := os.Stat(cachedPath)
	have := statErr == nil && !cached.IsDir()
	if have && time.Since(cached.ModTime()) < refreshAfter {
		return cachedPath, nil
	}
	err = os.MkdirAll(cacheDir, 0o755)
	if err == nil {
		err = downloadRelease(latestReleaseAPI, cachedPath, runtime.GOOS, runtime.GOARCH)
	}
	if err != nil {
		if have { // an older verified copy still works, for example when offline
			return cachedPath, nil
		}
		return "", fmt.Errorf("%w (automatic download failed: %v)", ErrNotInstalled, err)
	}
	return cachedPath, nil
}

const (
	latestReleaseAPI = "https://api.github.com/repos/cloudflare/cloudflared/releases/latest"
	// refreshAfter is how old the downloaded copy may get before a newer one is fetched.
	refreshAfter    = 30 * 24 * time.Hour
	maxDownloadSize = 200 << 20
)

var downloadClient = &http.Client{Timeout: 2 * time.Minute}

func releaseAssetName(goos, goarch string) (string, error) {
	switch goos + "/" + goarch {
	case "darwin/arm64", "darwin/amd64":
		return "cloudflared-darwin-" + goarch + ".tgz", nil
	case "windows/amd64", "windows/386":
		return "cloudflared-windows-" + goarch + ".exe", nil
	case "linux/amd64", "linux/arm64":
		return "cloudflared-linux-" + goarch, nil
	}
	return "", fmt.Errorf("unsupported platform: %s/%s", goos, goarch)
}

func get(url string) (*http.Response, error) {
	req, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "DeckTap/1.0")
	resp, err := downloadClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("download request failed: %w", err)
	}
	if resp.StatusCode != http.StatusOK {
		resp.Body.Close()
		return nil, fmt.Errorf("server responded with status: %s", resp.Status)
	}
	return resp, nil
}

// downloadRelease installs the latest cloudflared at targetPath, and only if its
// SHA-256 matches the digest GitHub publishes for that release asset.
func downloadRelease(api, targetPath, goos, goarch string) error {
	assetName, err := releaseAssetName(goos, goarch)
	if err != nil {
		return err
	}
	resp, err := get(api)
	if err != nil {
		return err
	}
	var release struct {
		Assets []struct {
			Name   string `json:"name"`
			URL    string `json:"browser_download_url"`
			Digest string `json:"digest"`
		} `json:"assets"`
	}
	err = json.NewDecoder(io.LimitReader(resp.Body, 4<<20)).Decode(&release)
	resp.Body.Close()
	if err != nil {
		return fmt.Errorf("read release metadata: %w", err)
	}
	var url, want string
	for _, a := range release.Assets {
		if a.Name == assetName {
			url = a.URL
			want, _ = strings.CutPrefix(a.Digest, "sha256:")
		}
	}
	if url == "" || want == "" {
		return fmt.Errorf("release has no %s with a sha256 digest", assetName)
	}

	resp, err = get(url)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	download, err := os.CreateTemp(filepath.Dir(targetPath), "download-*")
	if err != nil {
		return err
	}
	defer os.Remove(download.Name())
	defer download.Close()
	hash := sha256.New()
	if _, err := io.Copy(io.MultiWriter(download, hash), io.LimitReader(resp.Body, maxDownloadSize)); err != nil {
		return err
	}
	if got := hex.EncodeToString(hash.Sum(nil)); !strings.EqualFold(got, want) {
		return fmt.Errorf("%s does not match its published sha256", assetName)
	}
	if _, err := download.Seek(0, io.SeekStart); err != nil {
		return err
	}

	var binary io.Reader = download
	if strings.HasSuffix(assetName, ".tgz") {
		gzr, err := gzip.NewReader(download)
		if err != nil {
			return err
		}
		defer gzr.Close()
		tr := tar.NewReader(gzr)
		for {
			header, err := tr.Next()
			if errors.Is(err, io.EOF) {
				return errors.New("archive did not contain 'cloudflared'")
			}
			if err != nil {
				return err
			}
			if filepath.Base(header.Name) == "cloudflared" {
				break
			}
		}
		binary = tr
	}

	out, err := os.CreateTemp(filepath.Dir(targetPath), "cloudflared-*")
	if err != nil {
		return err
	}
	defer os.Remove(out.Name())
	_, err = io.Copy(out, io.LimitReader(binary, maxDownloadSize))
	if cerr := out.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return err
	}
	if err := os.Chmod(out.Name(), 0o755); err != nil {
		return err
	}
	return os.Rename(out.Name(), targetPath)
}

// Start launches cloudflared and blocks until the public URL is routable or ctx expires.
func Start(ctx context.Context, binary string, localPort int, log *slog.Logger) (*Tunnel, error) {
	cmd := exec.Command(binary, "tunnel", "--url", fmt.Sprintf("http://127.0.0.1:%d", localPort), "--no-autoupdate")
	procutil.Hide(cmd)
	stderr, err := cmd.StderrPipe()
	if err != nil {
		return nil, err
	}
	cmd.Stdout = nil // /dev/null; a Go writer here would make Wait block on grandchildren
	cmd.WaitDelay = 2 * time.Second
	if err := cmd.Start(); err != nil {
		return nil, fmt.Errorf("start cloudflared: %w", err)
	}
	t := &Tunnel{cmd: cmd, done: make(chan struct{}), Provider: "cloudflared"}
	urlCh := make(chan string, 1)
	readyCh := make(chan struct{}, 1)

	var lastMu sync.Mutex
	var lastLine string
	go func() {
		sc := bufio.NewScanner(stderr)
		sc.Buffer(make([]byte, 64<<10), 1<<20)
		for sc.Scan() {
			line := sc.Text()
			log.Debug("cloudflared", "line", line)
			lastMu.Lock()
			lastLine = line
			lastMu.Unlock()
			for _, u := range urlRe.FindAllString(line, -1) {
				if !strings.HasPrefix(u, "https://api.") { // API endpoint shows up in error logs
					select {
					case urlCh <- u:
					default:
					}
				}
			}
			if registeredRe.MatchString(line) {
				select {
				case readyCh <- struct{}{}:
				default:
				}
			}
		}
	}()
	go func() {
		// Wait independently of the scanner: it closes the pipe once the process exits,
		// even if a grandchild still holds stderr open.
		err := cmd.Wait()
		if err == nil {
			err = errors.New("cloudflared exited")
		}
		time.Sleep(50 * time.Millisecond) // let the scanner record the final line
		lastMu.Lock()
		if lastLine != "" {
			err = fmt.Errorf("%w: %s", err, lastLine)
		}
		lastMu.Unlock()
		t.exitErr = err
		close(t.done)
	}()

	select {
	case t.URL = <-urlCh:
	case <-t.done:
		return nil, t.exitErr
	case <-ctx.Done():
		t.Stop()
		return nil, fmt.Errorf("cloudflared did not publish a URL: %w", ctx.Err())
	}
	t.Host = strings.TrimPrefix(t.URL, "https://")

	select { // the URL is printed before the edge connection exists
	case <-readyCh:
	case <-t.done:
		return nil, t.exitErr
	case <-ctx.Done():
		t.Stop()
		return nil, fmt.Errorf("cloudflared did not connect: %w", ctx.Err())
	}
	// Give Cloudflare's DNS a moment so the phone does not cache an NXDOMAIN.
	select {
	case <-time.After(1500 * time.Millisecond):
	case <-t.done:
		return nil, t.exitErr
	}
	return t, nil
}
