# Control examples

These React examples use native controls and HeroUI v3. The host provides verified logo assets and callbacks. Do not install HeroUI just to copy these examples. Adapt them to the installed design system and load verified official integration and client SVGs from local assets rather than inventing placeholder icons or falling back to monochrome letters.

## Bad vs good: OTP verification codes

Avoid rendering one wide generic box wrapped in multiple stacked bordered buttons and redundant helper captions. Render discrete `3 + 3` slots backed by a single native `autoComplete="one-time-code"` `<input>`, with quiet inline links for secondary actions.

```tsx
// Bad: confusing generic input, heavy stacked secondary buttons, noisy captions
<form>
  <input type="text" placeholder="123456" className="w-full text-center" />
  <p>Enter the 6-digit code from your email.</p>
  <button type="submit">Verify</button>
  <button type="button" className="btn-outline">Resend code</button>
  <button type="button" className="btn-outline">Back to sign in</button>
</form>

// Good: clean 3 + 3 digit slots synced to one native one-time-code input + quiet links
<div className="otp-group">
  <input
    type="text"
    inputMode="numeric"
    autoComplete="one-time-code"
    maxLength={6}
    aria-label="6-digit verification code"
    value={code}
    onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
    className="otp-native-overlay"
  />
  {[0, 1, 2, -1, 3, 4, 5].map((slot, i) =>
    slot < 0 ? (
      <span key={i} className="otp-dash" aria-hidden="true" />
    ) : (
      <span key={slot} data-filled={Boolean(code[slot])} className="otp-slot">
        {code[slot] ?? ""}
      </span>
    )
  )}
</div>
<div className="otp-footer-links">
  <button type="button" className="link-quiet" onClick={resend}>Resend</button>
  <span aria-hidden="true">·</span>
  <button type="button" className="link-quiet" onClick={back}>Back to sign in</button>
</div>
```

## Bad vs good: alerts, callouts, and status blocks

Avoid single-side thick accent borders (`border-left`, `border-inline-start`), especially on rounded boxes where `border-radius` bends the thick stroke into a curved crescent mark. Replace them with a uniform `1px` tinted border and quiet surface fill, or a hairline horizontal divider for standalone editorial notes:

```css
/* Bad: 3px left border on a 10px radius bends into a curved crescent mark */
.alert {
  padding: 12px 16px;
  border: 1px solid var(--border);
  border-inline-start: 3px solid var(--note);
  border-radius: 10px;
  background: var(--subtle);
}

/* Good: uniform 1px tinted border with a quiet surface tint */
.alert {
  padding: 12px 16px;
  border: 1px solid color-mix(in srgb, var(--note) 26%, var(--border));
  border-radius: 10px;
  background: color-mix(in srgb, var(--note) 7%, var(--subtle));
}
```

```tsx
// Bad: flat colored left bar or rounded card with thick left stripe
<aside className="border-s-2 border-primary ps-5">
  <h2>Age ratings vs scene filtering</h2>
  <p>A rating describes a film as a whole.</p>
</aside>

<div className="rounded-xl border border-border border-l-4 border-l-amber-500 bg-surface p-4">
  <p className="font-semibold">Pending verification</p>
</div>

// Good: hairline horizontal rule for section separation, uniform 1px tinted surface for callouts
<aside className="border-t border-border pt-7">
  <h2>Age ratings vs scene filtering</h2>
  <p>A rating describes a film as a whole.</p>
</aside>

<div className="rounded-xl border border-amber-500/30 bg-amber-500/8 p-4">
  <p className="font-semibold text-amber-600 dark:text-amber-400">Pending verification</p>
</div>
```

## Bad vs good: OAuth consent and stack comparisons

Show an official verified client mark beside clear requested scopes (no nested bordered boxes), and draw benchmark bars with linear proportions in the product's brand accent paired with official partner logos:

```tsx
// Bad: off-brand green accent, text-only stack labels, logarithmic bars
<div className="bar-offbrand" style={{ width: `${Math.log10(ram) * 30}%` }}>
  Alternative A - 40 MiB
</div>

// Good: brand accent, official partner marks, linear percentage scale
<div className="flex items-center justify-between gap-3">
  <span className="inline-flex items-center gap-2 font-medium">
    <BrandLogo /> {stack.name}
  </span>
  <span className="font-mono text-xs tabular-nums">{stack.ramLabel}</span>
</div>
<div className="h-2.5 rounded-full bg-surface-secondary overflow-hidden">
  <div
    className={stack.isOwn ? "h-full rounded-full bg-accent" : "h-full rounded-full bg-foreground/20"}
    style={{ width: `${(stack.ramMiB / maxMiB) * 100}%` }}
  />
</div>
```

