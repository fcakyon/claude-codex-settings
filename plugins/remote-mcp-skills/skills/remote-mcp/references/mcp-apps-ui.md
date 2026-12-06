# MCP Apps UI

Advertise the `io.modelcontextprotocol/ui` extension and serve MCP Apps resource content as `text/html;profile=mcp-app`. The iframe bridge protocol revision is `2026-01-26`, negotiated independently of MCP transport version. [MCP Apps specification](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx)

## Build and serve the view

1. Use `@modelcontextprotocol/ext-apps` (`2.1.0`), `@modelcontextprotocol/client` (`2.4.0`), and `vite-plugin-singlefile` (`2.3.4`). Build each widget entry as one self-contained HTML file with JS and CSS inlined. Inspect the built HTML to confirm zero dev-server URLs (`/@vite`, `localhost:`) or external `<script src>` / `<link rel="stylesheet">` tags remain. Import only plain helpers from the main web app so shared component barrels do not drag an entire UI library into the singlefile widget bundle.
2. Derive `ui://<app>/<view>-<hash>.html` from the built HTML digest and declare it as a resource. Use a template such as `ui://example/report-{build}.html` so recent builds stay reachable during rolling deploys, falling back to the current bundle only when it handles the earlier tool result shape.
3. Publish nested `_meta.ui.resourceUri` (and optional `_meta.ui.visibility` such as `["model", "app"]`) on the tool definition using `registerAppTool` and `registerAppResource` from `@modelcontextprotocol/ext-apps/server`. Do not emit the deprecated flat `_meta["ui/resourceUri"]` key in new servers. Set `csp.connectDomains` and `csp.resourceDomains` on `resources/read` `_meta.ui` with exact origins (empty arrays for fully inline views) and `prefersBorder: true` when visual separation helps. [MCP Apps resource and tool metadata](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx#resource-discovery)
4. Attach `_meta.ui.resourceUri` only to explicit show or open tools whose purpose is the view. Data tools (list, search, read, get, paging, ask) return no UI, otherwise hosts such as T3 Code re-render the same widget on every call and every transcript page. The view pages and mutates through `callServerTool` against those no-UI data tools, and several views can share one singlefile bundle by routing on the tool result shape.

## Bridge lifecycle and WebMCP interoperability

- Use React `useApp` and `useHostStyles` for the bridge and host theme. Register `ontoolinput`, `ontoolresult`, cancellation, and context-change handlers inside `onAppCreated`, since the first tool result can arrive before mount effects run.
- Declare `availableDisplayModes: ["inline", "fullscreen"]` when supported and inspect host-supported modes before requesting fullscreen. [MCP Apps SDK](https://modelcontextprotocol.github.io/ext-apps/api/)
- Use `callServerTool` for follow-up reads or user-triggered mutations through the authenticated bridge. Append paginated rows only when requested by the view, dedupe by stable ID, and reset local filters when the parent record changes.
- Use `updateModelContext` for compact state facts the next model turn needs and `openLink` for explicit user navigation, handling host declines gracefully.
- **WebMCP interoperability (`ext-apps` `2.1.0`)**: When a widget runs in a browser context exposing `document.modelContext`, `ext-apps` `2.1.0` bridges tools registered with `App.registerTool()` into WebMCP and exposes page-registered tools over the widget channel automatically.
- Keep model-visible output and view metadata within 100,000 serialized characters across `content`, `structuredContent`, and `_meta`. Paginate server-side, strip verbose arrays, and serve heavy media through grant-scoped signed links or the experimental `io.modelcontextprotocol/files` download targets without exposing signed URLs in model text or logs.

## Host theme

Map host CSS variables onto app tokens with local fallbacks inside Tailwind v4 `@theme inline`, such as `--color-canvas: var(--color-background-primary, light-dark(#f5f2ed, #0e0d0c))`. Always set `color-scheme: light dark` on `:root` so `light-dark()` tracks dark mode properly. Keep primary brand accents unmapped so hosts cannot override brand identity. Verify layout from 360 px mobile width up to fullscreen with zero horizontal overflow and apply host `safeAreaInsets` as padding. [MCP Apps host context](https://modelcontextprotocol.github.io/ext-apps/api/)
