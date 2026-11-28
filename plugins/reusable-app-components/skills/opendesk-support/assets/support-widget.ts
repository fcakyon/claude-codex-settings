type WidgetApi = ((command: string, ...args: unknown[]) => void) & { q?: unknown[][] };
declare global {
  interface Window {
    opendesk?: WidgetApi;
  }
}

const FOCUS_REFRESH_MS = 30_000;
let operations = Promise.resolve();

export function supportWidget({
  key,
  url,
  identityUrl,
  context,
}: {
  key: string;
  url: string;
  identityUrl: () => string;
  context: () => { accountKey?: string | null; language: string; hidden: boolean };
}) {
  let request: AbortController | undefined;
  let script: HTMLScriptElement | undefined;
  let identity: { json: string; verifiedUserId?: unknown } | undefined;
  let lastIdentityCheckAt = 0;
  let pendingReset = false;
  let stopped = false;

  const visibility = () => {
    if (stopped) return;
    const host = document.querySelector<HTMLElement>("[data-opendesk-widget]");
    if (context().hidden) window.opendesk?.("close");
    if (host) host.style.display = context().hidden ? "none" : "";
    window.opendesk?.("locale", context().language);
  };
  const clear = () => {
    pendingReset = false;
    try {
      window.opendesk?.("shutdown");
    } finally {
      window.opendesk = undefined;
      script?.remove();
      script = undefined;
      identity = undefined;
      lastIdentityCheckAt = 0;
    }
  };
  const sync = (reset = false, { forceIdentity = false } = {}) => {
    if (stopped) return;
    request?.abort();
    const controller = new AbortController();
    request = controller;
    pendingReset ||= reset;
    if (reset) {
      window.opendesk?.("close");
      const host = document.querySelector<HTMLElement>("[data-opendesk-widget]");
      if (host) host.style.display = "none";
    }
    operations = operations
      .then(async () => {
        if (stopped || controller.signal.aborted) return;
        if (pendingReset) clear();
        let account: Record<string, unknown> = {};
        const checkedIdentity = Boolean(context().accountKey || forceIdentity);
        if (checkedIdentity) {
          const response = await fetch(identityUrl(), { cache: "no-store", signal: controller.signal });
          if (!response.ok) throw Error("Support identity request failed");
          if (response.status !== 204) account = await response.json();
        }
        if (stopped || controller.signal.aborted) return;
        const nextIdentity = {
          json: JSON.stringify(account),
          verifiedUserId: account.user_id && account.user_hash ? account.user_id : undefined,
        };
        if (identity?.json !== nextIdentity.json) {
          const canUpdate = Boolean(
            identity?.verifiedUserId &&
            nextIdentity.verifiedUserId &&
            identity.verifiedUserId === nextIdentity.verifiedUserId,
          );
          if (canUpdate) {
            window.opendesk?.("update", account);
            identity = nextIdentity;
          } else {
            clear();
            const queue: unknown[][] = [];
            window.opendesk = Object.assign(
              (...args: unknown[]) => {
                queue.push(args);
              },
              { q: queue },
            );
            window.opendesk("identify", account);
            window.opendesk("locale", context().language);
            const element = document.createElement("script");
            script = element;
            element.src = `${url}/widget/v1.js`;
            element.dataset.key = key;
            element.dataset.lang = context().language;
            element.async = true;
            await new Promise<void>((resolve, reject) => {
              element.onload = () => resolve();
              element.onerror = () => {
                clear();
                reject(Error("Support widget could not load"));
              };
              document.body.append(element);
            });
            if (stopped || controller.signal.aborted) {
              clear();
              return;
            }
            identity = nextIdentity;
            window.opendesk?.("on", "open", () => sync(false, { forceIdentity: true }));
          }
        }
        if (checkedIdentity) lastIdentityCheckAt = Date.now();
        visibility();
      })
      .catch(() => {
        if (!stopped && !controller.signal.aborted) console.error("Support chat could not connect.");
      })
      .finally(() => {
        if (request === controller) request = undefined;
      });
  };
  const focus = () => {
    if (!context().accountKey && (!identity || identity.json === "{}")) return;
    if (request) return;
    if (lastIdentityCheckAt && Date.now() - lastIdentityCheckAt < FOCUS_REFRESH_MS) return;
    sync(false, { forceIdentity: true });
  };
  window.addEventListener("focus", focus);
  sync();
  return {
    sync,
    visibility,
    destroy() {
      stopped = true;
      request?.abort();
      window.removeEventListener("focus", focus);
      operations = operations.then(clear, clear);
    },
  };
}