## Mobile-safe HeroUI v3 tab strips (`390 px`)

In `@heroui/styles`, `.tabs__tab` defaults to `width: 100%` and `padding-inline: 1rem`, which wraps multi-word tabs onto two lines or clips right-hand tabs on `390 px` viewports when paired with `flex-shrink: 0`. Keep `.tabs__tab` single-line and auto-sized on narrow screens:

```css
.stage-tabs .tabs__tab {
  white-space: nowrap;
}

@media (max-width: 639px) {
  .stage-tabs .tabs__tab {
    width: auto;
    flex: 1 0 auto;
    padding-inline: 0.5rem;
    font-size: 0.75rem;
  }
}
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
      <h3 className="text-sm font-medium">Hidden events</h3>
      <p className="text-sm text-muted">{hiddenCount} hidden</p>
    </div>
    <Button variant="secondary" onPress={openHiddenEvents}>
      Manage
    </Button>
  </div>
</section>
```

## Scrollable manager

Inside the host's dialog, give the results the scrolling space. The query and final action stay reachable as the list grows.

```css
.manager {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  max-block-size: 80dvh;
}
.manager-results {
  overflow-y: auto;
}
```

```jsx
<section className="manager" aria-label="Manage items">
  <label>
    Find an item{" "}
    <input
      type="search"
      value={query}
      onChange={(event) => setQuery(event.target.value)}
    />
  </label>
  <ul className="manager-results">{matchingItems.map(renderRow)}</ul>
  <button type="button" onClick={close}>
    Done
  </button>
</section>
```

## Account identity and action

Give the account identifier room and keep actions people need on that row. A tooltip can name a useful icon, but it cannot give a redundant action a purpose.

**Bad**

A healthy account gets a separate photo action and a permission badge. Both compete with the address and Sync, even though routine sync can pick up photos once the account grants access.

```tsx
<div className="account-row">
  <span>{account.email}</span>
  <Badge>{account.contactAccess ? "Photos enabled" : "Photos off"}</Badge>
  <Button isIconOnly aria-label="Add contact photos" onPress={openPhotoSetup}>
    <PhotoIcon aria-hidden="true" />
  </Button>
  <Button onPress={sync}>Sync</Button>
  <Button onPress={openDisconnectConfirmation}>Disconnect</Button>
</div>
```

**Good**

One sync action handles authorized updates. An expired connection offers Reconnect in its place. Use the existing connection flow if a person needs to grant access.

```tsx
import { Button } from "@heroui/react"

const actionLabel = account.needsReconnect ? "Reconnect" : "Sync"

<div className="flex min-h-12 items-center gap-3 border-b border-separator py-2">
  <img src={account.logoUrl} alt="" width={20} height={20} className="size-5 shrink-0 object-contain" />
  <p className="min-w-0 flex-1 truncate text-sm font-medium" title={account.email}>
    {account.email}
  </p>
  <Button
    variant="ghost"
    size="sm"
    aria-label={`${actionLabel} ${account.email}`}
    onPress={account.needsReconnect ? reconnect : sync}
  >
    {actionLabel}
  </Button>
  <Button
    variant="ghost"
    size="sm"
    aria-label={`Disconnect ${account.email}`}
    onPress={openDisconnectConfirmation}
  >
    Disconnect
  </Button>
</div>
```

Use the same sync path for a manual refresh and a scheduled run. Queue optional enrichment only for an account that granted access. The background job owns its retries.

```ts
async function syncMailbox(account: Mailbox) {
  await syncMessages(account);
  if (account.contactAccess) enqueueContactPhotoSync(account.id);
}
```

The logo URL comes from the app's verified integration asset map. Reuse the existing confirmation flow. If identifying similar addresses requires the full value on mobile, allow a deliberate line break or provide an accessible detail view instead of hiding the distinguishing portion.

## Bad vs good: sidebar and topbar user menu

Avoid pairing a dead, non-interactive avatar with a detached icon-only sign-out button in a sidebar or top bar. People expect their avatar to open account details and session controls, whereas a bare exit icon forces them to guess what it signs out of. Turn the avatar itself into a clickable menu trigger (`aria-haspopup="menu"`) that opens a popover with the user's name and email, profile or settings link, and a labeled `Sign out` item.

