# Control examples

These React examples use native controls and HeroUI v3 component names. Adapt them to the installed design system instead of installing HeroUI to copy them.

## Bad vs good: OTP verification codes

Render `3 + 3` slots backed by one native `one-time-code` input, say where the code went, and keep secondary actions as quiet links.

```tsx
// Bad: duplicate placeholder and caption, three stacked buttons
<form>
  <input type="text" placeholder="123456" className="w-full text-center" />
  <p>Enter the 6-digit code from your email.</p>
  <button type="submit">Verify</button>
  <button type="button" className="btn-outline">Resend code</button>
  <button type="button" className="btn-outline">Back to sign in</button>
</form>

// Good: no maxLength, so a pasted 123-456 survives the digit strip
<p className="text-sm text-muted">Sent to {email}</p>
<div className="otp-group">
  <input
    type="text"
    inputMode="numeric"
    autoComplete="one-time-code"
    aria-label="6-digit verification code"
    value={code}
    onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
    className="otp-native-overlay"
  />
  {[0, 1, 2, -1, 3, 4, 5].map((slot) =>
    slot < 0 ? (
      <span key="dash" className="otp-dash" aria-hidden="true" />
    ) : (
      <span key={slot} data-filled={Boolean(code[slot])} className="otp-slot">
        {code[slot] ?? ""}
      </span>
    )
  )}
</div>
```

## Bad vs good: alerts, callouts, and status blocks

A thick single-side border on a rounded box bends into a crescent. Show a status as a tinted chip with its icon and name, and set off a standalone note with a hairline top divider.

```tsx
// Bad: a flat left bar, and a rounded card with a thick left stripe
<aside className="border-s-2 border-primary ps-5">
  <h2>Maintenance tonight</h2>
  <p>Saving is paused from 02:00 to 03:00.</p>
</aside>
<div className="rounded-xl border border-l-4 border-l-warning bg-surface p-4">
  <p className="font-semibold">Pending verification</p>
</div>

// Good: a hairline top divider for the note, a tinted chip for the status
<aside className="border-t border-border pt-7">
  <h2>Maintenance tonight</h2>
  <p>Saving is paused from 02:00 to 03:00.</p>
</aside>
<p className="inline-flex items-center gap-1.5 rounded-md bg-warning/15 px-2 py-1 text-sm text-warning-text">
  <ClockIcon className="size-4" aria-hidden="true" />
  Pending verification
</p>
```

## Bad vs good: closed-beta and status modals

Sign-in already enrolled the account, so the modal reports one result. The mark names the provider, one line explains it, and the footer holds one primary beside a quiet hairline button.

```tsx
// Bad: a callout under the heading, a caption the logo already says, a text blob and stacked full-width buttons
<dialog open aria-labelledby="beta-title">
  <h2 id="beta-title">Request closed beta access</h2>
  <div className="rounded-xl border border-warning/30 bg-warning/8 p-4">
    <p className="font-semibold">Acme is currently in closed beta.</p>
  </div>
  <div className="flex items-center gap-3 rounded-xl border p-3">
    <GoogleMark className="size-5" />
    <div>
      <p>ada@example.com</p>
      <p className="text-xs text-muted">Google account</p>
    </div>
  </div>
  <p>We are letting people in gradually while we polish the product. Join the waitlist and we will email you as soon as a spot opens for this account.</p>
  <Button fullWidth onPress={joinWaitlist}>Join waitlist</Button>
  <Button fullWidth variant="secondary" onPress={switchAccount}>Use another account</Button>
</dialog>

// Good: one heading, one line, a borderless account row and one footer row
<dialog open aria-labelledby="waitlist-title" className="grid gap-4 p-6">
  <h2 id="waitlist-title">You're on the waitlist</h2>
  <p className="text-sm text-muted">We'll email you when your seat opens.</p>
  <p className="flex min-w-0 items-center gap-2 text-sm">
    <GoogleMark role="img" aria-label="Google" className="size-4 shrink-0" />
    <span className="truncate" translate="no">ada@example.com</span>
  </p>
  <footer className="flex items-center gap-2">
    <Button size="sm" onPress={close}>Done</Button>
    <Button variant="secondary" size="sm" onPress={switchAccount}>Switch account</Button>
  </footer>
</dialog>
```

## Bad vs good: consent notes

A note that always appears teaches people to skip it. Show the return address only when it is unusual or unverified, and keep raw codes behind a disclosure.

```tsx
// Bad: the same note on every screen, raw scope codes beside each label
<p>Returns to {host}</p>
<ul>{scopes.map((s) => <li key={s.code}>{s.label} <code>{s.code}</code></li>)}</ul>

// Good
{!trustedHost && <p>Returns to {host}</p>}
<ul>{scopes.map((s) => <li key={s.code}>{s.label}</li>)}</ul>
<details>
  <summary>Technical details</summary>
  <code>{scopes.map((s) => s.code).join(" ")}</code>
</details>
```

## Bad vs good: landing views and empty panes

Lead with one box that starts the main task, then at most two short lists, such as the next calls and the most urgent todos. Rows hold no buttons at rest. A dense view such as a week grid, a board or a wall of charts stays on its own page. Beside a list, an **Overview** row at its top brings this view back in one click.

```tsx
// Bad: a blank pane that repeats what the list already implies
<section>{item ? <ItemDetail item={item} /> : <p>Select an item to view its details.</p>}</section>

// Good: the pane answers "what now" until something is open
<section>{item ? <ItemDetail item={item} /> : <Home start={startBox} next={nextCalls} todos={mostUrgent} />}</section>
```

## Bad vs good: a card that explains itself

A heading that names the action and a row per choice need no sentence. A short fact such as the plan type stays as a chip, and sentences appear only when something failed.

```tsx
// Bad: a label that describes billing, a paragraph, and a status line per row
<section>
  <h3>Use your ChatGPT or Claude plan</h3>
  <p>Ask answers on the plan you already pay for, while this computer is on. Sign in once and we keep it connected.</p>
  <div><span>Claude</span><p>Not connected yet. Connect to use it in Ask.</p><Button>Connect</Button></div>
</section>

// Good: the action as the heading, a mark, name and plan beside the control, and only a failure in words
<section aria-labelledby="connect-ai">
  <h3 id="connect-ai">Connect your AI</h3>
  <div className="flex min-h-11 items-center justify-between gap-3">
    <span className="flex items-center gap-2"><ClaudeMark />Claude {plan ? <Chip>{plan}</Chip> : null}</span>
    {connected ? <Connected /> : <Button onPress={connect}>Connect</Button>}
  </div>
  {error ? <p role="alert">{error}</p> : null}
</section>
```

## Bad vs good: details and boxes nobody needs

Versions, IDs, counts and a bordered card per fact bury what people can act on.

```tsx
// Bad: numbers to decode, and a tall card whose caption repeats the time
<Button>Update to {version}</Button>
<p>Synced 14:02:11, 1,204 records</p>
<li className="rounded-xl border p-5"><h4>Design review</h4><p>10:00 to 10:30, starts in 18 minutes</p></li>

// Good: the action alone, and one line per item whose time turns into Join on hover or just before the call
<Button>Update</Button>
<li className="row flex min-h-9 items-center gap-3">
  <span className="row-slot"><time className="row-time">10:00</time><a className="row-shortcut" href={callUrl}>Join</a></span>
  <a className="min-w-0" href={eventUrl}>{title}</a>
</li>
```

## Compact preferences and collection entry points

Use a direct control for one value and a count plus Manage for a collection. The host supplies the control and opens its existing manager.

```tsx
<section aria-label="Preferences" className="divide-y divide-separator">
  <div className="flex flex-wrap items-center justify-between gap-3 py-4">
    <div>
      <h3 className="text-sm font-medium">Time format</h3>
      <p className="text-sm text-muted">{timeExample}</p>
    </div>
    <TimeFormatControl value={timeFormat} onChange={setTimeFormat} />
  </div>
  <div className="flex items-center justify-between gap-3 py-4">
    <div>
      <h3 className="text-sm font-medium">Hidden items</h3>
      <p className="text-sm text-muted">{hiddenCount} hidden</p>
    </div>
    <Button variant="secondary" onPress={openHiddenItems}>
      Manage
    </Button>
  </div>
</section>
```

## Scrollable manager

Inside the host's dialog, give the results the scrolling space. The query and final action stay reachable as the list grows.

```jsx
<section className="grid max-h-[80dvh] grid-rows-[auto_minmax(0,1fr)_auto]" aria-label="Manage items">
  <label>
    Find an item <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
  </label>
  <ul className="overflow-y-auto">{matchingItems.map(renderRow)}</ul>
  <button type="button" onClick={close}>
    Done
  </button>
</section>
```

On a page, never nest a fixed-height scroll box. It traps the wheel and hides most of its content. Lead with a summary count, list groups as flat rows that start collapsed, and show readable names with any raw identifier as quiet secondary text.

```tsx
// Bad: a scroll box inside the page, with bordered groups and mono count pills
<div className="max-h-[26rem] overflow-y-auto rounded-xl border p-2.5">
  {groups.map((g) => (
    <section key={g.id} className="rounded-xl border p-2.5">
      <h4>{g.label} <Pill mono>{g.active}/{g.total}</Pill></h4>
      {g.items.map(renderItem)}
    </section>
  ))}
</div>

// Good: a summary line, then collapsed groups with readable counts
<p className="text-sm tabular-nums text-muted">{enabled} of {total} allowed</p>
<div className="divide-y">
  {groups.map((g) => (
    <section key={g.id} aria-label={g.label}>
      <button type="button" aria-expanded={open.has(g.id)} onClick={() => toggle(g.id)}>
        {g.label} <span className="tabular-nums text-muted">{g.active} of {g.total}</span>
      </button>
      {open.has(g.id) ? g.items.map(renderItem) : null}
    </section>
  ))}
</div>
```

