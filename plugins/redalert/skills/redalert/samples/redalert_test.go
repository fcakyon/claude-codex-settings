package main

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/router"
)

func TestRedalertRequest(t *testing.T) {
	r := router.NewRouter(func(w http.ResponseWriter, req *http.Request) (*core.RequestEvent, router.EventCleanupFunc) {
		e := new(core.RequestEvent)
		e.Request, e.Response = req, w
		return e, nil
	})
	bindRedalert(&core.ServeEvent{Router: r})
	r.GET("/test/{id}", func(e *core.RequestEvent) error {
		switch e.Request.PathValue("id") {
		case "bad":
			return e.BadRequestError("invalid", nil)
		case "written":
			return e.NoContent(503)
		case "ok":
			return e.NoContent(200)
		default:
			return e.InternalServerError("sensitive", nil)
		}
	})
	mux, err := r.BuildMux()
	if err != nil {
		t.Fatal(err)
	}
	in, out, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	defer in.Close()
	old := os.Stderr
	os.Stderr = out
	defer func() { os.Stderr = old }()
	for _, tc := range []struct {
		id     string
		status int
	}{{"deadline", 500}, {"cancel", 500}, {"bad", 400}, {"written", 503}, {"private", 500}, {"ok", 200}} {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest("GET", "/test/"+tc.id+"?token=sensitive", nil)
		if tc.id == "deadline" {
			ctx, cancel := context.WithDeadline(req.Context(), time.Now().Add(-time.Second))
			cancel()
			req = req.WithContext(ctx)
		}
		if tc.id == "cancel" {
			ctx, cancel := context.WithCancel(req.Context())
			cancel()
			req = req.WithContext(ctx)
		}
		mux.ServeHTTP(rec, req)
		if rec.Code != tc.status {
			t.Fatalf("response changed to %d", rec.Code)
		}
	}
	out.Close()
	got, err := io.ReadAll(in)
	if err != nil || bytes.Count(got, []byte("\n")) != 3 ||
		bytes.Count(got, []byte(`"openship":"application.failure"`)) != 3 ||
		bytes.Count(got, []byte(`"journey":"GET /test/{id}"`)) != 3 ||
		!bytes.Contains(got, []byte("http_500")) || !bytes.Contains(got, []byte("http_503")) ||
		bytes.Contains(got, []byte("sensitive")) || bytes.Contains(got, []byte("private")) {
		t.Fatalf("unexpected incident stream %q (%v)", got, err)
	}
}