```tsx
// Bad: non-interactive avatar wrapper beside a detached icon-only sign-out button
<aside className="flex w-16 flex-col items-center justify-between border-r border-border py-4">
  <span title={user.name}>
    <UserAvatar user={user} />
  </span>
  <Button isIconOnly variant="ghost" aria-label="Sign out" onPress={signOut}>
    <LogOutIcon className="size-4" aria-hidden="true" />
  </Button>
</aside>

// Good: clickable avatar trigger opening a menu popover with identity, settings, and Sign out
<header className="flex items-center justify-between border-b border-border px-6 py-3">
  <a href="/" className="font-semibold">Workspace</a>
  <div className="relative">
    <button
      type="button"
      aria-haspopup="menu"
      aria-expanded={menuOpen}
      aria-controls={menuOpen ? "account-menu" : undefined}
      aria-label={`Account menu for ${user.name}`}
      onClick={() => setMenuOpen((prev) => !prev)}
      className="flex items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <UserAvatar user={user} />
    </button>
    {menuOpen ? (
      <div
        id="account-menu"
        role="menu"
        aria-label="Account"
        className="absolute right-0 mt-2 w-60 rounded-xl border border-border bg-surface p-1.5 shadow-md"
      >
        <div className="border-b border-border px-2.5 py-2">
          <p className="truncate text-sm font-medium">{user.name}</p>
          <p className="truncate text-xs text-muted">{user.email}</p>
        </div>
        <a
          href="/settings/profile"
          role="menuitem"
          className="mt-1 flex w-full items-center rounded-lg px-2.5 py-2 text-sm hover:bg-subtle"
        >
          Profile and settings
        </a>
        <button
          type="button"
          role="menuitem"
          onClick={signOut}
          className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-sm text-danger hover:bg-subtle"
        >
          Sign out
        </button>
      </div>
    ) : null}
  </div>
</header>
```

When a page renders no user avatar, such as an onboarding screen with only a brand link and session escape hatch, a clearly labeled text `Sign out` button works cleanly on its own.

## Bulk selection

Two files can share a name. Show the folder beside it and give each row an independent disclosure. The group uses native checkboxes.

```tsx
import { useState } from "react";

type FileRow = { id: string; name: string; folder: string; details: string };

export function FileSelection({ files }: { files: FileRow[] }) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selected = new Set(selectedIds);
  const count = files.filter((file) => selected.has(file.id)).length;
  const allSelected = files.length > 0 && count === files.length;

  return (
    <fieldset>
      <legend>Files</legend>
      <label>
        <input
          type="checkbox"
          checked={allSelected}
          disabled={!files.length}
          ref={(box) => {
            if (box) box.indeterminate = count > 0 && !allSelected;
          }}
          onChange={() =>
            setSelectedIds(allSelected ? [] : files.map((file) => file.id))
          }
        />
        Select all
      </label>
      {files.map((file) => (
        <div key={file.id}>
          <label>
            <input
              type="checkbox"
              checked={selected.has(file.id)}
              onChange={(event) =>
                setSelectedIds(
                  event.target.checked
                    ? [...selectedIds, file.id]
                    : selectedIds.filter((id) => id !== file.id),
                )
              }
            />
            {file.name} · {file.folder}
          </label>
          <details>
            <summary>
              Details for {file.name} in {file.folder}
            </summary>
            {file.details}
          </details>
        </div>
      ))}
    </fieldset>
  );
}
```

## Save and retry

When loading failed, retry the current request. When saving failed, keep the editor mounted with its draft. This form accepts the host's save function and stays on the current record.

```tsx
import { useState } from "react";

export function NoteEditor({
  initial,
  save,
}: {
  initial: string;
  save: (text: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState(initial);
  const [state, setState] = useState("idle");

  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        setState("saving");
        try {
          await save(draft);
          setState("saved");
        } catch {
          setState("failed");
        }
      }}
    >
      <label>
        Note{" "}
        <textarea
          value={draft}
          readOnly={state === "saving"}
          onChange={(event) => {
            setDraft(event.target.value);
            setState("idle");
          }}
        />
      </label>
      <button disabled={state === "saving"}>
        {state === "saving"
          ? "Saving…"
          : state === "failed"
            ? "Retry save"
            : "Save"}
      </button>
      <output>
        {state === "failed"
          ? "Couldn’t save your note."
          : state === "saved"
            ? "Saved"
            : ""}
      </output>
    </form>
  );
}
```

