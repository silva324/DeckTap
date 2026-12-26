package presenter

import (
	"context"
	"testing"
	"time"

	"github.com/silva324/DeckTap/internal/pptx"
)

func TestWithDefaultTimeoutKeepsTheCallersDeadline(t *testing.T) {
	long, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	ctx, done := withDefaultTimeout(long, time.Second)
	defer done()
	if d, _ := ctx.Deadline(); time.Until(d) < 30*time.Second {
		t.Fatalf("deadline shortened to %v", time.Until(d))
	}
	ctx, done = withDefaultTimeout(context.Background(), time.Second)
	defer done()
	if d, ok := ctx.Deadline(); !ok || time.Until(d) > time.Second {
		t.Fatal("default timeout not applied")
	}
}

func TestMarkHidden(t *testing.T) {
	slides := []pptx.Slide{{Index: 1}, {Index: 2}, {Index: 3}}
	markHidden(slides, "2,3,")
	if slides[0].Hidden || !slides[1].Hidden || !slides[2].Hidden {
		t.Fatalf("%+v", slides)
	}
}
