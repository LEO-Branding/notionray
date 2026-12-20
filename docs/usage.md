# Usage guide

English | [Tiếng Việt](usage.vi.md)

## Export and import

The **Data** section at the bottom of the sidebar has these actions:

- **Export JSON**: downloads the whole workspace (every page) as one `.json` file. Use it as a backup or to move to another machine.
- **Import JSON**: pick a `.json` file exported earlier. Import only **adds** pages: every imported page gets a new id, so existing pages are never overwritten (the file is rejected if it contains duplicate page ids).
- **Import Markdown** and **Import HTML**: pick a `.md`/`.markdown` or an HTML file to create **one new page**. The other pages are not touched, and the page title comes from the file name.

The **More** menu in the top bar of each page has **Export Markdown** and **Export PDF** for the page that is open.

## Chart and diagram syntax

Two special blocks are inserted from the slash menu (`/mermaid`, `/chart`) or by pasting Markdown that contains the matching code fence. Copying a block out keeps the fence.

### `mermaid` diagrams

The content is [Mermaid](https://mermaid.js.org/) syntax (flowchart, sequence diagram, ...), rendered to SVG. Invalid syntax shows a friendly message in place instead of crashing the page.

````markdown
```mermaid
flowchart LR
  A[Start] --> B{Condition?}
  B -->|Yes| C[Done]
  B -->|No| A
```
````

### `chart` bar, line and pie charts

The content is JSON, rendered with Chart.js. Invalid JSON shows a friendly error in place instead of crashing.

```chart
{"type": "bar", "labels": ["A", "B"], "datasets": [{"label": "x", "data": [1, 2]}]}
```

- `type`: `"bar"`, `"line"` or `"pie"`.
- `labels`: array of axis labels (strings), at the **top level**.
- `datasets`: array of datasets; each one **must** have `label` (string) and `data` (array of numbers).

## Bundle size analysis

To look inside the entry bundle (to find out why it grew, or before deciding to lazy-load something), set `ANALYZE=1` and build as usual. The result is `dist/stats.html`, a gzip-size treemap you open in a browser.

Setting an environment variable differs between Windows shells:

```powershell
# PowerShell
$env:ANALYZE=1; npm run build
```

```bash
# Git Bash
ANALYZE=1 npm run build
```

## Build and test

`npm run build` runs `tsc -b` (strict TypeScript type-check) before `vite build`. `npm test` runs all tests. Lint separately with `npm run lint`.