In a chat or step log, bound the page to the viewport and give the log the only scroll. Suggested answers scroll with their question while the message box stays pinned. Follow a new message only, never an edit or status change in an earlier step.

```tsx
// Bad: suggestions pinned with the composer, and any status change yanks the scroll
useLayoutEffect(() => {
  log.current.scrollTop = log.current.scrollHeight
}, [messages, status])
<div className="log">{messages}</div>
<div className="dock"><Suggestions /><Composer /></div>

// Good: inside a 100dvh flex column, only the composer is pinned
useLayoutEffect(() => {
  log.current.scrollTop = log.current.scrollHeight
}, [messages.at(-1)?.id])
<div className="log min-h-0 flex-1 overflow-y-auto">{messages}<Suggestions /></div>
<div className="dock"><Composer /></div>
```

## Account identity and action

Give the account identifier room and keep only the actions people need on that row.

**Bad**

The logo comes from the email domain, and an occasional action sits beside the frequent one.

```tsx
<div className="account-row">
  <LogoForEmail email={account.email} />
  <span>{account.email}</span>
  <Button onPress={sync}>Sync</Button>
  <Button onPress={openDisconnectConfirmation}>Disconnect</Button>
</div>
```

**Good**

Take the logo from the integration, not the email domain. The app syncs by itself, so the row shows a button only when the connection expired. Disconnect is occasional, so it lives in the row menu.

```tsx
<li className="flex min-h-12 items-center gap-3 border-b border-separator py-2">
  <ServiceLogo service={account.service} className="size-5 shrink-0" />
  <p className="min-w-0 flex-1 truncate text-sm font-medium" title={account.email}>
    {account.email}
  </p>
  {account.needsReconnect && (
    <Button variant="secondary" size="sm" aria-label={`Reconnect ${account.email}`} onPress={reconnect}>Reconnect</Button>
  )}
  <RowMenu aria-label={`More actions for ${account.email}`} items={[{ id: "disconnect", label: "Disconnect" }]} />
</li>
```

If similar addresses differ only at the end, shorten the middle on mobile so the distinguishing part stays on the one line.

## Bad vs good: sidebar and topbar user menu

People expect their avatar to open settings and session controls, while a bare exit icon makes them guess what it signs out of. They know who they are, so the menu starts with its first action and the email lives in Settings. Show accounts in the menu only when it switches between them.

```tsx
// Bad: a detached exit icon, or a menu with an identity header, captions, a divider per group and a red Sign out
<Button isIconOnly variant="ghost" aria-label="Sign out" onPress={signOut}><LogOutIcon aria-hidden="true" /></Button>
<Dropdown.Popover className="min-w-60">
  <div className="border-b px-3 py-2.5"><p>{user.name}</p><p className="text-xs text-muted">{user.email}</p></div>
  <Dropdown.Menu aria-label="Account">
    <Dropdown.Item id="update"><Label>Restart to update</Label><Description>Version {version} is ready</Description></Dropdown.Item>
    <Separator />
    <Dropdown.Item href="/settings">Settings</Dropdown.Item>
    <Separator />
    <Dropdown.Item id="sign-out" variant="danger">Sign out</Dropdown.Item>
  </Dropdown.Menu>
</Dropdown.Popover>

// Good: one-line rows of one size, one divider, and the same dot on the avatar and the row that clears it
<Dropdown>
  <Dropdown.Trigger aria-label={`Account menu for ${user.email}${updateReady ? ", update ready" : ""}`} className="relative">
    <UserAvatar user={user} />
    {updateReady && <span className="update-dot absolute -top-px -right-px" aria-hidden="true" />}
  </Dropdown.Trigger>
  <Dropdown.Popover className="account-menu">
    <Dropdown.Menu aria-label="Account" onAction={runAccountAction}>
      {updateReady && (
        <Dropdown.Item id="update" textValue="Restart to update">
          <Label>Restart to update</Label>
          <span className="update-dot ms-auto" aria-hidden="true" />
        </Dropdown.Item>
      )}
      <Dropdown.Item id="settings"><Label>Settings</Label></Dropdown.Item>
      <Dropdown.Item id="connect"><Label>Connect apps</Label></Dropdown.Item>
      <Separator />
      <Dropdown.Item id="sign-out"><Label>Sign out</Label></Dropdown.Item>
    </Dropdown.Menu>
  </Dropdown.Popover>
</Dropdown>
```

```css
/* Theme tokens carry light and dark, so the menu needs no dark rules of its own */
.account-menu {
  min-width: 200px;
  padding: 4px;
  border-radius: 12px;
}
.account-menu [role="menuitem"] {
  min-height: 36px;
  padding: 6px 12px;
  border-radius: 8px;
  font-size: 15px;
  line-height: 20px;
}
.update-dot {
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 999px;
  background: var(--accent);
}
```

When an action must wait, disable its row and let its one label say when it returns, such as `Updates after this call`. Sign out loses nothing, so it stays neutral. Red is for actions that delete.

## Bulk selection

| Avoid                                                                         | Prefer                                                                                                                                               |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Two `Report.pdf` rows with nothing to tell them apart.                        | `Report.pdf · Finance`, with the folder beside the name and a disclosure for more detail on each row.                                                |
| Select all far from the row boxes, and the final action scrolled off a phone. | Select all aligned with the row boxes and showing a mixed state, plus a sticky footer with `Delete 3 files` and the choices that change its outcome. |

```tsx
<input
  type="checkbox"
  checked={allSelected}
  ref={(box) => {
    if (box) box.indeterminate = count > 0 && !allSelected;
  }}
  onChange={() => setSelectedIds(allSelected ? [] : files.map((file) => file.id))}
/>
```

## Save and retry

| Avoid                                                | Prefer                                                                             |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------- |
| A failed save closes the editor and loses the draft. | The editor stays open with the draft, and the button reads `Retry save`.           |
| A failed load shows an empty list.                   | Retry the current request in place and keep the query.                             |
| Switching records keeps the previous record's draft. | Key the editor by the record ID, and use the service's retry-safe write for saves. |

Name the cause and offer the action that can fix it. Offer Try again only when a retry can succeed, say when the app retries on its own, and never show raw provider error text. A group of failures follows the same rule, one line per cause.

```tsx
// Bad: raw provider text with the same Try again for every cause, and a count with no cause at all
<p role="alert">{error.message} <button onClick={retry}>Try again</button></p>
<Chip color="danger">{failed.length} failed</Chip> <button onClick={retryAll}>Retry failed</button>

// Good: one plain sentence and one fitting action per cause
const FAILED = {
  busy: { text: "The service is busy. It retries on its own." },
  no_key: { text: "Add your API key to continue.", action: <a href="/settings/keys">Add key</a> },
  expired: { text: "Your session ended.", action: <button onClick={signInAndResume}>Sign in to continue</button> },
  unreadable: { text: "This source can't be read.", action: <button onClick={chooseAnother}>Choose another source</button> },
  other: { text: "Couldn't load this item.", action: <button onClick={retry}>Try again</button> },
}
const f = FAILED[error.cause] ?? FAILED.other
<p role="status">{f.text} {f.action}</p>
<p role="status">{noKey.length} imports need an API key. <a href="/settings/keys">Add key</a></p>
```

Accept a pasted list in a multi-line field. Save each item, report how many saved, and leave only the failures in the field, so a retry never resends the saved ones.

```tsx
// Bad: a single-line URL field flattens a pasted list into one value
<input type="url" value={url} onChange={(e) => setUrl(e.target.value)} />

// Good
<textarea value={links} onChange={(e) => setLinks(e.target.value)} />
async function submit() {
  const failed = []
  const urls = new Set(links.split(/\s+/).filter(Boolean))
  for (const url of urls) {
    await save(url).catch(() => failed.push(url))
  }
  setLinks(failed.join("\n"))
  setNote(`${urls.size - failed.length} saved` + (failed.length ? `, ${failed.length} need a fix` : ""))
}
```

## Bad vs good: notices that carry their fix

When the app knows what settles a problem, the notice holds that action. Take the account, provider and missing access from the error response, and open the provider's consent for exactly that. A general settings page where someone has to find the account and press Connect again is a second dead end.

```tsx
// Bad: the response named the account, the notice drops it and can only be closed
<p role="alert">Reconnect calendar permission on the web to respond.</p>
<button onClick={dismiss}>Dismiss</button>

// Good: one press reaches consent for that account, and closing is secondary
<p role="alert">Allow replies as {error.accountEmail}</p>
<button onClick={() => startConsent({ provider: error.provider, email: error.accountEmail, access: "write" })}>
  Reconnect
</button>
<button aria-label="Dismiss" onClick={dismiss}><XIcon aria-hidden="true" /></button>
```

- Show **Reconnect** only for errors that reconnecting settles. A conflict such as "The event changed" keeps its own message, even when it shares a status code.
- Ask again for the access the account already had, so repairing sync does not remove replies.
- Offer **Try again** for the same account after consent is cancelled or fails.
- Consent must start in the browser that finishes it. An embedded web view that hands only the provider's page to the system browser loses its sign-in cookie, so hand over a link that starts the whole flow there.

## Resume after sign-in

Return someone to the item and action they chose. This client-side example uses the host's sign-in route. Its handler validates the return path and stores it with the login transaction before leaving the site.

```js
const { pathname, search, hash } = window.location;
const query = new URLSearchParams({ returnTo: pathname + search + hash });
window.location.assign("/sign-in?" + query);
```

After the session is ready, the host returns to the validated destination. A restricted action still requires its own authorization. Keep the progress state up until that destination renders, and restore the form only when the attempt fails, so it never flashes during the handoff.

