//go:build !windows

package app

import (
	"context"
	"log/slog"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"

	"github.com/silva324/DeckTap/internal/presenter"
)

// pidCloudflared writes a stand-in that records its PID, reports a public URL after
// delay and then stays running, like the real quick tunnel.
func pidCloudflared(t *testing.T, delay string) (bin string, pids func() []int) {
	t.Helper()
	dir := t.TempDir()
	log := filepath.Join(dir, "pids")
	bin = filepath.Join(dir, "cloudflared")
	script := "#!/bin/sh\necho $$ >> '" + log + "'\nsleep " + delay +
		"\necho https://fake.trycloudflare.com >&2\necho Registered tunnel connection >&2\nexec sleep 60\n"
	if err := os.WriteFile(bin, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	return bin, func() (out []int) {
		b, _ := os.ReadFile(log)
		for _, f := range strings.Fields(string(b)) {
			n, _ := strconv.Atoi(f)
			out = append(out, n)
		}
		return out
	}
}

func aliveCount(pids []int) (n int) {
	for _, pid := range pids {
		if syscall.Kill(pid, 0) == nil {
			n++
		}
	}
	return n
}

func eventually(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for deadline := time.Now().Add(10 * time.Second); !ok(); time.Sleep(20 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatalf("timed out waiting for %s", what)
		}
	}
}

func startTunnelHost(t *testing.T, bin string) *Host {
	t.Helper()
	ctl, err := presenter.NewDemo("../pptx/testdata/demo.pptx")
	if err != nil {
		t.Fatal(err)
	}
	h := NewHost(Config{Mode: ModeTunnel, Cloudflared: bin}, ctl, slog.New(slog.DiscardHandler))
	if err := h.Start(context.Background()); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(h.Shutdown)
	return h
}

func TestLANModeClosesThePublicTunnel(t *testing.T) {
	for _, tc := range []struct{ name, delay string }{{"online", "0"}, {"still starting", "1"}} {
		t.Run(tc.name, func(t *testing.T) {
			bin, pids := pidCloudflared(t, tc.delay)
			h := startTunnelHost(t, bin)
			eventually(t, "cloudflared", func() bool {
				return len(pids()) == 1 && (tc.delay != "0" || h.Snapshot().TunnelState == TunnelOnline)
			})

			if err := h.SetMode(ModeLAN); err != nil {
				t.Fatal(err)
			}
			time.Sleep(2500 * time.Millisecond) // long enough for a stray supervisor to start another
			if n := len(pids()); n != 1 || aliveCount(pids()) != 0 {
				t.Fatalf("after switching to LAN: %d launches, %d alive; want 1 and 0", n, aliveCount(pids()))
			}
			if s := h.Snapshot(); s.TunnelState != TunnelOff || s.PublicURL != "" {
				t.Fatalf("tunnel still published: %q %q", s.TunnelState, s.PublicURL)
			}

			if err := h.SetMode(ModeTunnel); err != nil {
				t.Fatal(err)
			}
			eventually(t, "new tunnel", func() bool { return h.Snapshot().TunnelState == TunnelOnline })
			if n := aliveCount(pids()); n != 1 {
				t.Fatalf("back in tunnel mode: %d cloudflared alive, want 1", n)
			}
			h.Shutdown()
			if n := aliveCount(pids()); n != 0 {
				t.Fatalf("after shutdown: %d cloudflared alive", n)
			}
		})
	}
}