Mount the editor with the record's ID as its React key when switching between records. For services that can commit before a response is lost, use the service's retry-safe write.

## Resume after sign-in

Return someone to the item and action they chose. This client-side example uses the host's sign-in route. Its handler validates the return path and stores it with the login transaction before leaving the site.

```js
const { pathname, search, hash } = window.location;
const query = new URLSearchParams({ returnTo: pathname + search + hash });
window.location.assign("/sign-in?" + query);
```

After the session is ready, the host returns to the validated destination. A restricted action still requires its own authorization.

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
  <a href="/manual/pages/1"
    ><img src="/thumbs/cover.webp" alt="Cover page" width="80" height="80"
  /></a>
  <a href="/manual/pages/2"
    ><img
      src="/thumbs/assembly.webp"
      alt="Assembly diagram"
      width="80"
      height="80"
  /></a>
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

Use a crop only when the distinguishing detail remains visible.

## Bad vs good: view headings and responsive toolbars (`390 px` and `320 px`)

Avoid repeating the active navigation tab as a visible `H1`, mixing borderless text actions with bordered icon buttons at tight gaps, letting narrow-screen framework rules stretch compact icon buttons vertically, wrapping a header range into multiple lines on phones, or leaving an empty action wrapper in read-only mode:

```tsx
// Bad: redundant tab H1, mixed ghost text + 4px gap, wrapped range label
<header className="flex flex-wrap items-center justify-between gap-3">
  <h1 className="text-2xl font-semibold">Schedule</h1>
  <div className="flex items-center gap-1">
    <SourceChooser />
    <Button variant="ghost" size="sm">
      Sync
    </Button>
    <Button variant="secondary" size="sm" isIconOnly aria-label="New">
      +
    </Button>
  </div>
</header>
```

Keep `<header>` single-row or split chooser left / actions right on narrow phones, format date ranges concisely with `Intl.DateTimeFormat` using the active `locale`, and guard the trailing action container whenever `hasChooser || !readOnly` is true so read-only views keep zero trailing flex gap:

```tsx
// Good: live context H1, uniform controls at 8px gaps, empty-wrapper guard
const rangeLabel = new Intl.DateTimeFormat(locale, {
  weekday: view === "day" ? "short" : undefined,
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: zone,
}).formatRange(rangeStart, rangeEnd);

<header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5">
  <h1 className="min-w-0 truncate text-xl font-semibold sm:text-2xl">
    {rangeLabel}
  </h1>
  {hasChooser || !readOnly ? (
    <div className="flex w-full items-center gap-2 sm:w-auto">
      {hasChooser ? <SourceChooser /> : null}
      {!readOnly ? (
        <ToolbarActions className="ml-auto flex items-center gap-2 sm:ml-0" />
      ) : null}
    </div>
  ) : null}
</header>;
```

Scope small toolbar icon overrides under `.toolbar` with both `width` and `height` set to a self-contained size so icon buttons stay square on narrow phones without affecting medium or large buttons elsewhere (pair with `@media (any-pointer: coarse)` hit-area expansion to `44px` when needed):

```css
@layer components {
  .toolbar .button--icon-only.button--sm,
  .toolbar .toggle-button--icon-only.toggle-button--sm {
    width: var(--control-height, 32px);
    height: var(--control-height, 32px);
    flex-shrink: 0;
    padding: 0;
  }
}
```

## Bad vs good: compact accent count triggers

Avoid repeating filler nouns beside a compact counter, placing low-contrast dark ink on saturated accents, or stripping `box-shadow` unconditionally (which erases HeroUI keyboard focus rings):

```tsx
// Bad: filler noun + low-contrast muddy button fill
<Button
  variant="secondary"
  size="sm"
  className="bg-accent/15 text-accent-foreground"
>
  Pending <span className="count-dark-on-accent">{n}</span>
</Button>;

// Good: standalone count circle with accessible label, tooltip, and intact focus ring
const label = `${n} ${n === 1 ? "pending item" : "pending items"}`;
<Tooltip>
  <Button
    type="button"
    variant="secondary"
    size="sm"
    className="count-trigger count-trigger--accent"
    aria-label={label}
  >
    {n}
  </Button>
  <Tooltip.Content placement="bottom">{label}</Tooltip.Content>
</Tooltip>;
```

Keep the count pill compact with `tabular-nums`, suppress non-focus button shadows selectively, and pair `--accent` only with a high-contrast foreground token suited to your accent luminance:

```css
.count-trigger {
  min-width: 28px;
  height: 28px;
  padding-inline: 7px;
  border-radius: 999px;
  border: 0;
  font: 600 13px/1 inherit;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}
.count-trigger:not(:focus-visible, [data-focus-visible="true"]) {
  box-shadow: none;
}
.count-trigger--accent {
  background: var(--accent);
  color: #ffffff;
}
```

## Bad vs good: embedded input and composer actions

Keep mic, attachment (`+` or paperclip), mode, and send actions **inside** one bordered container (trailing edge on a single-line input, or inset bottom bar on a composer) instead of floating outside or nesting borders. Prefer the UI kit's slot wrapper when it fits (such as HeroUI `<InputGroup>`), or share one `.input-shell` frame:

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
  <Tooltip>
    <Button type="button" isIconOnly size="sm" variant="ghost" aria-label="Dictate">
      <MicIcon aria-hidden="true" />
    </Button>
    <Tooltip.Content placement="bottom">Dictate</Tooltip.Content>
  </Tooltip>
  <Button type="submit" size="sm" variant="primary">Save</Button>
</form>

// Good (composer): inset bottom bar inside the same container
<form className="input-shell flex flex-col gap-2">
  <TextArea
    fullWidth
    rows={1}
    aria-label="New item"
    placeholder="Write or dictate…"
    className="input-field px-3 pt-2.5 pb-1"
  />
  <div className="toolbar flex items-center justify-between gap-2 px-3 pb-2.5">
    <Tooltip>
      <Button type="button" isIconOnly size="sm" variant="ghost" aria-label="Attach file">
        <PaperclipIcon aria-hidden="true" />
      </Button>
      <Tooltip.Content placement="bottom">Attach file</Tooltip.Content>
    </Tooltip>
    <div className="flex items-center gap-2">
      <Tooltip>
        <Button type="button" isIconOnly size="sm" variant="ghost" aria-label="Dictate">
          <MicIcon aria-hidden="true" />
        </Button>
        <Tooltip.Content placement="bottom">Dictate</Tooltip.Content>
      </Tooltip>
      <Button type="submit" size="sm" variant="primary">Save</Button>
    </div>
  </div>
</form>
```

Keep `.input-shell` responsible for the border, radius, surface, and input-scoped focus ring (`:has(.input-field:focus)` so tabbing onto an inner button never draws a double focus ring), and keep `.input-field` borderless across hover and focus states so Tailwind utilities control spacing without fighting HeroUI `@layer components` borders:

```css
.input-shell {
  border: 1px solid var(--border);
  border-radius: var(--radius-field, 12px);
  background: var(--surface);
  transition:
    border-color 150ms ease,
    box-shadow 150ms ease;
}
.input-shell:has(.input-field:focus) {
  border-color: var(--focus);
  outline: 2px solid transparent;
  box-shadow: 0 0 0 3px color-mix(in oklab, var(--focus) 22%, transparent);
}
.input-field,
.input-field:hover,
.input-field:focus,
.input-field:focus-visible,
.input-field[data-hovered="true"],
.input-field[data-focused="true"],
.input-field[data-invalid="true"] {
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  outline: none;
}
textarea.input-field {
  min-height: 0;
  field-sizing: content;
  resize: none;
}
@media (prefers-reduced-motion: reduce) {
  .input-shell {
    transition: none;
  }
}
```

## Bad vs good: row actions

Scan ten rows with the pointer outside the list. Can you tell which items need work and which have drafts? Then move to one row. Only that row should reveal its actions.

| Avoid | Prefer |
| --- | --- |
| Every task starts with a checked square. Only the color changes on completion. | Use an unchecked control for open work and a checked one for done. For read-only tasks, use plain state text or a neutral marker. Give canceled work a distinct state. |
| Every row has **Open draft**, **Edit**, **Share** and **Delete** buttons. | Keep **Draft ready** visible as status. Reveal **Open draft** on row hover or focus and put occasional actions in **More**. |
| A row of unlabeled icons replaces the row of buttons. | Keep a familiar primary icon only when its meaning is clear. Give it an item-specific accessible name. Use a labeled menu for ambiguous actions and for infrequent commands such as Delete. |
| Photos, initials and missing-photo placeholders each set their own size. Owner and date labels compete with titles. | Use one avatar component and one box size across loading, image, initials and fallback states. Share a title style, a quieter metadata style and a common baseline for peer icons and labels. |

**Choose by frequency.** For an occasional action, keep only **More** at rest. Hover or focus one row to reveal **Edit** there. When editing is the main job, leave a small pencil beside **More**. Add Share only if people routinely use it. A compact Edit, Share and Delete group can work when all three icons are unmistakable. Look at ten rows together. If the icons compete with the titles, move Delete and other occasional commands into **More**.

Use matching monochrome strokes, modest spacing and no permanent fills. Provide item-specific accessible names, tooltips on hover and focus, and generous targets around small glyphs. Reserve danger color for a destructive interaction and keep confirmation or Undo.

For example, a single menu can serve every input method. The row title opens the item. Its menu contains the commands that apply to that item.

```tsx
<li className="task-row">
  <TaskCheckbox task={task} />
  <a href={task.href}>{task.title}</a>
  {task.draft && <span>Draft ready</span>}
  <RowMenu task={task} aria-label={`More actions for ${task.title}`} />
