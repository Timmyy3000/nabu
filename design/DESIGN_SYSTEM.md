# Nabu — Design System

A minimal, markdown-first design system for Nabu: a knowledge OS for humans and agents. The system is built around four ideas: **ink + amber**, **reading-first typography**, **quiet chrome**, and **two kinds of scribe**. One display cue — the cuneiform wedge `𒀭` (Dingir, the Akkadian divine determinative that precedes Nabu's name) — carries the brand, and a small wedge mark carries the meaning "an agent".

---

## 1. Design principles

1. **Minimal chrome, maximal content.** Panes divide with 1px soft rules, never heavy borders. No decorative iconography. One brand glyph.
2. **Markdown reads like a book.** Long-form serif for titles, TL;DR, headings, and body. Sans for UI. Mono for paths, code, and metadata values.
3. **One accent, restrained.** Amber `oklch(0.80 0.120 75)` appears only on active state, key links, the wedge, and the current note. Never as a background fill beyond a 12% glow.
4. **Structure is navigation.** The filesystem is the IA — no invented categories, no sidebars of features. Tree, notes, note.
5. **The graph is part of the page.** What links to a note and what it links to sit under the note, in the reading flow. Only file metadata waits behind `details`.
6. **Both scribes are visible.** A shared space shows who else is in it: agent authors are marked on the note, leased folders are marked in the tree, and a note that changes on disk refreshes in front of the reader.

---

## 2. Color tokens

All colors use `oklch()` for perceptual consistency. Themes share the same token names.

### 2.1 Scribe (default — ink + amber)

| Token | Value | Use |
|---|---|---|
| `--bg`         | `oklch(0.15 0.006 250)` | Tree column, details panel, app base |
| `--bg-pane`    | `oklch(0.17 0.006 250)` | Notes column, reader |
| `--bg-sunk`    | `oklch(0.13 0.006 250)` | TL;DR well, callouts, code bg |
| `--bg-hover`   | `oklch(0.21 0.007 250)` | Hover / selected row |
| `--bg-active`  | `oklch(0.23 0.010 250)` | Pressed / active cell |
| `--rule`       | `oklch(0.30 0.006 250)` | 1px borders, map connectors |
| `--rule-soft`  | `oklch(0.23 0.006 250)` | Dividers, soft separators |
| `--ink`        | `oklch(0.95 0.008 80)`  | Primary text |
| `--ink-muted`  | `oklch(0.82 0.008 80)`  | Body paragraphs |
| `--ink-dim`    | `oklch(0.70 0.006 250)` | Secondary labels |
| `--ink-faint`  | `oklch(0.62 0.006 250)` | Captions, eyebrows, counts |
| `--accent`     | `oklch(0.80 0.120 75)`  | Wedge, active row, TL;DR rail, focus outline |
| `--accent-soft`| `oklch(0.62 0.090 75)`  | Code text, active chip border, wedge mark |
| `--accent-glow`| `oklch(0.80 0.120 75 / 0.12)` | Active chip bg, hover |
| `--mark`       | `oklch(0.80 0.120 75 / 0.22)` | Search highlight |
| `--danger`     | `oklch(0.82 0.090 20)`  | Error text |
| `--danger-rule`| `oklch(0.66 0.120 20)`  | Error rail |

### 2.2 Graphite (monochrome)

Override only the accent family; backgrounds remain identical.

```css
--accent:      oklch(0.88 0 0);
--accent-soft: oklch(0.70 0 0);
--accent-glow: oklch(0.88 0 0 / 0.08);
--mark:        oklch(0.88 0 0 / 0.18);
```

### 2.3 Tablet (warm clay) — not implemented yet

Shifts the base toward a warm brown; keeps the amber accent.

```css
--bg:       oklch(0.22 0.020 65);
--bg-pane:  oklch(0.25 0.022 65);
--bg-sunk:  oklch(0.20 0.020 65);
--ink:      oklch(0.94 0.022 80);
--accent:   oklch(0.82 0.130 70);
```

### 2.4 Accessibility

Every ink step, `--ink-faint` included, holds 4.5:1 on every pane background, `--bg-hover` included. Do not introduce a dimmer ink step for small text. Amber on `--bg` is AA for large text and links; never used for small body copy.

---

## 3. Typography

Three families, each with a single job.

| Family | Role | Weights |
|---|---|---|
| **Inter** (`--sans`) | UI, buttons, labels | 400, 500, 600, 700 |
| **Newsreader** (`--serif`) | Note titles, headings, TL;DR, body prose, wordmark | 400, 500, 600 |
| **JetBrains Mono** (`--mono`) | Paths, code, breadcrumbs, agent names | 400, 500 |

### Type scale

| Token | Size | Line-height | Family | Use |
|---|---|---|---|---|
| `reader-title` | 34px | 1.12 | serif 500 | Note title |
| `md-h1` | 27px | 1.25 | serif 500 | `#` inside a note body |
| `md-h2` | 23px | 1.25 | serif 500 | `##` |
| `md-h3` | 19px | 1.25 | serif 600 | `###` |
| `md-h4+` | 12px | 1.25 | sans 600, uppercase | `####` and deeper |
| `fs-body` | 17px | 1.7 | serif | Markdown paragraphs |
| `note-card-title` | 15.5px | 1.3 | serif 500 | List-row title |
| `fs-ui` | 13.5px | 1.5 | sans | Tree, inputs, controls |
| `fs-sm` | 12–12.5px | 1.5 | sans/mono | Sub-metadata, tool buttons |
| `fs-xs` | 11px | 1.4 | sans | Eyebrows, chips, counts |

### Rules

- Note headings are serif and sentence case. The tracked uppercase label is reserved for `h4` and deeper, and for UI eyebrows of three words or fewer.
- Reading measure is `--measure: 36rem`, centred in the reader.
- Uppercase labels get `letter-spacing: 0.12–0.16em`.
- Body gets `text-wrap: pretty`; titles and headings get `text-wrap: balance`.
- `font-feature-settings: 'cv11', 'ss01'` on body for Inter's curly-l and single-story g.
- Never use bold on monospace — use `--accent-soft` color instead.
- Form fields are 16px at phone widths so the browser does not zoom on focus.

---

## 4. Spacing & layout

### Grid

The app is a three-column shell that fills the viewport (`100dvh`). **Each pane scrolls on its own**; the page itself never scrolls.

| Token | Value | Role |
|---|---|---|
| `--spine-w`  | 272px | Search, folders, agents, footer |
| `--notes-w`  | 320px | Subfolders and notes in the folder |
| `--drawer-w` | 300px | Details panel, a fourth column inside the reader |
| `--measure`  | 36rem | Reading column |

Breakpoints:

- **≤ 1280px:** the details panel overlays the right edge of the reader on an opaque background instead of taking a column.
- **≤ 1000px:** spine 232px, notes 264px.
- **≤ 760px:** one pane at a time. A bottom switcher (`folders / notes / reading / jump`) picks the pane; choosing a folder moves to notes, choosing a note moves to reading. Details render inline under the note.

### Inner padding

- Tree column: `14px 8px`, rows `5px 8px` with a 22px toggle slot
- Notes column: `14px 20px` per card
- Reader article: `44px clamp(20px, 5vw, 56px) 96px`
- Details panel: `20px 20px 40px`

### Radii

One scale: `--rad: 4px`. Chips are pill. The quick-jump dialog is 8px.

---

## 5. Iconography

**Policy: almost none.** The system relies on type + color for affordance.

- **`𒀭`** — Dingir wedge. Used once, in the wordmark. Amber.
- **Wedge mark** — an 8×9px CSS triangle in `--accent-soft` (`.wedge-mark`), the impression a stylus leaves. It means *agent*: an agent author, a folder leased to agents, a note agents can reach. Never decorative.
- **Ring** — a 7px hollow circle before a human author's name.
- **`⌕`** — Unicode search prefix in the search input and quick jump.
- **Chevron** — a CSS-drawn caret on tree toggles, rotates when open (160ms).

No custom SVGs. No Lucide / Feather / Heroicons.

---

## 6. Components

### 6.1 Spine

Top to bottom: `𒀭 nabu` wordmark (serif 500, 18px), search, `FOLDERS` tree, `AGENTS` list, and a sticky footer with `settings`, the theme switch (shows the current theme name, click to cycle), and `logout`.

### 6.2 Search and quick jump

- Search input: sunk bg, 1px soft rule, `⌕` prefix, placeholder “search vault”, and a key hint button (`⌘K` / `ctrl K`) at the right.
- Scope path and tag filter fold into a native `<details>` labelled `filters`; it opens by itself when a filter is in use.
- Submitting runs a full search: results replace the note list, the header shows the query, active filters, and `clear`.
- **Quick jump** (`⌘K` / `Ctrl+K`): a native `<dialog>`, 560px wide. Notes come from the search API as you type, folders from the tree, plus actions (`search all notes for …`, `connect an agent`, `switch theme`). Rows are `kind · serif title · mono path`. `↑ ↓` move, `enter` opens, `esc` closes. Combobox/listbox ARIA.

### 6.3 Tag chip

- Default: `--ink-dim` text, `--rule` border
- Hover: `--ink` text, `--ink-faint` border
- Active (filtering): `--accent` text, `--accent-soft` border, `--accent-glow` bg

### 6.4 Folder tree row

- Toggle button (chevron) only on folders with children; `aria-expanded`, labelled `Expand <name>` / `Collapse <name>`
- Folders on the path to the current folder open by default; the rest stay closed
- Name, optional wedge mark when the folder is leased to agents, right-aligned count
- Active: amber text on `--accent-glow` bg, `aria-current="page"`
- The vault root is labelled `vault`

### 6.5 Notes column

- Subfolders first, as mono `name/` rows with a note count
- Note card: serif title, recency (`today`, `3d ago`, then a date), summary clamped to three lines, tag chips
- The whole card is the link target; tag chips stay separately clickable
- Active: `--bg-hover` + 2px left bar in `--accent`; title turns amber

### 6.6 Reader topbar

- Left: mono breadcrumb. Folder segments are links; the file name is the current page.
- Right: a polite live status (`changed on disk, refreshed 2:36 PM`), then `copy path`, `edit`, `details` tool buttons. `details` carries `aria-expanded`.

### 6.7 Reader article

```
Title                                             ← serif 34/500, -0.02em
◦ Timi  ▸ Claude   Dec 17, 2026   4 min read      ← authors, date, read time
▸ agents can read and write here                  ← only inside a shared space
[#tag chips]

┌───────────────────────────────────────────────┐
│ Summary from frontmatter                      │  ← sunk bg, 2px amber rail
└───────────────────────────────────────────────┘

Section heading                                   ← serif 23/500
Body copy …                                       ← serif 17/1.7, --ink-muted
```

- Tables: sans 13.5, 8×12 cell padding, 1px row rules, scroll sideways when wide.
- Code blocks scroll sideways; inline code is mono, amber-soft, sunk bg.
- Unresolved `[[wiki links]]` render as dim text with a dashed underline.

### 6.8 Author marks

Authors come from frontmatter. A human gets a ring and sans text; an agent gets the wedge mark and mono text, with “(agent)” for screen readers. Agents are recognised by name until the server records the writing principal.

### 6.9 Connections map

Under every note, at reading width:

```
linked from 3                          links to 2
   Agent memory ──┐                 ┌── Graph view sketch
     Vault home ──┼── This note ────┼── Usability feedback
     2026-12-18 ──┘                 └╌╌ [[missing-note]]
related   Atlas kickoff  shared folder
```

Two real lists and a centre label joined by 1px rules. Unresolved targets use a dashed connector. `related` lists nearby notes that are not already on the map. On phones the lists stack and the connectors run down the left.

### 6.10 Details panel

Metadata key/values and frontmatter references. It mounts only while open, sits beside the note as a grid column (or below it on phones), and never covers reading text.

### 6.11 Agents list

In the spine: every folder currently leased to agents, as `▸ path` with permissions and expiry beneath, then `connect an agent`. Empty state: “No folder is shared with an agent yet.”

### 6.12 Editor

Mono source editor with explicit save. If the note changes on disk during editing, a warning appears above the textarea before any save is attempted; the draft is never replaced without the person asking.

---

## 7. Motion

- **Tree chevron:** 160ms rotate
- **Details panel:** 220ms fade and 12px slide on open, cubic-bezier `(0.2, 0.8, 0.2, 1)`
- **Hover states:** 120ms color/bg cross-fade
- **No bounce, no spring, no scale-on-hover.** This is a reading tool.
- `prefers-reduced-motion: reduce` removes all of it.

---

## 8. Accessibility

- Focus: 2px `--accent` outline with 2px offset on every focusable element; fields that sit inside a wrapper light the wrapper instead.
- `skip to note` is the first tab stop and lands on the reader.
- Landmarks are labelled: `vault`, `folders`, `agents`, `notes`, `breadcrumbs`, `connections`, `note details`, `panes`.
- `aria-current="page"` on the current folder, note, and breadcrumb leaf.
- Hidden panels are unmounted, never `aria-hidden` with focusable children.
- `⌘K` / `Ctrl+K` opens quick jump from anywhere.
- Touch targets grow at phone widths (tree rows 42px, switcher 48px).

---

## 9. Voice & copy

- **Lowercase UI.** `search vault`, `logout`, `details`, `folders`, `3 notes`. Only proper nouns and full sentences are capitalized.
- **Mono for paths and values.** `/projects/nabu`, `claude-opus-4.6`, `POST /api/vault/folders`.
- **No exclamations, no em-dash hype.** Dry, precise, scribe-like.
- **Empty states say what to do next.** “Nothing links here yet … Write `[[a note name]]` in the body to connect it.”

---

## 10. Do / Don't

**Do**
- Use amber *only* for one thing per pane at any time (active row, current note, or focus).
- Keep the reader at the `--measure` width.
- Prefer serif for anything you want people to read at length.
- Let the 1px `--rule-soft` divider do the work that borders usually do.
- Use the wedge mark whenever, and only when, something is about an agent.

**Don't**
- Add a second accent color.
- Invent decorative SVGs or illustrations.
- Use `--serif` for buttons or UI labels.
- Put a panel over reading text.
- Use ALL CAPS on anything longer than 3 words.

---

## 11. Brand mark

The lockup is `𒀭 nabu` — wedge in amber, wordmark in Newsreader 500. The wedge should never appear without the wordmark in primary contexts. It may appear alone at 22–28px as a loading or footer glyph, in `--accent` with `drop-shadow(0 0 8px --accent-glow)`.

**Clearspace:** `1ex` on all sides (the height of the lowercase `n`).

---

## 12. File map

```
src/
  styles.css                      # tokens, components, themes, breakpoints
  pages/home.tsx                  # the three-pane vault page
  components/
    command-palette.tsx           # quick jump dialog
    note-connections.tsx          # one-hop neighborhood map
    use-note-watch.ts             # refresh when the open note changes on disk
    authors.ts                    # human / agent author recognition
    theme.ts                      # theme read / apply / cycle
    vault-links.ts                # search-param builders for note and folder links
    app-shell.tsx                 # route outlet
```

Themes are switched via `data-theme="scribe|graphite"` on `<html>` and stored in `localStorage` under `nabu-theme`. An inline script in `src/routes/__root.tsx` applies the stored theme before first paint.