```tsx
// Bad: the form flashes back before the next page loads
const result = await exchange(ticket);
setFinishing(false);
if (result.ok) onSignedIn(result.user);
else showError(result);

// Good: the host navigates next, so the status stays up
const result = await exchange(ticket);
if (result.ok) return onSignedIn(result.user);
setFinishing(false);
showError(result);
```

## Bad vs good: fresh data and unknown readings

Refresh lists that mirror outside state when the tab returns and on a slow timer while visible, so nobody needs a Sync button. Keep the current rows on screen during a background refresh.

```tsx
// Bad: rows stay stale until someone presses Sync, and every reload blanks the list
const list = loading ? <Spinner /> : <ItemList rows={rows} />;
const sync = <Button onPress={() => reload()}>Sync</Button>;

// Good: a quiet reload keeps the rows and shows no spinner
useEffect(() => {
  const refresh = () => !document.hidden && reload({ quiet: true });
  document.addEventListener("visibilitychange", refresh);
  const timer = setInterval(refresh, 60_000);
  return () => {
    document.removeEventListener("visibilitychange", refresh);
    clearInterval(timer);
  };
}, [reload]);
```

If you also listen for window focus, skip a refresh that follows another within a second or two and one that starts while a read is in flight.

When a view merges several feeds, show when each one updated and keep a feed's warning until that feed recovers, so one failing feed never freezes the others.

```tsx
// Bad: one timestamp for everything
<time dateTime={lastRefresh}>Updated {ago(lastRefresh)}</time>

// Good
<time dateTime={calendar.at}>Calendar {ago(calendar.at)}</time> ·{" "}
<time dateTime={mail.at}>Mail {ago(mail.at)}</time>
{mail.failed && (
  <button onClick={mail.needsReconnect ? reconnectMail : retryMail}>
    {mail.needsReconnect ? "Reconnect mail" : "Retry mail"}
  </button>
)}
```

Show a missing or non-numeric reading as unknown, never as the good default. Render nothing while a check runs, so a Connect label never flashes on and off.

```tsx
// Bad: an unreadable value reads as ok, and Connect flashes during the check
const status = reading === "error" ? "error" : "ok";
const badge = !connected && <Badge>Connect</Badge>;

// Good: connected stays undefined while checking
const status =
  reading === "error" ? "error" : typeof reading === "number" && Number.isFinite(reading) ? "ok" : "unknown";
const badge = connected === false && <Badge>Connect</Badge>;
```

## Result with evidence

Two actions can share a row. The link opens the record. The disclosure explains why this result matched, and works with a keyboard or touch.

```html
<article>
  <a href="/guides/packing">Packing guide</a>
  <details>
    <summary>Matching passage</summary>
    <p>Use a <mark>double-wall carton</mark> for fragile items.</p>
  </details>
</article>
```

## Linked previews

A preview earns its space when it answers a question before someone opens the item. Give each sample its own link and let the grid size its contents.

```html
<nav aria-label="Sample pages" class="samples">
  <a href="/manual/pages/1"><img src="/thumbs/cover.webp" alt="Cover page" width="80" height="80" /></a>
  <a href="/manual/pages/2"><img src="/thumbs/assembly.webp" alt="Assembly diagram" width="80" height="80" /></a>
</nav>
```

```css
.samples {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(5rem, 100%), 1fr));
  gap: 0.5rem;
  max-width: 12rem;
}
.samples img {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
}
```

Use a crop only when the distinguishing detail remains visible. A muted inline video can still refuse to play, for example in a low power mode, so swap in a still image instead of leaving an empty frame.

```js
video.play().catch(() => video.replaceWith(stillImage));
```

## Bad vs good: hover previews

Open a preview card on bare triggers such as mentions, chips, names and citations, and on rows that shorten a name or leave out details such as participants, never on rows that already show everything. The card starts with the full name. Open after about 400 ms and close 150 ms after leaving. Open on keyboard focus, close on Escape, never open on touch, where a tap does what the trigger does, and keep buttons out of the card. For trigger mechanics, see `modern-web-guidance` (`hovercard`).

```tsx
// Bad: a rich row that already shows its summary, opens at once, holds an action
<Tooltip delay={0}>
  <Tooltip.Trigger><ItemRow item={item} /></Tooltip.Trigger>
  <Tooltip.Content>
    <Summary item={item} />
    <Button>Open</Button>
  </Tooltip.Content>
</Tooltip>

// Good: a bare mention, a short rest before opening, nothing to press inside
<Tooltip delay={400} closeDelay={150}>
  <Tooltip.Trigger><span className="mention">{person.name}</span></Tooltip.Trigger>
  <Tooltip.Content className="hover-card max-w-[min(300px,calc(100vw-2rem))]">
    <PreviewBody target={person} />
  </Tooltip.Content>
</Tooltip>
```

In dark themes shadows barely read, and a kit's dark `--overlay` often equals `--surface`, so every popover, menu and toast vanishes into the cards under it. Fix the token once rather than patching each card: set dark `--overlay` one step above `--surface` and the row fills, add a hairline, and check it over each fill it can cover. The `design-md` auditor flags the flat pair as `dark-overlay-flat`.

```css
/* Bad: the dark overlay equals the surface, and one card patches around it */
.dark {
  --surface: oklch(0.2 0.004 85);
  --overlay: oklch(0.2 0.004 85);
}
.dark .hover-card { background: var(--surface-tertiary); }

/* Good: the overlay token itself lifts, so every popover and toast inherits it */
.dark {
  --surface: oklch(0.2 0.004 85);
  --overlay: oklch(0.255 0.007 77);
}
.hover-card {
  background: var(--overlay);
  border: 1px solid var(--border);
  box-shadow: var(--elev-2);
}
```

## Bad vs good: view headings and toolbars

Do not repeat the active tab as a visible `H1`. Put live context such as the date range there, or keep an `sr-only` `H1`.

```tsx
// Bad: the active Schedule tab repeated as the page heading
<h1 className="text-2xl font-semibold">Schedule</h1>

// Good: live context in the heading
const rangeLabel = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).formatRange(start, end)
<h1 className="min-w-0 truncate text-base font-semibold tabular-nums sm:text-lg">{rangeLabel}</h1>
```

Size type by its role in the layout, not by the view it sits in. A title inside a toolbar stays at `16px` to `18px` semibold beside `32px` controls such as `Today` and `Day | Week | Month`, never a `24px` page title. Calendar day numbers stay at `14px` to `15px` semibold with `tabular-nums` inside a `24px` to `26px` today circle, in scale with `12px` weekdays and `13px` events and the same in Week, Month and the mini calendar. Peer views share one title size, such as `20px` on phones and `22px` on desktop at weight `600`, instead of `20px`, `24px` and `30px` titles that change per view.

```tsx
// Bad: an 18px day number in a 32px solid circle towers over 12px weekdays and 13px events
<span className="grid size-8 place-items-center rounded-full bg-foreground text-lg font-bold text-background">{day}</span>

// Good
<span className="grid size-6 place-items-center rounded-full bg-foreground text-sm font-semibold tabular-nums text-background">{day}</span>
```

A reusable panel inside a page that already gives the heading and surface drops its own card and visible title, and keeps the title for screen readers.

```tsx
// Bad: a card and a second title inside the page's own
<section className="page">
  <h1>Welcome back</h1>
  <div className="card">
    <h2>Sign in</h2>
    <ProviderButtons />
  </div>
</section>

// Good
<section className="page" aria-labelledby="sign-in">
  <h1>Welcome back</h1>
  <h2 id="sign-in" className="sr-only">Sign in</h2>
  <ProviderButtons />
</section>
```

Keep frequent toolbar commands as named buttons. Put only variants of one verb in a labeled menu such as `Copy as`, and on narrow screens hide the label visually instead of moving the command into **More**.

```tsx
// Bad: a catch-all menu mixes refresh, copy formats, show all and a device toggle
<Dropdown>
  <Button isIconOnly aria-label="Actions"><MoreIcon aria-hidden="true" /></Button>
  <Dropdown.Popover><Dropdown.Menu onAction={runAny}>{/* five unrelated commands */}</Dropdown.Menu></Dropdown.Popover>
</Dropdown>

// Good
<Button isIconOnly aria-label="Refresh" onPress={reload}><RefreshIcon aria-hidden="true" /></Button>
<Dropdown>
  <Button><CopyIcon aria-hidden="true" /><span className="max-sm:sr-only">Copy as</span></Button>
  <Dropdown.Popover>
    <Dropdown.Menu aria-label="Copy as" onAction={copy}>
      <Dropdown.Item id="text">Text</Dropdown.Item>
      <Dropdown.Item id="markdown">Markdown</Dropdown.Item>
    </Dropdown.Menu>
  </Dropdown.Popover>
</Dropdown>
```

A shortcut such as View all that changes sort or filters writes the state to the URL, so it survives Back and can be shared. Move focus to the control that now shows the state, so people see what changed and can undo it.

```tsx
// Bad: local state that Back forgets, and nothing shows what changed
const [sort, setSort] = useState("popular")
<button onClick={() => setSort("recent")}>View all</button>

// Good
const sort = params.get("sort") === "recent" ? "recent" : "popular"
<select ref={sortRef} aria-label="Sort" value={sort} onChange={(e) => setParam("sort", e.target.value)}>…</select>
<button
  onClick={() => {
    setParam("sort", "recent")
    sortRef.current.focus()
  }}
>
  View all
</button>
```

## Bad vs good: desktop detail headers

Count the rows between the top bar and the first line of content, with the side panel open at the narrowest desktop width.