</li>
```

For a frequent shortcut, reserve its space and reveal it with the row's `:hover` and `:focus-within`. Keep it reachable by Tab and prevent invisible pointer hits. Keep the menu trigger visible while the menu is open. On touch and hybrid devices, provide the command through a visible trigger without a preliminary hover. Check that titles and dates stay put as the pointer crosses rows.

## Bad vs good: in-place editing

Avoid a second row of buttons under a list item when the value it changes is already visible. A `Reschedule` button under an overdue date repeats the date, doubles the row height and pushes the next item off screen. Make the visible value the edit trigger, and put Dismiss in the row menu:

```tsx
// Bad: a stacked action row repeats the visible due date and doubles the row height
<li className="task-row">
  <Checkbox aria-label={`Complete ${task.title}`} />
  <div>
    <p className="task-title">{task.title}</p>
    <p className="text-danger">Overdue · Fri, Jan 10</p>
    <div className="mt-2 flex gap-2">
      <Button
        size="sm"
        variant="secondary"
        onPress={() => openRescheduleModal(task)}
      >
        Reschedule
      </Button>
      <Button size="sm" variant="ghost" onPress={() => dismiss(task.id)}>
        Dismiss
      </Button>
    </div>
  </div>
</li>;

// Good: the visible date opens the date picker, Dismiss lives in the row menu
const dueFormat = new Intl.DateTimeFormat(locale, {
  weekday: "short",
  month: "short",
  day: "numeric",
}); // once per locale, not per row
const dueLabel = dueFormat.format(task.due);
const overdue = isOverdue(task);

const dismissWithUndo = (task: Task) => {
  dismiss(task.id);
  toast("Dismissed", {
    actionProps: { children: "Undo", onPress: () => restore(task.id) },
  });
};

<li className="task-row">
  <TaskCheckbox task={task} />
  <div className="task-body">
    <div className="task-title-line">
      <p className="task-title">{task.title}</p>
      <RowMenu
        task={task}
        aria-label={`More actions for ${task.title}`}
        onDismiss={() => dismissWithUndo(task)}
      />
    </div>
    <DuePicker value={task.due} onChange={(due) => reschedule(task.id, due)}>
      <button
        type="button"
        className="due-trigger"
        data-overdue={overdue || undefined}
        aria-label={`Due ${dueLabel}, change`}
      >
        {overdue ? <ClockAlertIcon aria-hidden="true" /> : null}
        {dueLabel}
      </button>
    </DuePicker>
  </div>
</li>;
```

Keep the menu trigger at its natural size so the title wraps first, and give the date trigger a quiet hover surface instead of a border. The overdue icon keeps the state readable without relying on red alone. Check the row at `320px`:

```css
.task-title-line {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
}
.task-title {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
}
.due-trigger {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-inline-start: -4px;
  padding: 2px 4px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--muted);
  font-size: 12px;
  white-space: nowrap;
  touch-action: manipulation;
  transition: background-color 150ms ease;
}
.due-trigger:hover {
  background: var(--subtle);
}
.due-trigger[data-overdue] {
  color: var(--danger);
}
```

## Bad vs good: row metadata

Avoid hiding who owns an item behind a click or hover card, since people scan a list for exactly that. Also avoid repeating the same person on every row when the list is already filtered to that person. Show one quiet metadata line under the title and drop the part the page scope already answers:

```tsx
// Bad: assignee hidden behind a popover, owner repeated on every row of their own page
<li className="task-row">
  <p className="task-title">{task.title}</p>
  <p className="text-xs">Owner: {person.name}</p>
  <Popover>
    <Button isIconOnly size="sm" aria-label="Details"><InfoIcon aria-hidden="true" /></Button>
    <Popover.Content>
      <Popover.Dialog>
        <p>Assigned to {task.assignee?.name ?? "nobody"}</p>
        <p>Due {task.due?.toDateString()}</p>
      </Popover.Dialog>
    </Popover.Content>
  </Popover>
