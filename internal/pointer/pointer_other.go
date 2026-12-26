//go:build !darwin || !cgo

package pointer

// Supported reports whether this build can draw the overlay.
const Supported = false

type stubController struct{}

func newPlatform() Controller {
	return &stubController{}
}

func (s *stubController) Update(active bool, x, y float64, mode string) {}
func (s *stubController) Close()                                        {}
