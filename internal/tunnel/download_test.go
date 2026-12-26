package tunnel

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestDownloadReleaseVerifiesDigest(t *testing.T) {
	var tgz bytes.Buffer
	gz := gzip.NewWriter(&tgz)
	tw := tar.NewWriter(gz)
	tw.WriteHeader(&tar.Header{Name: "cloudflared", Mode: 0o755, Size: 6})
	tw.Write([]byte("binary"))
	tw.Close()
	gz.Close()

	good := func(b []byte) string { return fmt.Sprintf("sha256:%x", sha256.Sum256(b)) }
	for _, tc := range []struct {
		name, goos, asset, digest string
		body                      []byte
		ok                        bool
	}{
		{"plain binary", "linux", "cloudflared-linux-amd64", good([]byte("binary")), []byte("binary"), true},
		{"macOS archive", "darwin", "cloudflared-darwin-amd64.tgz", good(tgz.Bytes()), tgz.Bytes(), true},
		{"tampered", "linux", "cloudflared-linux-amd64", good([]byte("binary")), []byte("evil"), false},
		{"no digest", "linux", "cloudflared-linux-amd64", "", []byte("binary"), false},
		{"asset missing", "linux", "something-else", good([]byte("binary")), []byte("binary"), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var srv *httptest.Server
			srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path == "/asset" {
					w.Write(tc.body)
					return
				}
				fmt.Fprintf(w, `{"assets":[{"name":%q,"browser_download_url":%q,"digest":%q}]}`, tc.asset, srv.URL+"/asset", tc.digest)
			}))
			defer srv.Close()
			dir := t.TempDir()
			target := filepath.Join(dir, "cloudflared")
			err := downloadRelease(srv.URL, target, tc.goos, "amd64")
			got, _ := os.ReadFile(target)
			if tc.ok && (err != nil || string(got) != "binary") {
				t.Fatalf("err=%v content=%q", err, got)
			}
			if !tc.ok && (err == nil || got != nil) {
				t.Fatalf("installed %q, err=%v", got, err)
			}
			if entries, _ := os.ReadDir(dir); len(entries) > 1 {
				t.Fatalf("temporary files left behind: %v", entries)
			}
		})
	}
}