</li>

// Good: one scannable line, owner omitted when the list is scoped to that person
const showAssignee = scope.personId !== task.assignee?.id
const assigneeName = !task.assignee ? "Unassigned" : task.assignee.isSelf ? "You" : task.assignee.name

<div className="task-meta">
  {showAssignee ? (
    <span className="task-assignee">
      {task.assignee ? (
        <Avatar size="sm" className="size-4 shrink-0">
          <Avatar.Image src={task.assignee.avatarUrl} alt="" />
          <Avatar.Fallback>{task.assignee.initials}</Avatar.Fallback>
        </Avatar>
      ) : null}
      <span className="task-assignee-name">{assigneeName}</span>
    </span>
  ) : null}
  {showAssignee && task.due ? <span aria-hidden="true">·</span> : null}
  {task.due ? <DueTrigger task={task} /> : null} {/* the date trigger from in-place editing */}
</div>
```

Give the assignee a higher `flex-shrink` than the date so a long name truncates first and the date stays whole:

```css
.task-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 12px;
  line-height: 16px;
  color: var(--muted);
}
.task-assignee {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  flex: 0 3 auto;
}
.task-assignee-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
```

## Bad vs good: universal composer

Avoid making people pick a field type before they write. A record menu with `Add role`, `Add skill`, `Add relation`, `Add email` and `Add note`, each opening its own multi-field modal, front-loads a classification the app can do itself. Offer one borderless input on the record and show what it understood as live preview chips before saving:

```tsx
// Bad: one typed menu item and one modal per field
<Dropdown>
  <Button variant="secondary">Add detail</Button>
  <Dropdown.Popover>
    <Dropdown.Menu onAction={(key) => openFieldModal(String(key))}>
      <Dropdown.Item id="role">Add role</Dropdown.Item>
      <Dropdown.Item id="skill">Add skill</Dropdown.Item>
      <Dropdown.Item id="relation">Add relation</Dropdown.Item>
      <Dropdown.Item id="email">Add email</Dropdown.Item>
      <Dropdown.Item id="note">Add note</Dropdown.Item>
    </Dropdown.Menu>
  </Dropdown.Popover>
</Dropdown>

// Good: one input, live preview chips, one save with Undo
const preview = useInferredFields(draft) // debounced, aborts stale requests

<form className="input-shell flex flex-col px-3 py-2" onSubmit={save}>
  <MentionInput
    aria-label={`Add to ${record.name}`}
    placeholder="Type anything, @ to link"
    value={draft}
    onChange={setDraft}
    className="input-field"
  />
  <ul className="preview-chips" aria-live="polite">
    {preview.fields.map((field) => (
      <li key={field.key} className="preview-chip">
        <span className="preview-chip-kind">{field.label}</span>
        {field.value}
      </li>
    ))}
  </ul>
  <Button type="submit" size="sm" variant="primary" className="self-end" isDisabled={!draft.trim()}>
    Save
  </Button>
</form>
```

Show the free literal matches (emails, URLs, `@` mentions) as chips while typing, and run any model classification after a pause or on Save, never per keystroke. Save the `@` linked record IDs beside the plain text so links survive renames, and offer Undo on the save toast.

```css
.preview-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.preview-chips:not(:empty) {
  margin-block: 6px;
}
.preview-chip {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  max-width: 100%;
  padding: 2px 8px;
  border: 1px solid var(--border);
  border-radius: 999px;
  font-size: 12px;
  overflow-wrap: anywhere;
}
.preview-chip-kind {
  color: var(--muted);
  font-weight: 500;
}
```

## Bad vs good: reversible deletion

Avoid leaving delete out of the UI, which sends people to support or to workarounds, and avoid a loud warning box that lists every child item. Put `Delete` in the record menu only where it is allowed, confirm with one short dialog, and offer Undo after the fact:

```tsx
// Bad: a warning wall that lists every child item
<AlertDialog.Body>
  <div className="warning-box">
    <p className="font-bold uppercase">Warning! This action is permanent!</p>
    <p>The following items will be affected:</p>
    <ul>{children.map((child) => <li key={child.id}>{child.title}</li>)}</ul>
  </div>
</AlertDialog.Body>

