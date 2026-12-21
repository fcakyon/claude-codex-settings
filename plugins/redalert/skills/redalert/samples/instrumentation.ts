import type { Instrumentation } from "next";

export const onRequestError: Instrumentation.onRequestError = (error, _request, context) => {
  if (!(error instanceof Error && error.name === "AbortError")) {
    console.error(JSON.stringify({ openship: "application.failure", level: "error", journey: context.routePath, code: "request_failed" }));
  }
};
