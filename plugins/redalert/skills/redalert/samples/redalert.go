package main

import (
	"context"
	"encoding/json"
	"os"
	"strconv"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/hook"
	"github.com/pocketbase/pocketbase/tools/router"
)

// Use fixed operation names or mux patterns. Never pass a URL, payload or error text.
func redalert(level, journey, code string) {
	_ = json.NewEncoder(os.Stderr).Encode(map[string]any{
		"openship": "application.failure", "level": level, "journey": journey, "code": code,
	})
}

func bindRedalert(se *core.ServeEvent) {
	se.Router.Bind(&hook.Handler[*core.RequestEvent]{
		Priority: apis.DefaultPanicRecoverMiddlewarePriority - 1,
		Func: func(e *core.RequestEvent) error {
			err := e.Next()
			status := e.Status()
			if err != nil && !e.Written() {
				status = router.ToApiError(err).Status
			}
			if status >= 500 && e.Request.Context().Err() != context.Canceled {
				redalert("error", e.Request.Pattern, "http_"+strconv.Itoa(status))
			}
			return err
		},
	})
}