// Good: guarded menu item, minimal confirmation, Undo toast that reopens the record
const canDelete = canDeleteRecord(record)

<Dropdown.Menu onAction={(key) => (key === "delete" ? setConfirming(true) : runAction(key))}>
  <Dropdown.Item id="rename">Rename</Dropdown.Item>
  {canDelete ? (
    <Dropdown.Item id="delete" variant="danger">
      Delete
    </Dropdown.Item>
  ) : null}
</Dropdown.Menu>

<AlertDialog isOpen={confirming} onOpenChange={setConfirming}>
  <AlertDialog.Backdrop>
    <AlertDialog.Container>
      <AlertDialog.Dialog className="sm:max-w-[400px]">
        <AlertDialog.Header>
          <AlertDialog.Heading>Delete {record.name}?</AlertDialog.Heading>
        </AlertDialog.Header>
        <AlertDialog.Body className="text-sm text-muted">
          Related items stay. You can undo this right after.
        </AlertDialog.Body>
        <AlertDialog.Footer>
          <Button slot="close" variant="tertiary">Cancel</Button>
          <Button slot="close" variant="danger" onPress={() => deleteWithUndo(record)}>Delete</Button>
        </AlertDialog.Footer>
      </AlertDialog.Dialog>
    </AlertDialog.Container>
  </AlertDialog.Backdrop>
</AlertDialog>

const deleteWithUndo = async (record: RecordItem) => {
  await deleteRecord(record.id)
  navigate(listPath)
  toast("Deleted", {
    timeout: 8000,
    actionProps: { children: "Undo", onPress: () => restoreRecord(record.id).then(() => navigate(recordPath(record.id))) },
  })
}
```

Hide the item rather than disabling it for records that can never be deleted, since no action on the page can make it available.

## Bad vs good: label target controls

Check which part of a compound component renders the clickable label and the hidden input. In HeroUI v3, `<Checkbox.Content>` renders the React Aria label with the hidden `<input>`, and `<Checkbox.Control>` is a plain styled `<span>`. A control placed outside the content element looks like a checkbox but ignores clicks on the square:

```tsx
// Bad: the control is a sibling outside the label, so clicking the square does nothing
<Checkbox isSelected={done} onChange={setDone}>
  <Checkbox.Control className="checkbox__control">
    <Checkbox.Indicator />
  </Checkbox.Control>
  <Checkbox.Content>
    <Label>{task.title}</Label>
  </Checkbox.Content>
</Checkbox>

// Good: the control sits inside the label target, so the square and the text both toggle
<Checkbox isSelected={done} onChange={setDone}>
  <Checkbox.Content className="flex min-h-11 items-center gap-2.5">
    <Checkbox.Control className="checkbox__control">
      <Checkbox.Indicator />
    </Checkbox.Control>
    <Label>{task.title}</Label>
  </Checkbox.Content>
</Checkbox>
```

Keep descriptions and field errors as siblings of `<Checkbox.Content>` so they do not toggle the box. Test a pointer click directly on `.checkbox__control`, not only on the label text, since the text alone passes even when the square is dead:

```ts
await page.locator(".checkbox__control").first().click();
await expect(page.getByRole("checkbox").first()).toBeChecked();
```

## Bad vs good: Narrow rails and translated labels

Acme's Settings menu includes labels such as `Settings`, `Einstellungen`, and `Yapılacaklar`. A fixed 76 px rail can clip or crowd translated labels even when the viewport itself fits.

**Bad**

```jsx
<nav aria-label={t.navigation} className="flex w-[76px] flex-col">
  <a href="/settings" className="flex flex-col items-center px-2 py-2">
    <SettingsIcon aria-hidden="true" />
    <span className="truncate">{t.settings}</span>
  </a>
</nav>
```

**Good**

```jsx
<nav aria-label={t.navigation} className="flex w-max min-w-24 flex-col">
  <a href="/settings" className="flex items-center gap-2 px-3 py-2">
    <SettingsIcon aria-hidden="true" />
    <span>{t.settings}</span>
  </a>
</nav>
```

Let a labeled rail grow with its content. If the design calls for an icon-only rail at a breakpoint, hide the visual labels for as long as the rail stays narrow and retain accessible names. Widen the rail when the labels reappear. Give intentionally truncating columns a width bound such as `max-w-full`, and use `min-w-0` on growing flex-row children that wrap a truncating label. An explicit width bound or hidden horizontal overflow can also let the row shrink. Confirm the result with real locale strings and fonts on desktop and mobile.
