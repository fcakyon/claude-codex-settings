# Control examples

These React examples use native controls and HeroUI v3. Adapt them to the installed design system. The host provides verified logo assets and callbacks. Do not install HeroUI just to copy these examples.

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
    <Button variant="secondary" onPress={openHiddenEvents}>Manage</Button>
  </div>
</section>
```

## Scrollable manager

Inside the host's dialog, give the results the scrolling space. The query and final action stay reachable as the list grows.

```css
.manager { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; max-block-size: 80dvh }
.manager-results { overflow-y: auto }
```

```jsx
<section className="manager" aria-label="Manage items">
  <label>Find an item <input type="search" value={query}
    onChange={event => setQuery(event.target.value)} /></label>
  <ul className="manager-results">{matchingItems.map(renderRow)}</ul>
  <button type="button" onClick={close}>Done</button>
</section>
```

## Account identity and action

Give the account identifier room and keep its action reachable.

```tsx
import { Button } from "@heroui/react"

<div className="flex min-h-12 items-center gap-3 border-b border-separator py-2">
  <img src={account.logoUrl} alt="" className="size-5 shrink-0 object-contain" />
  <p className="min-w-0 flex-1 truncate text-sm font-medium" title={account.email}>
    {account.email}
  </p>
  <Button variant="ghost" size="sm" onPress={openDisconnectConfirmation}>
    Disconnect
  </Button>
</div>
```

The logo URL comes from the app's verified integration asset map. Reuse the existing confirmation flow. If identifying similar addresses requires the full value on mobile, allow a deliberate line break or provide an accessible detail view instead of hiding the distinguishing portion.

## Bulk selection

Two files can share a name. Show the folder beside it and give each row an independent disclosure. The group uses native checkboxes.

```tsx
import { useState } from "react"

type FileRow = { id: string, name: string, folder: string, details: string }

export function FileSelection({ files }: { files: FileRow[] }) {
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const selected = new Set(selectedIds)
  const count = files.filter(file => selected.has(file.id)).length
  const allSelected = files.length > 0 && count === files.length

  return (
    <fieldset>
      <legend>Files</legend>
      <label>
        <input type="checkbox" checked={allSelected} disabled={!files.length}
          ref={box => { if (box) box.indeterminate = count > 0 && !allSelected }}
          onChange={() => setSelectedIds(allSelected ? [] : files.map(file => file.id))}
        />
        Select all
      </label>
      {files.map(file => (
        <div key={file.id}>
          <label>
            <input type="checkbox" checked={selected.has(file.id)}
              onChange={event => setSelectedIds(event.target.checked
                ? [...selectedIds, file.id] : selectedIds.filter(id => id !== file.id))}
            />
            {file.name} · {file.folder}
          </label>
          <details>
            <summary>Details for {file.name} in {file.folder}</summary>
            {file.details}
          </details>
        </div>
      ))}
    </fieldset>
  )
}
```

## Save and retry

When loading failed, retry the current request. When saving failed, keep the editor mounted with its draft. This form accepts the host's save function and stays on the current record.

```tsx
import { useState } from "react"

export function NoteEditor({ initial, save }: {
  initial: string, save: (text: string) => Promise<void>
}) {
  const [draft, setDraft] = useState(initial)
  const [state, setState] = useState("idle")

  return <form onSubmit={async event => {
    event.preventDefault()
    setState("saving")
    try {
      await save(draft)
      setState("saved")
    } catch {
      setState("failed")
    }
  }}>
    <label>Note <textarea value={draft} readOnly={state === "saving"}
      onChange={event => {
        setDraft(event.target.value)
        setState("idle")
      }} /></label>
    <button disabled={state === "saving"}>
      {state === "saving" ? "Saving…" : state === "failed" ? "Retry save" : "Save"}
    </button>
    <output>{state === "failed" ? "Couldn’t save your note." : state === "saved" ? "Saved" : ""}</output>
  </form>
}
```

Mount the editor with the record's ID as its React key when switching between records. For services that can commit before a response is lost, use the service's retry-safe write.

## Resume after sign-in

Return someone to the item and action they chose. This client-side example uses the host's sign-in route. Its handler validates the return path and stores it with the login transaction before leaving the site.

```js
const { pathname, search, hash } = window.location
const query = new URLSearchParams({ returnTo: pathname + search + hash })
window.location.assign("/sign-in?" + query)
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
  <a href="/manual/pages/1"><img src="/thumbs/cover.webp" alt="Cover page"></a>
  <a href="/manual/pages/2"><img src="/thumbs/assembly.webp" alt="Assembly diagram"></a>
</nav>
```

```css
.samples { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(5rem, 100%), 1fr)); gap: .5rem; max-width: 12rem }
.samples img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover }
```

Use a crop only when the distinguishing detail remains visible.
