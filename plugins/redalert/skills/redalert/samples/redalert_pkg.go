package redalert

import (
	"encoding/json"
	"os"
)

// Emit writes one four-field OpenShip application.failure event to stderr.
// Use fixed operation names or mux patterns. Never pass a URL, payload or error text.
func Emit(level, journey, code string) {
	_ = json.NewEncoder(os.Stderr).Encode(map[string]any{
		"openship": "application.failure", "level": level, "journey": journey, "code": code,
	})
}