| Avoid                                                                                         | Prefer                                                                                                                                           |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Five or six chrome rows: back link, actions, title, source chip, account picker, session nav. | Title and actions on one row, one metadata line for source, time and account, and one session picker.                                            |
| `< Meetings` above a detail while the meeting list stays visible beside it.                   | Hide the back link in the same media query that shows the list pane. Keep it on phones, where the list is gone.                                  |
| A header sized by viewport width, so opening a side panel squeezes a control to `Re…`.        | Size header controls from the detail pane's own width with a container query, and fold secondary labels into icons before any control truncates. |
| A narrow list rail that clips its search placeholder to `ect, accour`.                        | Bound pane widths with `clamp()`, keep the reading pane at `560px` or wider, and put search inside the list column.                              |
| A small detail card floating in empty space beside the list.                                  | Let the detail fill its column as a [flush pane](#bad-vs-good-selection-and-split-panes) so the split view adds reading room.                     |

```css
/* Bad: a viewport breakpoint ignores the open side panel */
@media (min-width: 1280px) { .detail-actions .label { display: inline; } }

/* Good */
@media (min-width: 1024px) {
  .split { display: grid; grid-template-columns: clamp(240px, var(--list-width, 320px), 40%) auto minmax(560px, 1fr) auto; }
  .back-link { display: none; }
}
.detail-pane { container-type: inline-size; }
@container (min-width: 640px) { .detail-actions .label { display: inline; } }
```

## Bad vs good: selection and split panes

An `accent-soft` fill mixed at 10 to 15 percent reads salmon on a light surface and muddy brown on a dark one, and once it marks selection it spreads to every selected list row, nav tab and dock tab. Give selection a neutral `--selected` fill with rounded corners and room around the label. A selected list row marked `aria-current="true"` or `aria-selected="true"` may add a `2px` leading bar. On `--selected`, shift metadata to `--secondary-foreground` and render links in `--foreground` wherever the link color falls under `4.5:1`.

On desktop, set the list column on `--background` and the open item on `--surface` as flush panes that fill the viewport height, divided by one `1px` `--border` hairline that people can [drag](#draggable-pane-divider). Never float a bordered list card beside a bordered detail card, and never nest a card inside a card. Each pane keeps one optical left axis for its first glyph, field edge, checkbox and avatar, so row hover and selected fills bleed outward with a negative `margin-inline` and matching `padding-inline` instead of pushing content in.

```css
/* Bad: an accent wash on every selected row, and two floating cards with a gutter */
.row[aria-current="true"] { background: var(--accent-soft); }
.split { gap: 12px; padding: 12px; }
.list, .detail { border: 1px solid var(--border); border-radius: 12px; }

/* Good: a rounded neutral fill, and flush panes split by one hairline */
.row[aria-current="true"] {
  background: var(--selected);
  border-radius: 8px;
}
.row[aria-current="true"] .meta { color: var(--secondary-foreground); }
.row[aria-current="true"] a { color: var(--foreground); }
.split { display: grid; grid-template-columns: clamp(240px, var(--list-width, 320px), 40%) auto minmax(0, 1fr); height: 100%; }
.list { padding-inline: 16px; background: var(--background); }
.list .row { margin-inline: -8px; padding-inline: 8px; }
.detail { background: var(--surface); }
```

### Draggable pane divider

Keep the line `1px` and the grab area about `9px`. Arrow keys step the width, Home and End jump to the limits, and a double-click restores the default. Clamp so the detail keeps a readable width, save on release, and hide the divider in the one-column layout. Use one component for every split, native windows included.

```tsx
// Good: a focusable separator that owns pointer and keyboard resizing
<div
  role="separator"
  tabIndex={0}
  aria-orientation="vertical"
  aria-label="Resize list"
  aria-valuemin={MIN}
  aria-valuemax={max}
  aria-valuenow={width}
  className="pane-divider"
  onPointerDown={startDrag}
  onKeyDown={stepWidth}
  onDoubleClick={() => saveWidth(DEFAULT)}
/>
```

```css
.pane-divider { width: 1px; position: relative; background: var(--border); cursor: col-resize; touch-action: none; }
.pane-divider::after { content: ""; position: absolute; inset: 0 -4px; }
.pane-divider:is(:hover, :focus-visible) { background: var(--accent); }
```

## Bad vs good: scroll bars

macOS hides scroll bars only for trackpads. With a mouse attached, on Windows and on Linux, an unstyled bar stays on screen with its track. Chromium ignores `::-webkit-scrollbar` once a standard property is set, so style the standard ones and set them once for every scroller. One capturing `scroll` listener on `document` sets `data-scrolling` on the scroller (`document.scrollingElement` for the page) and clears it about 800 ms after its last event, which covers wheel, touch and keyboard.

```css
/* Bad: Chromium drops the pseudo-element rules, and the thumb never goes away */
.list { scrollbar-width: thin; scrollbar-color: #999 #eee; }
.list::-webkit-scrollbar { width: 6px; }

/* Good: no track, and a thumb only while the pane scrolls */
* { scrollbar-width: thin; scrollbar-color: transparent transparent; }
[data-scrolling] { scrollbar-color: var(--scroll-thumb) transparent; }
```

## Bad vs good: chips and calendar grids

Give the chips in a view one shape, height and fill, taller under a coarse pointer. Put an edit or remove action inside the chip at its trailing end with no divider line. It shows on hover or focus for fine pointers and always on touch. The example uses the product's pill and control-height tokens.

```tsx
// Bad: a split pill with a divider between the value and its pencil
<span className="inline-flex items-center rounded-lg border border-border">
  <a href={`mailto:${email}`} className="px-2">{email}</a>
  <button className="border-l border-border px-1.5" aria-label="Edit email"><PencilIcon aria-hidden="true" /></button>
</span>

// Good: one pill with its action inside
<span className="group inline-flex h-7 items-center gap-1 rounded-full bg-default ps-2.5 pe-0.5 pointer-coarse:h-8">
  <a href={`mailto:${email}`}>{email}</a>
  <button
    className="grid size-6 place-items-center rounded-full opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
    aria-label="Edit email"
  >
    <PencilIcon aria-hidden="true" />
  </button>
</span>
```

| Avoid                                                                              | Prefer                                                                                                                               |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| A title row with the calendar chooser, then a second row of Today, steps and views. | One toolbar row, with navigation and the range title on one side and view, filter and create controls on the other.                            |
| A week grid that always opens at 07:30 while the first meeting starts at 06:35.    | Scroll to one hour before the earlier of the first event in view and the current time, or to `08:00` when the range is empty.         |
| Today marked by a filled circle, a tinted column and a ring on the selected cell.  | The filled circle alone. The selected Month cell takes `--selected`.                                                                 |
| An accent **Join** on every joinable event.                                       | The accent fill only on the next joinable event, and a secondary **Join** on the rest.                                              |

```ts
// Bad: a fixed scroll hides early meetings
grid.scrollTop = 7.5 * HOUR_PX

// Good: anchor on the first event in view, or on now when today is in range
const anchors = [...visibleEvents.map(startMinute), ...(rangeHasToday ? [nowMinute] : [])]
const minute = anchors.length ? Math.max(0, Math.min(...anchors) - 60) : 8 * 60
grid.scrollTop = (minute / 60) * HOUR_PX
```

## Bad vs good: compact count triggers

Keep a short visible noun beside the count, or put the count in a row that already names it, since a bare number explained only by a hover tooltip fails on touch. A universal icon such as `+`, search or close can stay icon-only with an accessible name. Pair the accent fill with its foreground token and keep the focus ring.

```tsx
// Bad: a bare number with dark ink on a saturated fill
<Tooltip>
  <Button className="bg-accent text-black" aria-label={`${n} pending items`}>{n}</Button>
  <Tooltip.Content>{n} pending items</Tooltip.Content>
</Tooltip>

// Good
<Button variant="secondary" size="sm">
  Pending <span className="rounded-full bg-accent px-1.5 text-accent-foreground tabular-nums">{n}</span>
</Button>
```

If you drop the button shadow, keep it under `:focus-visible` so the focus ring survives.

## Bad vs good: embedded input and composer actions

Keep dictation, attachment, mode and send actions inside one bordered container, on the trailing edge of a single-line input or in an inset bottom bar of a composer. Never float them outside or nest borders.

```tsx
// Bad: double border plus a detached mic floating outside the text box
<div className="rounded-xl border p-3">
  <div className="flex items-start gap-2">
    <TextArea aria-label="New item" className="min-w-0 flex-1 border" />
    <Button type="button" isIconOnly variant="ghost" aria-label="Dictate">
      <MicIcon aria-hidden="true" />
    </Button>
  </div>
  <Button type="button" variant="primary">Save</Button>
</div>

// Good (single-line): actions docked on the trailing edge inside one container
<form className="input-shell flex items-center gap-2 px-3 py-1.5">
  <Input aria-label="Quick note" placeholder="Add a note…" className="input-field min-w-0 flex-1" />
  <Button type="button" isIconOnly size="sm" variant="ghost" aria-label="Dictate">
    <MicIcon aria-hidden="true" />
  </Button>
  <Button type="submit" size="sm" variant="primary">Save</Button>
</form>
```

A composer puts the same actions in an inset bottom bar inside the shell. The shell owns the border, radius, surface and a focus ring scoped to the text field, so tabbing onto an inner button never draws a double ring. The field stays borderless.

```css
.input-shell {
  border: 1px solid var(--border);
  border-radius: var(--radius-field, 12px);
  background: var(--surface);
}
.input-shell:has(:is(input, textarea):focus-visible) {
  border-color: var(--focus);
  box-shadow: 0 0 0 1px var(--focus);
}
.input-field {
  border: 0;
  outline: none;
  background: transparent;
}
```

While an answer streams, the same trailing button turns into Stop. It ends only that answer and marks it stopped while earlier turns stay. Before the first words arrive, show a short status of what the system is doing. One button node across both states keeps focus in place.

```tsx
// Bad: Stop renders in another wrapper, so React mounts a new node and focus falls to the page
{pending ? (
  <span className="busy"><Spinner /><button onClick={stop}>Stop</button></span>
) : (
  <button type="submit">Send</button>
)}

// Good
<button
  type={pending ? "button" : "submit"}
  aria-label={pending ? "Stop answer" : "Send"}
  disabled={!pending && !draft.trim()}
  onClick={pending ? () => pending.controller.abort() : undefined}
>
  {pending ? <StopIcon aria-hidden="true" /> : <ArrowUpIcon aria-hidden="true" />}
</button>
<p role="status">{pending && !firstToken ? statusText : null}</p>
```

Reserve padding for an overlaid copy button and let long commands wrap, so text never runs under the button and the button stays on screen at `390 px`.

```tsx
// Bad: the command runs under the absolutely positioned copy button
<pre className="overflow-hidden whitespace-pre">{command}</pre>

// Good
<pre className="pe-14">
  <code className="wrap-anywhere whitespace-pre-wrap">{command}</code>
</pre>
```

## Bad vs good: notes editors

Notes are one document that saves as people type, not a write box above a stack of saved cards. Give the editor one frame, never a bordered input inside a bordered card, and keep its text at `1rem` with a line height near `1.5`.

```tsx
// Bad: a bordered field inside a bordered card, then a second card of saved notes
<div className="rounded-xl border p-4"><textarea className="rounded-lg border text-sm" /></div>
<div className="rounded-xl border p-4">{saved.map(renderNote)}</div>

// Good: one autosaving document with a quiet save state
<textarea
  aria-label="Meeting notes"
  value={doc}
  onChange={(e) => { setDoc(e.target.value); saveSoon(e.target.value) }}
  className="input-shell min-h-40 w-full p-4 text-base leading-normal"
/>
<p role="status" className="text-sm text-muted">{saveState}</p>
```

When a non-modal panel such as a live transcript floats over the page, measure its height and reserve that space at the end of the scroller, so the last line and the caret stay above it. Move the caret into view with `scrollIntoView({ block: "nearest" })`, the smallest scroll that works.

```ts
// Bad: a fixed guess that breaks as soon as the panel grows
main.style.paddingBottom = "120px"

// Good: follow the live panel height
new ResizeObserver(([entry]) => {
  const clearance = `${entry.borderBoxSize[0].blockSize + 12}px`
  main.style.paddingBottom = clearance
  main.style.scrollPaddingBottom = clearance
}).observe(panel)
```

## Bad vs good: streaming tool activity

Show work the moment a question is sent. Each tool call is a borderless row with a verb and its target, a spinner while it runs and a quiet checkmark when it returns. Once answer text starts, fold the rows into one `Checked 2 sources` disclosure above the answer.

```tsx
// Bad: a blank spinner, then every step as a bordered card above the answer
{!answer && <Spinner />}
{steps.map((s) => <div key={s.id} className="rounded-lg border p-3">{s.name}</div>)}

// Good
const step = (s) => (
  <li key={s.id} className="flex items-center gap-2 text-sm">
    <span className="font-medium">{s.label}</span>
    <span className="min-w-0 truncate text-muted">{s.target}</span>
    {s.done ? <CheckIcon aria-label="Done" /> : <Spinner aria-label="Running" />}
  </li>
)
{answer ? (
  <details>
    <summary className="text-sm text-muted">Checked {steps.length} {steps.length === 1 ? "source" : "sources"}</summary>
    <ul>{steps.map(step)}</ul>
  </details>
) : (
  <ul aria-live="polite">{steps.map(step)}</ul>
)}
```

## Bad vs good: row actions

Scan ten rows with the pointer outside the list. Can you tell which items need work? Then move to one row. Occasional commands live on the item's own page, or in **More** when it has none. Show the one frequent shortcut on hover or keyboard focus, and at rest on touch or when its moment comes. A row never shows more than two icons at once.

| Avoid                                                               | Prefer                                                                                                                              |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Every row has **Open**, **Edit**, **Share** and **Delete** buttons. | Keep **Overdue** visible as status. Delete and other occasional commands go in **More**.                                            |
| A row of unlabeled icons replaces the row of buttons.               | Keep a familiar icon only when its meaning is clear, and give it an item-specific accessible name. Use a labeled menu for the rest. |
| An external-link arrow on a page inside the app.                    | No icon on in-app links. Keep the arrow for links that open another site or app.                                                    |

Use matching monochrome strokes, modest spacing and no permanent fills. Provide tooltips on hover and focus and generous targets around small glyphs. Reserve danger color for a destructive interaction.

```tsx
<li className="task-row">
  <TaskCheckbox task={task} />
  <a href={task.href}>{task.title}</a>
  {task.overdue && <span>Overdue</span>}
  <RowMenu task={task} aria-label={`More actions for ${task.title}`} />
</li>
```

Navigation is an anchor and an action is a button, so new tab and copy link keep working.

```tsx
// Bad: a button that navigates inside the app, dressed as an external link
<button onClick={() => navigate(eventPath)}>Open event <ExternalLinkIcon aria-hidden="true" /></button>

// Good
<a href={eventPath}>Open event</a>
<a href={calendarUrl} target="_blank" rel="noreferrer">
  View in calendar <ExternalLinkIcon aria-label="opens in a new tab" />
</a>
```

Where hover exists, let the shortcut take the place of the time in one fixed slot, so the title never shifts. Touch shows both. Touch browsers keep `:hover` after a tap, so a plain hover reveal sticks open or flickers on phones. When script reacts to the same condition, give `matchMedia` the same query as the CSS.

```css
/* Bad: hidden on touch until a tap, which then leaves :hover stuck */
.row .row-shortcut {
  opacity: 0;
}
.row:hover .row-shortcut {
  opacity: 1;
}

/* Good: shown at rest on touch, revealed by hover or keyboard focus elsewhere */
@media (hover: hover) {
  .row-slot {
    display: grid;
  }
  .row-slot > * {
    grid-area: 1 / 1;
  }
  .row:not(:hover, :focus-within) .row-shortcut,
  .row:is(:hover, :focus-within) .row-time {
    opacity: 0;
    pointer-events: none;
  }
}
```

## Bad vs good: in-place editing

A `Reschedule` button under an overdue date repeats the date, doubles the row height and pushes the next item off screen. Make the visible value the edit trigger, and put Dismiss in the row menu behind a small confirm.

```tsx
// Bad: a stacked action row repeats the visible due date
<p className="text-danger">Overdue · Fri, Jan 10</p>
<Button size="sm" variant="secondary" onPress={() => openRescheduleModal(task)}>Reschedule</Button>
<Button size="sm" variant="ghost" onPress={() => dismiss(task.id)}>Dismiss</Button>

// Good: the visible date opens the date picker, Dismiss lives in the row menu
<div className="flex min-w-0 items-center gap-2">
  <p className="min-w-0 flex-1 wrap-anywhere">{task.title}</p>
  <DuePicker value={task.due} onChange={(due) => reschedule(task.id, due)}>
    <button
      className="inline-flex shrink-0 items-center gap-1 rounded-md px-1 text-sm text-muted hover:bg-subtle data-overdue:text-danger"
      data-overdue={overdue || undefined}
      aria-label={`Due ${dueLabel}, change`}
    >
      {overdue ? <ClockAlertIcon aria-hidden="true" /> : null}
      {dueLabel}
    </button>
  </DuePicker>
  <RowMenu task={task} aria-label={`More actions for ${task.title}`} onDismiss={() => confirmDismiss(task)} />
</div>
```

Keep the menu trigger at its natural size and give the title `min-width: 0`, so the title wraps first. Give the date trigger a quiet hover surface instead of a border. The overdue icon keeps the state readable without relying on red alone. Check the row at `320 px`.

When a row has no date, keep its `No date` trigger focusable at rest. Clip it instead of using `display: none`, so focus can return to it when its picker closes. Show it while its picker is open and at rest on touch screens.

```css
/* Bad: gone from the tab order, so focus falls to the page when the picker closes */
.row:not(:hover) .empty-date {
  display: none;
}

/* Good: clipped at rest, shown on hover, focus or while its picker is open */
@media (hover: hover) {
  .row:not(:hover, :focus-within) .empty-date:not([aria-expanded="true"]) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
}
```

## Bad vs good: answered choices

After a single choice such as an RSVP, show only the chosen answer with a quiet way to change it. Hover, focus or a tap on the answer opens the other options as an overlay, so nearby text never reflows. Show every option while unanswered. Keep each option mounted and hide it with CSS, so focus stays on the button just pressed.

```tsx
// Bad: three equal buttons stay after the answer, so the event still looks unanswered
<Button>Yes</Button>
<Button>No</Button>
<Button>Maybe</Button>

// Good: one node per option, hidden by the answered state
<div role="group" aria-label="Going?" className={answer ? "choices answered" : "choices"}>
  {OPTIONS.map((option) => (
    <button key={option} className="choice" aria-pressed={answer === option} onClick={() => choose(option)}>
      {option}
    </button>
  ))}
</div>
```

Place each hidden option beside the answer with your own offsets. Keyboard focus and a tap state reveal them, and a mouse pick keeps them shut until the pointer leaves, so reshuffled options never land under the cursor. While a pick is sent, keep the others hidden rather than dimmed.

```css
.answered {
  position: relative;
}
.answered > [aria-pressed="false"] {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}
.answered:not([aria-busy]):is(:has(:focus-visible), [data-open]) > [aria-pressed="false"] {
  opacity: 1;
  pointer-events: auto;
}
@media (hover: hover) {
  .answered:not([aria-busy], [data-held]):hover > [aria-pressed="false"] {
    opacity: 1;
    pointer-events: auto;
  }
}
```

## Bad vs good: row metadata

People scan a list for who owns each item, so never hide the owner behind a click or hover card. Do not repeat the same person on every row when the list is already filtered to them. Put owner and date after the title, drop the part the page scope already answers, and move them under the title only when the row is too narrow.

```tsx
// Bad: assignee hidden behind a popover, owner repeated on every row of their own page
<li className="task-row">
  <p className="task-title">{task.title}</p>
  <p className="text-xs">Owner: {person.name}</p>
  <InfoPopover aria-label="Details">Assigned to {task.assignee?.name ?? "nobody"}</InfoPopover>
</li>

// Good: one scannable line, owner omitted when the list is scoped to that person
const showAssignee = scope.personId !== task.assignee?.id
const assigneeName = !task.assignee ? "Unassigned" : task.assignee.isSelf ? "You" : task.assignee.name

<li className="flex items-center gap-3">
  {/* Add flex-1 only in a narrow list */}
  <p className="min-w-0 truncate">{task.title}</p>
  <div className="flex max-w-1/2 min-w-0 items-center gap-1.5 text-sm text-muted">
    {showAssignee ? (
      <span className="inline-flex min-w-0 items-center gap-1">
        {task.assignee ? <PersonAvatar person={task.assignee} className="size-4" /> : null}
        <span className="min-w-0 truncate">{assigneeName}</span>
      </span>
    ) : null}
    {showAssignee && task.due ? <span aria-hidden="true">·</span> : null}
    {task.due ? <DueTrigger task={task} className="shrink-0" /> : null}
  </div>
</li>
```

The date never shrinks, so the names truncate first.

Draw every person through one avatar component with a fixed size scale. Beside a printed name the avatar is decorative, so hide it from assistive tech, and load third-party photos with no referrer.

```tsx
// Bad: the initials join the accessible name, read as "JD Jane Doe"
<button>
  <Avatar><Avatar.Image src={person.photoUrl} /><Avatar.Fallback>JD</Avatar.Fallback></Avatar>
  Jane Doe
</button>

// Good
<button>
  <Avatar aria-hidden="true" className="size-6 shrink-0">
    <Avatar.Image src={person.photoUrl} alt="" referrerPolicy="no-referrer" className="object-cover" />
    <Avatar.Fallback>JD</Avatar.Fallback>
  </Avatar>
  Jane Doe
</button>
```

## Bad vs good: saved link rows

A saved link is one row: provider icon, a readable title in the foreground color and the site at the trailing edge. Use the resolved page title, or a clean offline name such as `Google Doc`, `owner/repo#12` or `example.com/brief`. A truncated raw URL in accent color reads as an error and cuts off the part that tells links apart.

```tsx
// Bad: a truncated accent URL over a passive status line
<a href={link.url} className="truncate text-accent">{link.url}</a>
<p className="text-xs text-muted">Added by you, link saved, content not read</p>

// Good
<a href={link.url} className="flex min-w-0 items-center gap-3">
  <ProviderIcon url={link.url} className="size-5 shrink-0" aria-hidden="true" />
  <span className="min-w-0 flex-1 truncate text-foreground">{link.title ?? offlineName(link.url)}</span>
  <span className="shrink-0 text-[13px] text-muted">{new URL(link.url).hostname}</span>
</a>
```

## Bad vs good: adding to a record

Give a record one capture field that infers what people type, such as a role, company, location, email, link, todo or note, and saves with Undo. Show only the attributes that hold a value, and make each one [editable in place](#bad-vs-good-in-place-editing) on click, double-click or tap, with a focusable trigger for the keyboard. Hide empty attributes instead of showing `+ Role`, `+ Company` and `Add a brief` buttons. Keep notes and todos together in the record's main view instead of a second entry box on each tab. When a save fails, show the error beside the field with the text kept.

Infer links and attributes from typed names only in private capture fields. Never infer links or guests in a field whose effects leave the app, such as an invitation description. Act there only on an explicit pick.

```tsx
// Bad: empty attribute buttons, a brief prompt and an entry box on every tab
<Button variant="ghost">+ Role</Button> <Button variant="ghost">+ Company</Button> <Button variant="ghost">Add a brief</Button>
<Tabs>
  <Tabs.Panel id="overview"><Input placeholder="Add a note, role, email or link, or type a todo" /></Tabs.Panel>
  <Tabs.Panel id="todos"><Input placeholder="Add a todo" /></Tabs.Panel>
</Tabs>

// Good: one capture field, filled attributes edited in place, notes and todos in one list
<form className="input-shell" onSubmit={(event) => captureWithUndo(event, record)}>
  <TextArea aria-label={`Add to ${record.name}`} placeholder="Add a note, todo or detail" className="input-field" />
</form>
<dl>
  {filledAttributes(record).map((attr) => (
    <InlineField key={attr.key} label={attr.label} value={attr.value} onSave={(value) => saveAttribute(record.id, attr.key, value)} />
  ))}
</dl>
<ul>{record.items.map((item) => <RecordItem key={item.id} item={item} />)}</ul>
```

## Bad vs good: removing an item

Ask once, beside the control, before anything is removed, including a small `×` on a row. Name the item and what goes with it in one line. Skip warning walls, typed confirmations and extra checkboxes.

```tsx
// Bad: the cross removes at once, or a warning wall lists every child
<button aria-label="Remove" onClick={() => remove(item.id)}><XIcon aria-hidden="true" /></button>
<AlertDialog.Body><p className="font-bold uppercase">Warning! This action is permanent!</p></AlertDialog.Body>

// Good: the same cross opens a one-line confirm anchored to it
<ConfirmPopover title={`Remove ${item.title}?`} confirmLabel="Remove" onConfirm={() => remove(item.id)}>
  <button aria-label={`Remove ${item.title}`}><XIcon aria-hidden="true" /></button>
</ConfirmPopover>
```

Hide the item rather than disabling it for records that can never be deleted, since no action on the page can make it available.

## Bad vs good: single toast slot and editor states

Give each page or workspace one toast slot. A new message replaces the current one, and its **Undo** runs the inverse of the exact change it reports, captured when that change saved. When an async follow-up such as enrichment finishes after the save, merge its result into the saved record instead of overwriting facts already saved. On `320 px` and `390 px` phones, wrap each sentence of the toast in an `inline-block` span so a line never splits a number from its noun, and pad the scroll container by the visible toast height plus its gap so the last row scrolls clear.

```tsx
// Bad: Undo restores whatever is current when pressed
<Button variant="secondary" onPress={() => restore(currentRecord)}>Undo</Button>

// Good: one slot, and Undo carries the inverse of the change it reports
type Toast = { sentences: string[]; tone: "status" | "alert"; undo?: () => Promise<void> }
const saved = await saveDetails(record.id, draft)
showToast({ sentences: [`Added ${saved.ids.length} todos.`, `Saved to ${record.name}.`], tone: "status", undo: () => removeDetails(saved.ids) })

<div role={toast.tone} className="toast">
  {toast.sentences.map((sentence) => <span key={sentence} className="inline-block">{sentence}</span>)}
  {toast.undo ? <Button variant="ghost" onPress={toast.undo}>Undo</Button> : null}
</div>
```

```css
:root { --toast-height: 44px; }
.toast {
  position: fixed;
  right: var(--toast-right, 24px);
  bottom: 24px;
  min-height: var(--toast-height);
  border-radius: 12px;
  background: var(--toast-bg);
  color: var(--toast-fg);
  box-shadow: var(--elev-3);
}
body:has(.toast) .page-scroller { padding-bottom: calc(var(--toast-height) + 48px); }
@media (max-width: 639px) {
  .toast { right: auto; left: 50%; translate: -50% 0; bottom: calc(var(--dock-clearance) + 12px); }
}
```

Set `--toast-right` past a docked side panel so the toast lands over the pane that changed. Give the light toast inverted ink and the dark toast the lifted `--overlay` with a hairline.

A capture field that reads typed text, shows what it found and then saves passes through several phases. Overlapping booleans and timers let a late read overwrite a newer draft or leave a spinner up after a failure. Hold one phase at a time in a reducer and drop results from stale requests.

```ts
// Bad: flags that can both be true, and a timer nobody cancels
const [isReading, setIsReading] = useState(false)
const [isSaving, setIsSaving] = useState(false)
setTimeout(() => setIsReading(false), 800)

// Good: one phase at a time, and the reducer ignores a read whose request id is stale
type EditorState =
  | { phase: "idle" }
  | { phase: "reading"; requestId: number; text: string }
  | { phase: "ready" | "saving"; text: string; parsed: Capture }
  | { phase: "failed"; text: string; message: string }

case "parsed":
  return state.phase === "reading" && state.requestId === event.requestId ? { phase: "ready", text: state.text, parsed: event.parsed } : state
```

## Bad vs good: placing a new item

When a saved item belongs further down a sorted list, show it first with a brief soft accent glow, hold it about 300 ms, then slide every moved row into place with transforms only. Place rows at once under reduced motion, keep the item when a refreshed first page omits it, and offer Open in the save toast.

```tsx
// Bad: the new row may sort off screen or past the refreshed first page
await createItem(draft);
setRows(await fetchFirstPage(sort));

// Good
const saved = await createItem(draft);
setRows((rows) => [saved, ...rows.filter((r) => r.id !== saved.id)]); // first, tinted by markFresh
markFresh(saved.id);
setTimeout(() => setRows((rows) => sortRows(rows, sort)), 300); // then a FLIP slide per moved row
toast("Added", { actionProps: { children: "Open", onPress: () => open(saved.id) } });

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
if (!reduced) row.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 440 });
```

## Bad vs good: keyboard handlers and client search

For Enter on text fields during IME composition, see `modern-web-guidance` (`ime-safe-enter-submit`). Global shortcuts skip events that are already handled, repeated or composing, yield while a modal dialog is open, and leave Ctrl+letter alone on macOS, where it edits text. Horizontal arrow-key tab handlers ignore `defaultPrevented`, composing, `Alt`, `Ctrl` and `Meta` so browser Back and word-jump shortcuts keep working, and call `preventDefault()` on handled arrows so the page or tablist does not scroll.

```tsx
// Bad: the shortcut fires over dialogs and during composition
window.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === "k") togglePanel();
});

// Good
const onKey = (e: KeyboardEvent) => {
  if (!(isMac ? e.metaKey : e.ctrlKey) || e.key.toLowerCase() !== "k") return;
  if (e.defaultPrevented || e.repeat || e.isComposing) return;
  if (document.querySelector('[role="alertdialog"], [role="dialog"][aria-modal="true"]')) return;
  e.preventDefault();
  togglePanel();
};

const onTabKeyDown = (e: React.KeyboardEvent<HTMLElement>, move: (dir: 1 | -1) => void) => {
  if (e.defaultPrevented || e.nativeEvent.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
  const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
  if (!dir) return;
  e.preventDefault();
  move(dir);
};
```

Client-side filters and mention pickers fold accents and locale casing for matching, match every word of the query, rank exact and prefix matches above inner ones, and announce the count. The displayed text keeps its original spelling.

```tsx
// Bad: "jose" misses "José", "isik" misses "Işık", and a second word ends every match
const hits = items.filter((i) => i.name.toLowerCase().includes(query.toLowerCase()))

// Good
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i").toLowerCase()
const words = fold(query.trim()).split(/\s+/)
const hits = items
  .filter((i) => words.every((w) => fold(`${i.name} ${i.email}`).includes(w)))
  .sort((a, b) => Number(fold(b.name).startsWith(words[0])) - Number(fold(a.name).startsWith(words[0]))) // prefix matches first
<output aria-live="polite">{hits.length ? `${hits.length} matches` : "No matches"}</output>
```

## Bad vs good: touch sizes and phone sheets

Size controls through one token that grows under `any-pointer: coarse` (phones, tablets and touch laptops with a trackpad), and raise input text to `16px` there so phones do not zoom on focus.

```css
/* Bad: 36 px targets and 14 px input text on touch too */
.input {
  height: 36px;
  font-size: 14px;
}

/* Good */
:root {
  --control: 32px;
  --input-text: 14px;
}
@media (any-pointer: coarse) {
  :root {
    --control: 44px;
    --input-text: 16px;
  }
}
.button,
.input {
  min-height: var(--control);
}
.input,
textarea {
  font-size: var(--input-text);
}
```

On desktop, a side panel can dock beside the page so the page reflows and never overflows. On phones, one option is a bottom sheet over a scrim that closes it, with a grab handle, rounded top corners and safe-area padding.

```css
/* Bad: a 380 px side panel is wider than a 360 px phone */
.panel {
  position: fixed;
  inset: 0 0 0 auto;
  width: 380px;
}

/* Good: the same panel becomes a bottom sheet on phones */
@media (max-width: 767px) {
  .panel {
    inset: 72px 0 0;
    width: auto;
    border-radius: 18px 18px 0 0;
    padding-bottom: env(safe-area-inset-bottom);
  }
}
```

## Bad vs good: floating docks and concentric corners

When a phone dock floats, keep nested corners concentric. The outer radius equals the inner radius plus the gap and border between them, so in the example a `20px` dock with a `4px` inset and `1px` border holds a `15px` active indicator. `border-radius: 999px` clamps to half the height, which turns a wide indicator into a pinched oval. Keep `999px` for detached circular buttons.

```css
/* Bad: a pill inside a pill, and a blurred header that owns the fixed dock */
header { backdrop-filter: blur(16px); }
header .dock { position: fixed; bottom: 12px; border-radius: 999px; }
.dock [aria-current="page"] { border-radius: 999px; }

/* Good: concentric corners, with the blur on the dock itself */
.dock {
  position: fixed;
  bottom: max(12px, env(safe-area-inset-bottom));
  padding: 4px;
  border: 1px solid var(--border);
  border-radius: 20px;
  background: color-mix(in oklab, var(--surface) 72%, transparent);
  backdrop-filter: blur(16px) saturate(1.6);
}
@media (prefers-reduced-transparency: reduce) { .dock { background: var(--surface); } }
.dock [aria-current="page"] { border-radius: 15px; }
.round-button { border-radius: 999px; }
```

`backdrop-filter`, `transform` and `filter` make an element the containing block for its `position: fixed` descendants, so a dock inside a blurred `<header>` scrolls and clips with it. Render the dock as a sibling of the header, or blur a `::before` layer instead. Check the dock at `320 px` as well as `390 px`, where neighboring labels must still read as separate.

## Bad vs good: label target controls

The square and its text must both toggle. In a compound checkbox, a control rendered as a sibling of the label part ignores clicks on the square, so nest it inside the label part. Keep descriptions and field errors outside it so they do not toggle the box.

```tsx
<Checkbox isSelected={done} onChange={setDone}>
  <Checkbox.Content className="flex min-h-11 items-center gap-2.5">
    <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
    <Label>{task.title}</Label>
  </Checkbox.Content>
</Checkbox>
```

## Bad vs good: narrow rails and translated labels

A Settings menu label reads `Settings`, `Einstellungen` or `Ayarlar`. A fixed 76 px rail can clip or crowd translated labels even when the viewport itself fits.

```jsx
// Bad
<nav aria-label={t.navigation} className="flex w-[76px] flex-col">
  <a href="/settings" className="flex flex-col items-center px-2 py-2">
    <SettingsIcon aria-hidden="true" />
    <span className="truncate">{t.settings}</span>
  </a>
</nav>

// Good
<nav aria-label={t.navigation} className="flex w-max min-w-[76px] flex-col">
  <a href="/settings" className="flex flex-col items-center px-2 py-2">
    <SettingsIcon aria-hidden="true" />
    <span>{t.settings}</span>
  </a>
</nav>
```

Let a labeled rail grow with its content. If the design calls for an icon-only rail at a breakpoint, hide the visual labels for as long as the rail stays narrow and retain accessible names. Widen the rail when the labels reappear.

## Bad vs good: mobile date grids and overlay containment

Native `date`, `month`, and `time` inputs enforce wider intrinsic widths in iOS Safari than desktop browsers. Start date/time form grids at `grid-cols-1` on phones and add `min-w-0` so inputs never overflow bordered cards or overlap neighboring columns. Never place `contain: layout`, `paint`, `strict`, or `content` (`contain-layout`, `contain-content`) on an ancestor that renders `position: fixed` sheets or dialogs, because layout containment traps fixed positioning inside that box and misaligns pointer hit targets.

```tsx
// Bad: 2 columns at 390px and layout containment around a fixed modal/sheet
<section style={{ contain: "layout paint" }}>
  <div className="grid grid-cols-2 gap-3">
    <input type="month" />
    <div className="flex gap-2"><Button>1</Button><Button>2</Button></div>
  </div>
  <div className="fixed inset-0" role="dialog">...</div>
</section>

// Good: 1 column on narrow phones, shrinkable grid items, and overflow-x-clip without containment
<section className="overflow-x-clip">
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <input type="month" className="w-full min-w-0" />
    <div className="flex flex-wrap gap-2"><Button>1</Button><Button>2</Button></div>
  </div>
</section>
```

## Bad vs good: direct pickers

| Avoid                                                     | Prefer                                                                                                                           |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| A list of window titles to choose what to capture.        | Highlight the window under the pointer and capture on click, with Escape to cancel and the list kept as a keyboard fallback.     |
| A text field that expects a language code such as `tr-TR`. | A searchable popover with recent and preferred languages pinned first, each shown by name, and `Auto` as the default.            |

## Bad vs good: connected accounts

Listing every unconnected provider as a permanent row with `Connect` or `Connect another` bloats settings screens. Show only connected accounts, and place a compact `+` button in the card header to toggle inline provider tiles.

```tsx
// Bad: uppercase section kickers and permanent Connect rows for every provider
<section>
  <h2>Sign-in accounts</h2>
  <h3>CONNECTED</h3>
  <ul>{accounts.map(renderConnectedRow)}</ul>
  <h3>ADD A SIGN-IN</h3>
  <ul>
    {providers.map((p) => (
      <li key={p.id}>
        <ProviderLogo provider={p.id} />
        <span>{p.label}</span>
        <button>{countOf(p.id) ? "Connect another" : "Connect"}</button>
      </li>
    ))}
  </ul>
</section>

// Good: compact + toggle in header, auto-opened only when empty, Escape and connect restore focus
<section>
  <header className="flex items-start justify-between gap-3">
    <h2>Sign-in accounts</h2>
    {hasConnectable && accounts.length > 0 && (
      <button
        ref={addRef}
        type="button"
        aria-label="Add a sign-in"
        aria-expanded={pickerOpen}
        aria-controls="signin-picker"
        onClick={() => setPickerOpen((open) => !open)}
      >
        <PlusIcon aria-hidden="true" />
      </button>
    )}
  </header>
  {(pickerOpen || accounts.length === 0) && hasConnectable && (
    <div
      id="signin-picker"
      role="region"
      aria-label="Add a sign-in"
      onKeyDown={(e) => {
        if (e.key === "Escape" && accounts.length > 0) {
          setPickerOpen(false);
          addRef.current?.focus();
        }
      }}
    >
      {providers.map((p) => renderCompactProviderTile(p))}
    </div>
  )}
  <ul>{accounts.map(renderConnectedRow)}</ul>
</section>
```

## Bad vs good: comparison matrix and cost chart

Keep comparison tables scannable with a tinted product column, concrete outcome rows, and checkmarks or 1 to 3 word alternatives. Keep cost charts together in one card with one shared top legend, direct bar-end labels, discrete blocks for counts, and one bottom methodology footnote.

```tsx
// Bad: filler "Capability" column, multi-clause datasheet prose, and a redundant H2 subtitle
<p>Every row compares our tool with the baseline using the same database.</p>
<table>
  <thead><tr><th>Capability</th><th>Product</th><th>Baseline</th></tr></thead>
  <tbody>
    <tr><th>Sign-in flow</th><td>Same-tab PKCE S256, HttpOnly cookie, 60s single-use ticket</td><td>Popup window</td></tr>
    <tr><th>MCP server</th><td>CIMD, DCR, consent card, and client setup helpers</td><td>Not included</td></tr>
  </tbody>
</table>

// Good: highlighted product column, outcome rows, short alternatives, and CSS-contained sr-only wrappers
<div className="relative overflow-x-auto rounded-2xl border p-3">
  <table className="matrix">
    <thead>
      <tr>
        <th scope="col" className="relative"><span className="sr-only">Feature</span></th>
        <th scope="col" className="matrix-us"><ProductMark /> Product</th>
        <th scope="col"><BaselineMark /> Baseline</th>
      </tr>
    </thead>
    <tbody>
      <tr><th scope="row">Sign-in in the same tab</th><td className="matrix-us"><CheckIcon /></td><td>Popup</td></tr>
      <tr><th scope="row">Apple client secret renewal</th><td className="matrix-us">Automatic</td><td>Manual</td></tr>
      <tr><th scope="row">OAuth 2.1 and MCP server</th><td className="matrix-us"><CheckIcon /></td><td><DashIcon /></td></tr>
    </tbody>
  </table>
</div>

// Good: one cost-chart card with shared legend, direct bar-end labels, and discrete unit blocks
<section className="rounded-2xl border p-6">
  <h2>What it costs to self-host</h2>
  <p>Lower is better. Each metric has its own scale.</p>
  <ul className="flex flex-wrap gap-6">{stacks.map((s) => <li key={s.id}>{s.logo} {s.name}</li>)}</ul>
  <div className="grid gap-4 py-5 md:grid-cols-[260px_1fr]">
    <div><h3>Idle RAM, 1 app</h3><p>40–80× less than Stack C</p></div>
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3"><span className="bar" style={{ ["--ratio"]: 0.012 }} /><span>37 MiB</span></div>
      <div className="flex items-center gap-3"><span className="bar" style={{ ["--ratio"]: 1 }} /><span>1.5–3 GB</span></div>
    </div>
  </div>
  <p className="text-sm text-muted">Stack A measured on Linux x86_64. Others are typical self-hosted estimates.</p>
</section>
```

## Bad vs good: tabbed hero stage and dark-mode theme sync

Top-align split hero columns beside variable-height tabbed previews, keep all panels mounted with `hidden`, and drive embedded widget themes and theme-toggle icons from CSS so SSR and external toggles stay aligned.

```tsx
// Bad: items-center jumps vertically on tab switch, unmounting replays loading spinners, React state desyncs theme icon
<div className="grid items-center lg:grid-cols-12">
  <HeroCopy />
  <div className="lg:col-span-7">
    {tab === "consent" && <ConsentCard theme={dark ? "dark" : "light"} />}
    {tab === "mcp" && <MCPSetupCard theme={dark ? "dark" : "light"} />}
  </div>
</div>

// Good: items-start, stable min-height, persistent hidden panels, and CSS theme="auto"
<div className="grid items-start lg:grid-cols-12">
  <HeroCopy />
  <div className="lg:col-span-7 sm:min-h-[496px]">
    <div hidden={tab !== "consent"}><ConsentCard theme="auto" /></div>
    <div hidden={tab !== "mcp"}><MCPSetupCard theme="auto" /></div>
  </div>
</div>
```

## Bad vs good: landing chapters and guided setup stages

Pairs with [tabbed hero stage](#bad-vs-good-tabbed-hero-stage-and-dark-mode-theme-sync), [keyboard handlers](#bad-vs-good-keyboard-handlers-and-client-search) and [touch sizes](#bad-vs-good-touch-sizes-and-phone-sheets) (`--control`). Scale miniature pointer scenes from a parent container's `cqw` size and nest the pointer inside its click target.

```tsx
// Bad: bordered endpoint box over side-by-side setup cards, dark window on dark stage, detached pointer
<section>
  <div className="rounded-xl border p-4">
    <code aria-label="Endpoint URL">https://app.example.com/endpoint</code>
  </div>
  <div className="grid gap-4 md:grid-cols-2">
    <div className="rounded-xl border p-5">
      <IconChip /> <h3>Client A</h3>
      <ol><li><span className="circle">1</span> Open Settings</li></ol>
    </div>
    <div className="rounded-xl border p-5">
      <IconChip /> <h3>Client B</h3>
      <ol><li><span className="circle">1</span> Open Integrations</li></ol>
    </div>
  </div>
  <div className="stage-dark">
    <DarkPreviewWindow />
    <Pointer style={{ left: 214, top: 132 }} />
  </div>
</section>

// Good: CSS-synced stage contrast, roving tablist/tabpanel, aria-current, stable Pause label, inert mini scene
const autoPlay = inView && !paused && !held && !reducedMotion;

<section className="stage-shell" data-play={autoPlay || undefined}>
  <div className="client-bar">
    <div role="tablist" aria-label="Client" onKeyDown={(e) => onTabKeyDown(e, moveClient)}>
      {clients.map((c) => (
        <button
          key={c.id}
          type="button"
          role="tab"
          id={`tab-${c.id}`}
          aria-controls={`panel-${c.id}`}
          aria-selected={client === c.id}
          tabIndex={client === c.id ? 0 : -1}
        >
          {c.label}
        </button>
      ))}
    </div>
    <div className="endpoint-bar">
      <code>https://app.example.com/endpoint</code>
      <button type="button" onClick={copy}>Copy</button>
    </div>
  </div>

  <div className="stage-grid" role="tabpanel" id={`panel-${client}`} aria-labelledby={`tab-${client}`}>
    <ol className="hairline-rail">
      {steps.map((s, i) => (
        <li key={s.id}>
          <button
            type="button"
            aria-current={i === active ? "step" : undefined}
            onClick={() => select(i)}
          >
            <span>{i + 1}</span> {s.title}
          </button>
          <span className="rail-progress" aria-hidden="true" />
        </li>
      ))}
    </ol>

    <div className="stage-backdrop">
      <button
        type="button"
        className="stage-pause"
        aria-pressed={paused}
        onClick={() => setPaused((p) => !p)}
      >
        Pause
      </button>

      <div className="mini-frame" aria-hidden="true">
        <div className="mini-scene">
          <span className="stage-loop" />
          <div className="mini-target">
            <BrandMark className="mini-mark" />
            <span>Integrations</span>
            <Pointer className="mini-pointer" />
          </div>
        </div>
      </div>
    </div>
  </div>
</section>
```

```css
/* Invert stage tokens under the same CSS theme selector as the preview window */
.stage-backdrop { background: var(--stage-bg); }

/* Resting styles match the finished frame for SSR, no-JS and reduced motion */
/* Wrap .mini-scene so cqw resolves against .mini-frame, not itself */
.mini-frame { container-type: inline-size; }
.mini-scene { aspect-ratio: 16 / 10; font-size: 2.6cqw; }
.mini-mark { width: 1.2em; height: 1.2em; }
.mini-target { position: relative; }
.mini-pointer { position: absolute; inset-inline-end: 0.9em; inset-block-start: 0.8em; }

/* Attach keyframe animations only once JS enables playback. autoPlay drives data-play */
.rail-progress { transform-origin: left; }
.rail-progress:dir(rtl) { transform-origin: right; }
.stage-shell:not([data-play]) .rail-progress,
.stage-shell:not([data-play]) .stage-loop {
  animation-play-state: paused;
}

/* Reveal staggered rail items immediately on focus. Latch keyframe reveals on focusin so blur does not replay them */
.hairline-rail:has(:focus-visible) > li {
  opacity: 1;
  transform: none;
  transition: none;
}

.stage-pause { min-width: var(--control); min-height: var(--control); }

@media (prefers-reduced-motion: reduce) {
  .stage-pause { display: none; }
  .rail-progress,
  .stage-loop { animation: none; }
}
```

## Bad vs good: tool switchers and docs subpages

Docs and catalog pages feel dull when flat pills sit over bare `<pre>` blocks. Set elevated cards on a lightly tinted canvas, switch tools with logo tiles whose active state matches the terminal ink, and put commands under a named dark bar whose **Copy** turns to **Copied**. Keep menu paths bold per `writing-guidelines/references/product-pages.md`.

```css
/* Bad: flat pills whose nowrap labels squeeze the icons at 320px */
.tab-list { display: flex; flex-wrap: wrap; gap: 8px; }
.tab { border-radius: 999px; border: 1px solid var(--border); padding: 0 12px; white-space: nowrap; }

/* Good: logo tiles keep icon width and wrap their labels */
.subpage { background: var(--canvas); }
.install-card { border: 1px solid var(--border); border-radius: 20px; background: var(--surface); box-shadow: var(--lift); }
.tool-tabs { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 6px; padding: 6px; background: var(--surface-hover); }
.tool-tab svg { flex: 0 0 auto; }
.tool-tab.is-active { background: var(--terminal); color: var(--terminal-text); }
@media (max-width: 760px) {
  .tool-tabs { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .tool-tab { padding: 8px 10px; line-height: 1.2; }
}
```

```html
<!-- Bad: bare command block -->
<pre><code>claude plugin marketplace add org/repo</code></pre>

<!-- Good: named terminal bar and bold menu path -->
<div class="command">
  <div class="command-bar">
    <span>Terminal</span>
    <button class="copy-button" type="button">Copy</button>
  </div>
  <pre><code>claude plugin marketplace add org/repo</code></pre>
</div>
<aside class="desktop-callout">
  <h3>Desktop app</h3>
  <p>Select <strong>+</strong> beside the prompt, then <strong>Plugins</strong> and <strong>Add plugin</strong>.</p>
</aside>
```
