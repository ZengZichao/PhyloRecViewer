# PhyloRecViewer — Detailed User Manual

[中文](./USER_MANUAL.zh-CN.md) | **English**

> **Applicable version**: v0.4.0
> **Purpose**: An offline, interactive desktop viewer for recPhyloXML / NHX gene–species reconciliations
> **Platforms**: macOS / Windows / Linux desktop (Tauri 2), plus a browser build (Web Build)
> **Application identifier**: `org.recphyloxml.viz`
> **Intended readers**: evolutionary biologists working on gene-family evolution, horizontal gene transfer (HGT), and host–symbiont cophylogeny

---

## Table of Contents

1. [Overview](#1-overview)
   - 1.1 Core capabilities
   - 1.2 Quick start
   - 1.3 Glossary
2. [Installation & Launch](#2-installation--launch)
3. [Interface at a Glance](#3-interface-at-a-glance)
4. [Working with Files](#4-working-with-files)
   - 4.1 Opening files
   - 4.2 Multi-file open: merge or separate tabs
   - 4.3 Drag & drop
   - 4.4 OS file association (double-click / "Open with")
   - 4.5 Loading bundled samples
   - 4.6 Nested level (3-level view)
   - 4.7 Compare view
   - 4.8 Document tabs
5. [Canvas Navigation & Interaction](#5-canvas-navigation--interaction)
   - 5.1 Canvas floating toolbar
   - 5.2 Zoom & pan
   - 5.3 Fit to window
   - 5.4 Minimap
   - 5.5 Gene-node interaction
   - 5.6 Species-branch interaction (mirroring)
   - 5.7 Collapse / expand
   - 5.8 Annotations
   - 5.9 Renaming labels on the canvas
6. [Left Controls Panel](#6-left-controls-panel)
   - 6.1 Layout actions
   - 6.2 Layout parameters
   - 6.3 Style
   - 6.4 Labels & batch rename
7. [Right Analysis Panel](#7-right-analysis-panel)
   - 7.1 Search
   - 7.2 Statistics
   - 7.3 Transfer network
   - 7.4 Data checks
   - 7.5 Annotations
   - 7.6 Differences (compare mode)
8. [Legend](#8-legend)
9. [Exporting](#9-exporting)
10. [Session Save & Load](#10-session-save--load)
11. [Undo / Redo](#11-undo--redo)
12. [Menu Bar Reference](#12-menu-bar-reference)
13. [Preferences & Themes](#13-preferences--themes)
14. [Help & Onboarding](#14-help--onboarding)
15. [Supported File Formats](#15-supported-file-formats)
16. [Keyboard Shortcut Reference](#16-keyboard-shortcut-reference)
17. [Troubleshooting](#17-troubleshooting)
18. [Known limitations](#18-known-limitations)
19. [Appendix](#19-appendix)

---

## 1. Overview

PhyloRecViewer is an **interactive gene–species reconciliation viewer** for evolutionary biologists. It natively supports the **recPhyloXML** format and reads reconciled gene trees with `[&&NHX]` annotations directly — no pre-conversion scripts required. The app runs fully offline and lets you explore large-scale reconciliation events (speciation, duplication, loss, horizontal gene transfer) interactively, with search & filtering, statistics, a transfer network, data checks, and publication-grade export.

### 1.1 Core capabilities

- Fully offline desktop application — your data never leaves the machine
- Auto-detection of recPhyloXML and NHX / Newick formats
- 3-level nested reconciliation view (Gene → Symbiont → Host)
- Comparison view for two reconciliations — panes are split stacked by default with a side-by-side toggle; disagreeing nodes are highlighted automatically (event type, species mapping and transfer donor/recipient are compared)
- Rich, real-time layout & style parameters (4 orientations, compact layout, branch lengths, …)
- Node search (regex supported), event-type filtering, gene-family filtering, confidence-range filtering
- Statistics (with CSV export), transfer-network diagram, sixteen structural data checks (every check is listed in [Section 7.4](#74-data-checks))
- Batch label renaming and per-node annotations (with a dedicated annotations mode)
- Undo / redo (100 steps), session save/load, multiple document tabs
- One-click export to PNG (2× screen size / 300 / 600 / 1200 / 2400 / 4800 DPI or custom) / SVG / PDF / interactive HTML, plus re-readable recPhyloXML and NHX data exports; the headless CLI exposes the same data exports plus statistics and checks reports (see [Section 9.2](#92-data) and the [CLI reference](./CLI.md))
- Bilingual UI (中文 / English) with light / dark / system themes
- Three bundled samples: Showcase reconciliation, nested gene/symbiont/host view, comparison demo (see [Section 4.5](#45-loading-bundled-samples))

### 1.2 Quick start

1. **Launch**: the app opens on an empty-state hub — **Open file**, **Load sample** (one of the three bundled samples), drag files into the window, or click **Shortcuts & help** to get oriented first.
2. **Open your data**: **File → Open file** (or `⌘O` / `Ctrl+O`) and pick a supported file — `.recphyloxml` / `.recphylo` / `.xml` holding **recPhyloXML content**, or `.nhx` / `.nwk` / `.newick` gene trees (see [Section 4.1](#41-opening-files)) — or simply drag files into the window.
3. **Navigate**: scroll to zoom, drag empty space to pan, press `F` to fit to window.
4. **Interact**: click a gene node to highlight its lineage and open the Node details card; `Shift`-click to annotate; `Alt`/`⌥`- or `⌘`-click an internal gene node to collapse / expand it; click a species branch to mirror it.
5. **Analyse**: click the **◧** button (top-left of the canvas) to open the right analysis panel — search & filter, statistics, transfer network, data checks (see [Section 7](#7-right-analysis-panel)).
6. **Export**: the **Export** menu offers publication-grade PNG / SVG / PDF / HTML, plus the **recPhyloXML (full export, re-readable)** and **NHX (extended dialect)…** data exports (NHX is Newick carrying `[&&NHX]` event annotations; there is no separate Newick item in the menu). The headless CLI (`npm run cli`) exposes the same data exports and writes statistics / checks reports (see [Section 9.2](#92-data) and the [CLI reference](./CLI.md)).

> The shortcuts card under **Help** (press `?`) is always available.

### 1.3 Glossary

| Term | Meaning |
|------|---------|
| **Reconciliation** | The mapping between a gene tree and a species tree, inferring speciation / duplication / loss / transfer events |
| **recPhyloXML** | The app's native file format; root element `<recPhylo>` |
| **NHX** | An annotated gene-tree format (`[&&NHX]`) that can carry reconciliation events |
| **Mirror / mirroring** | Turning a species subtree left–right to reduce transfer crossings |
| **Lineage** | The complete ancestor → descendant path of a gene node |
| **Species tube** | The thick band drawn for each species-tree branch |
| **Transfer arc** | The dashed arrow connecting a donor to a recipient (horizontal gene transfer) |
| **Event** | The evolutionary event type of a gene node — seven types in total (see [Section 8](#8-legend)) |

---

## 2. Installation & Launch

### 2.1 Desktop build (recommended)

1. Download the installer for your OS from the releases page (GitHub Releases).
2. Install and launch **PhyloRecViewer**.
3. The app opens on an empty-state hub: open a file, load a bundled sample, drag files in, or view the shortcuts & help card.

| Platform | Package |
|---|---|
| macOS (Apple Silicon / Intel) | `.dmg` |
| Windows | `.exe` installer (or `.msi`) |
| Linux | `.deb` (or `.AppImage`) |

The default window size is 1320×860 (minimum 900×600).

### 2.2 Browser build

The built files live in `dist/`. Serve that folder over HTTP with `npm run preview` and open the printed `http://localhost:4173/` address: the built files are JavaScript modules, which browsers refuse to run from a `file://` page, so double-clicking `dist/index.html` shows a blank window. The browser version opens files with the browser's own file picker and saves exports to the downloads folder; native file dialogs and OS file associations are **not** supported. Everything else (canvas, analysis, export-to-download) matches the desktop build. The first online visit also keeps a copy of the page and its files in the browser's offline cache, so the app can be opened again without a network connection; a later visit while online refreshes that copy.

### 2.3 Running from source (developers)

```bash
cd PhyloRecViewer
npm ci
npm run dev        # browser dev server (Vite, http://localhost:5173)
npm run tauri dev  # desktop (Tauri) dev mode
npm run build      # production build -> dist/
npm test           # Vitest unit tests
npm run typecheck  # tsc -b type check
npm run lint       # ESLint
npm run cli -- --help   # command line: stats / checks / SVG / HTML / recPhyloXML / NHX export
```

Prerequisites: Node.js 20+, npm 9+; desktop packaging additionally needs Rust 1.77+.

---

## 3. Interface at a Glance

Top to bottom, left to right:

```
┌─────────────────────── Menu bar (MenuBar): File | Export | View | Help ───────────────────────┐
│              (right side: warnings badge · filename info · draggable empty area)              │
├────────────────────────── Tab bar (TabBar): document tabs + new tab ──────────────────────────┤
├─ Left panel ───────┐ ┌─ Main canvas (Canvas) ───────────────────────────┐ ┌─ Right panel ─────┐
│ Controls           │ │ Top-left: floating toolbar (zoom / fit / undo /  │ │ Analysis          │
│  Layout actions    │ │          annotate / analysis toggle)             │ │  Search           │
│  Layout parameters │ │ Center: species tubes + gene skeleton + transfer │ │  Statistics       │
│  Style             │ │         arcs + labels + annotations              │ │  Transfer network │
│  Labels            │ │ Bottom-left: legend · top-right: minimap         │ │  Data checks      │
│                    │ │                                                  │ │  Annotations      │
│                    │ │                                                  │ │  (Diff)           │
└────────────────────┘ └──────────────────────────────────────────────────┘ └───────────────────┘
```

- **Menu bar**: four dropdown menus — File, Export, View, Help — plus a **Preferences** button to the right of View (see [Section 12](#12-menu-bar-reference)). When parsing produces warnings, a warnings badge appears; click it to open the Data checks panel with the full list.
- **Tab bar**: multiple document tabs — new, switch, close (see 4.8).
- **Left panel (Controls)**: four collapsible sections — Layout actions, Layout parameters, Style, Labels — separated by hairlines rather than boxed cards (see [Section 6](#6-left-controls-panel)).
- **Main canvas**: the visualization area. Floating toolbar top-left (zoom, fit, undo/redo, annotation mode, analysis toggle); legend bottom-left; minimap top-right (see [Section 5](#5-canvas-navigation--interaction)).
- **Right panel (Analysis)**: five fixed tabs (Search, Statistics, Transfer network, Data checks, Annotations); a sixth **Differences** tab appears in compare mode (see [Section 7](#7-right-analysis-panel)).

> Both side panels are resizable by dragging their dividers; the chevron buttons at the top of each panel collapse and re-expand them. Nothing is shown until a document is loaded: the empty screen is a single centred start panel with Open file, Shortcuts & help and the sample files, and both side panels appear with the first document. The narrow-window policy runs at launch and again whenever the window shrinks: below 1180 px the analysis panel collapses, below 920 px the left panel follows (both can be reopened manually, and they stay open until the window crosses the threshold again).

---

## 4. Working with Files

### 4.1 Opening files

**File → Open file** (`⌘O` / `Ctrl+O`):

- **Desktop build**: native system file picker; multiple selection allowed.
- **Browser build**: browser file picker.

Accepted extensions: `.recphyloxml` `.recphylo` `.xml` — these are containers for **recPhyloXML content** (a plain PhyloXML tree is not a reconciliation and is refused) — plus `.nhx` `.nwk` `.newick` for NHX / Newick gene trees. The format is auto-detected — see [Section 15](#15-supported-file-formats).

A single file opens in the current tab if that tab is blank or only shows a bundled sample **you have not edited**; if the tab holds a modified document (or an edited sample), a new tab is created to preserve your work.

### 4.2 Multi-file open: merge or separate tabs

When **several files** are selected / dropped at once, a dialog asks **"How do you want to open the N files?"**:

- **Merge into one document**: all gene families are merged into one reconciliation against the first file's species tree; families are named after their source files and colored distinctly. Species referenced by later files but missing from the first tree are reported as warnings.
- **One tab per file**: each file opens independently in its own tab.

After merging, a brief message confirms "Merged N files into one document".

### 4.3 Drag & drop

Drag one or more files **anywhere onto the window**; a **"Drop to open"** overlay appears — release to open. Dropping multiple files asks merge-vs-tabs (see 4.2); a dropped single file reuses the current tab only when that tab is blank or shows an **unmodified** bundled sample — dropping onto a tab with a modified document opens a **new tab**, so your work is never overwritten.

### 4.4 OS file association (double-click / "Open with")

The desktop build registers file associations for `.recphyloxml` / `.recphylo` (recPhyloXML), plus `.nhx` / `.nwk` / `.newick` (NHX / Newick). The associations only decide which app opens the file — the content must still be recPhyloXML or NHX/Newick (a plain PhyloXML tree is refused, see [Section 15](#15-supported-file-formats)). In your file manager:

- **Double-click** such a file, or **right-click → Open with → PhyloRecViewer**, to launch/wake the app with that file.
- Files opened while the app is running load as new tabs (macOS delivers them via the `open-file` event).

### 4.5 Loading bundled samples

**File → Samples** offers the three bundled samples (each menu label describes the events the sample shows and follows the UI language):

| Sample | Description |
|--------|-------------|
| **Showcase** | General sample: speciation / duplication / loss / transfer |
| **Comparison** | Two inferences of the same gene family (auto-enters compare view) |
| **Nested** | Gene / symbiont / host, three levels (auto-enters nested view) |

The empty-state hub shows the same set of buttons. Loading a sample marks the tab as a sample; opening a real file clears the marker. The parse-error panel also offers a **Load sample** shortcut.

### 4.6 Nested level (3-level view)

**File → + Nested level** loads a second reconciliation as the **Host** layer, entering the 3-level view:

- Left canvas: **Gene → Symbiont**
- Right canvas: **Symbiont → Host**

Once loaded the menu item becomes **"Nested: <filename>"** with a close icon (a name longer than 20 characters is elided to the first 18 plus `…`); click it to remove the nested level. The nested canvas keeps its species-mirror state independently of the main canvas, so identically named species never interfere.

> Note: loading a new primary file clears any nested level and comparison. If the nested file fails to parse, a yellow banner appears above the canvas ("Nested file error: …").

### 4.7 Compare view

**File → + Compare** loads an alternative reconciliation of the same gene family (e.g. from another tool or parameter set), entering compare view:

- Two canvases, titled by file name (A / B). Panes start in the **Split stacked** arrangement; the two-segment arrangement control in the app bar (left of the menus) switches to **Side by side**, and the choice is remembered.
- Gene nodes that **disagree** between the two are highlighted automatically. Comparison covers **three dimensions** — terminal event type, species mapping, and transfer donor/recipient — so a result that only moves a gene to another species no longer scores 100% agreement. The status bar gains a "Nodes differing between documents" chip.
- The **status bar** under the panes shows the breakdown: the agreement percentage (nodes agreeing on **all** dimensions, divided by the union of comparable nodes), the species-mapping agreement among matched nodes, and the counts of matched / only-in-A / only-in-B nodes — e.g. `71% matched-node event agreement · 80% species-mapping agreement · 7 nodes compared · 0 only in the primary document · 0 only in the comparison document`.
- The **Link views** checkbox keeps the two panes' zoom/pan in sync; when unchecked each pane can be navigated independently.
- The compare pane keeps its **own** mirror, collapse and gene-family color state, independent of the primary document — and the session file stores it too (see [Section 10](#10-session-save--load)).
- The eye button in the status bar hides or restores the diff highlighting; the right panel gains a **Differences** tab (see 7.6).

Once loaded the menu item becomes **"Compare: <filename>"** with a close icon (a name longer than 20 characters is elided to the first 18 plus `…`); click it to remove the comparison.

> Note: nesting and comparison are **mutually exclusive** — loading one clears the other.

### 4.8 Document tabs

- **＋** at the right end of the tab bar: new blank tab.
- Click a tab to switch; each tab independently stores its own file, mirroring, collapses, family colors, annotations, renames, search criteria, and undo history.
- Hovering a tab reveals its close button. If the document holds unsaved edits (annotations, mirroring, colors, renames, …), a confirmation appears before it is closed — from **any** close route: the tab's × button, its context menu, `Delete`, `⌘W` / `Ctrl+W` and **File → Close tab**. Closing the last tab resets it to blank rather than quitting, and that reset also asks first when the tab has unsaved edits.
- Renaming a tab (context menu → Rename) changes only the name shown in the tab bar, the pane header and the default export name. Everything tied to the nodes themselves — annotations, collapsed subtrees, per-node renames — stays attached after the session is saved and reopened.
- Closing the active tab activates an adjacent tab.
- Keyboard support on the tab bar: `←` / `→` to move, `Home` / `End` for first/last, `Enter` / `Space` to activate.

---

## 5. Canvas Navigation & Interaction

### 5.1 Canvas floating toolbar

A floating button cluster sits at the **top-left** of the canvas, and every pane carries it: the main, nested and compare panes each get the full set, undo / redo and the analysis-panel toggle included:

| Button | Action |
|--------|--------|
| `−` | Zoom out (1/1.2) |
| `100%` | Current zoom level (live) |
| `＋` | Zoom in (1.2×) |
| `⤢` | Fit to window (same as `F`) |
| `↶` / `↷` | Undo / redo (same as `⌘Z` / `⌘⇧Z`) |
| Pencil icon | **Annotation mode** toggle (see 5.8) |
| `◧` | Open / close the right analysis panel |

### 5.2 Zoom & pan

| Action | Effect |
|--------|--------|
| **Scroll wheel** | Zoom centred on the cursor |
| **Drag empty space** | Pan the canvas |
| **`⌘ +` / `⌘ =` (mac) or `Ctrl +` / `Ctrl =`** | Zoom in 1.2× |
| **`⌘ -` / `Ctrl -`** | Zoom out 1/1.2 |
| **`F`** or the `⤢` button | Fit to window |
| **Zoom readout** | Live percentage in the floating toolbar |

Zoom range is **3% – 1000%**. How much detail is drawn depends on the zoom level: below **0.42×** the event glyphs (duplication squares, loss crosses, transfer and speciation markers) are dropped, while species labels, gene labels and the gene-edge halos are still drawn; below **0.16×** all labels and the halos go too. Collapsed wedges and tip nodes are drawn at every zoom level, so the tree structure always reads. For very large inputs a brief "Rendering…" indicator appears at the top-right of the window.

### 5.3 Fit to window

Press **F** or click `⤢` to zoom and centre the whole diagram. The view also refits when a new file loads, when you switch tabs, when the orientation changes, and when the drawing grows significantly (e.g. larger level height), so the drawing never spills outside the visible area unnoticed.

### 5.4 Minimap

Toggle **Layout parameters → Minimap** in the left panel to show the overview thumbnail (**top-right** of the canvas, 168×120):

- Miniature species skeleton with the area currently shown (highlighted rectangle).
- **Drag** inside the minimap to pan the main canvas; wheel events are captured by the minimap and do not zoom the main canvas.
- **Keyboard**: the minimap is focusable — arrow keys move the visible area step by step, and `Enter` / `Space` re-centres the view on the whole drawing.

### 5.5 Gene-node interaction

| Action | Effect |
|--------|--------|
| **Hover** | Tooltip: gene name / event type @ species |
| **Click** | Highlight the node's **lineage** (ancestor → descendant path) **and open the Node details card** (see below); other nodes dim. Click empty space to clear |
| **`Shift` + click** | Open the **annotation editor** (see 5.8) |
| **`Alt` / `⌥` or `⌘` + click internal node** | Collapse / expand that subtree (see 5.7) |
| **Click empty space** | Clear the lineage highlight, returning to the search/filter dim state |

Highlight priority: manual click lineage > search/filter dimming.

**Node details**: a plain click (on a gene node or on a transfer arc) opens a dockable card with the scientific detail of that node — species, gene family, transfer donor/recipient, time slice, event confidence or clade support, branch length, parent/children counts and the user annotation — plus **Locate**, **Annotate** and **Copy details** actions. Node tooltips and transfer-arc tooltips (donor → recipient, time slice, confidence) stay available for a quick read without clicking.

### 5.6 Species-branch interaction (mirroring)

- **Click a species branch** (a species with children): **mirror that subtree** (toggle mirroring); click again to restore.
- Purpose: **reduce transfer crossings** by mirroring a crossing-prone subtree to the other side. The **Reduce crossings** button in the left panel does this automatically.
- The mirroring state is part of the undo/redo history.
- In 3-level view the two canvases store mirroring state **independently**, so identically named species never interfere.

### 5.7 Collapse / expand

- **`Alt` / `⌥` + click an internal gene node**: collapse / expand that subtree. `⌘` (Cmd on macOS, Super/Win elsewhere) + click does the same.
- A collapsed subtree is drawn as a **wedge** pointing toward the extant genes, labelled with their count, e.g. `Collapsed clade · 12 extant genes`.
- `Alt` / `⌥` or `⌘` + click again to expand; collapse state is undoable; hovering a wedge shows the "Alt/⌥- or ⌘-click to expand" hint.

### 5.8 Annotations

Two ways to add / edit annotations:

- **`Shift` + click** a gene node to open the annotation editor directly; or
- click the floating-toolbar **pencil button to enter annotation mode** (it highlights), then **click** any gene node to annotate. Click the pencil button again to leave the mode.

In the editor: type text, pick a color, then **Save** (or `⌘Enter`); the node is drawn with a **colored ring + text**. You can also **Remove** or **Cancel** (`Esc`). The note may span **several lines** (press `Enter` inside the field); each line is drawn on its own, and the drawing grows sideways to keep the longest line inside the image. Saved annotations are managed centrally in the right panel's **Annotations** tab (see 7.5) and stored in the session file (see [Section 10](#10-session-save--load)).

### 5.9 Renaming labels on the canvas

**Click** any name label on the canvas (species labels, or gene labels that have a name; the cursor turns into a pointer) to get an inline input: `Enter` commits, `Esc` cancels, blur commits. Renames are undoable, can be applied in batch, and can be reset from the **Labels** section of the left panel (see 6.4).

---

## 6. Left Controls Panel

The left panel is titled **Controls** and contains four collapsible sections (open/close state is remembered; a pin control keeps a section open); a **Tips** list at the bottom summarises the canvas gestures.

### 6.1 Layout actions

| Button | Description |
|--------|-------------|
| **Reduce crossings** | Shortens transfer arcs automatically by mirroring subtrees (it optimises both the main and the nested canvas). The app uses the summed donor→recipient distance in leaf order as an approximation of how many arcs cross, not an exact crossing count, and tries at most 8 rounds over at most 256 candidate subtrees, so a very large, transfer-rich species tree is only partly optimised |
| **Reset mirroring** | Clear all mirrors |
| **Reset all** | Restore every layout & style option to its default |

### 6.2 Layout parameters

| Parameter | Range | Description |
|-----------|-------|-------------|
| **Show legend** | on/off | Show the legend on the canvas and include it in exported images |
| **Minimap** | on/off | Show / hide the top-right minimap |
| **Orientation** | Root top / bottom / left / right | Four-way radio buttons |
| **Species level spacing** | 40–220 | Distance between adjacent species levels |
| **Gene lane spacing** | 8–42 | Horizontal gap between gene lanes inside a species band |
| **Species slot spacing** | 8–70 | Gap between adjacent species leaf slots |
| **Species branch thickness** | 12–80 | Thickness of the species tubes |
| **Gene branch thickness** | 1–5 (step 0.2) | Thickness of the gene skeleton lines |
| **Align species tips** | on/off | Snap extant species tips to a common baseline (ultrametric look). Warning: with **Branch lengths** on, this flattens the tips' length-derived positions — switch it off to read true time proportions |
| **Branch lengths** | on/off | Lay out the **species tree** by branch length (vs. uniform depth); gene trees are unaffected. Missing lengths contribute 0 and negative lengths are clamped to 0 for drawing (both are reported by the data checks) |
| **Compact layout** | on/off | Pack sibling subtrees closer (contour packing) instead of fixed-width leaf slots |
| **Center gene-duplication nodes** | on/off | Place duplication nodes at the **midpoint** of their species branch (otherwise nearer the ancestor) |

### 6.3 Style

| Parameter | Range | Description |
|-----------|-------|-------------|
| **Curved branches** | on/off | Rounded curves vs. elbow bends for species branches |
| **Event symbol size** | 4–16 | Event glyph size |
| **Transfer arc curvature** | 0–0.5 (step 0.02) | Bow (curvature) of transfer arcs |
| **Halo behind gene edges** | on/off | Light outline behind gene lines for contrast against species tubes |
| **Event markers** | on/off | Show event markers (duplication square, loss cross, …) |
| **Confidence and support values** | on/off | Show event confidence **and** clade / node support values beside nodes (the terminal event's confidence first, otherwise the clade support; species clade names carry bootstrap / posterior values too). Values also appear in node tooltips and the Node details card |
| **Species branch gradient** | on/off | Fill species tubes with a gradient |
| **Gene-lane occupancy heatmap** | on/off | Color species tubes by the number of gene lanes laid out inside them. This is a layout measure, not a gene copy count: the per-species gene count excluding losses is listed separately in the statistics panel as **Non-loss gene nodes** |

### 6.4 Labels & batch rename

Three label classes, each independently toggled and styled:

- **Species names**
- **Extant gene names**
- **Internal gene node names**

Per-class style controls: **Angle** (−90°–90°, step 5°), **Size** (6–28), **Bold**, **Italic**, **Offset** (−40–140), **Align** (Auto / Left / Center / Right).

**Full labels** (on/off), under the three label classes, turns label truncation off. By default any gene label longer than 48 characters — a gene tip name, an internal gene node name or a collapsed-clade label — is drawn as its first 47 characters plus `…`, on the canvas and in exported images alike, because at full length it overflows the label band the layout reserves and collides with neighbouring labels. The complete string always stays in the node tooltip and the accessibility label, so nothing is lost while the switch is off; turn it on when long accession names must appear in the figure itself (they may then overlap).

At the bottom of the section:

- **Rename labels**: opens a dialog with **Find** / **Replace with** fields, regex supported, and a **Scope** selector (Species labels / Gene labels / All labels); click **Apply**.
- **Reset labels**: appears when renames exist; restores all original names in one click.
- **Click** a single label on the canvas to rename it in place (see 5.9).

---

## 7. Right Analysis Panel

Click the floating-toolbar **◧** button to open/close the panel (after closing it with `Esc`, `⌘F` jumps straight to the search tab). The panel has five fixed tabs plus a sixth in compare mode:

**Search / Statistics / Transfer network / Data checks / Annotations / (Differences)**

> Keyboard: move between tabs with `←` / `→`, `Home` / `End`.

### 7.1 Search

- **Search box**: type a gene or species name; tick **Regex** for regular-expression search.
- `Enter` jumps to the next match, `Shift + Enter` to the previous; **Next / Previous** buttons do the same and **centre** the main canvas on each match. The count shows e.g. `12 matches`; "No matches" when none.
- **By event type**: tick Speciation / Duplication / Loss / Transfers / Extant gene to show only those event types.
- **By gene family**: with multiple gene trees, each family has a color swatch; tick to toggle visibility.
- **Confidence range**: two sliders bound Confidence (0–1) to filter low-confidence nodes.
- **Show only matches**: when on, only matching nodes render (by default non-matching nodes dim to opacity 0.12).
- **Clear**: resets the query, regex toggle, event filter, family filter, and confidence range in one click.

### 7.2 Statistics

- **Summary**: eight counts in one two-column grid — Nodes, Extant gene, Internal node, Gene trees, and one per event type (Speciation, Duplication, Loss, Transfer). Transfer arrivals are drawn on top of the tree and counted separately: they stay out of the composition chart but are still counted here. **Export CSV** sits on the heading line of this block (see the end of this section).
- **Event distribution**: proportional view of speciation / duplication / loss / transfer donor / bifurcation donor / extant gene.
- **By gene family** (multiple families): per-family event-count table.
- **Transfer matrix**: donor → recipient transfer counts (top 25 rows; Donor / Recipient / Count columns).
- **By species (top 25)**: per-species table of **Non-loss gene nodes** (gene nodes assigned to the species, excluding losses), speciation, duplication, loss, branching-out, bifurcation-out and extant-gene counts (top 25 species). Transfers into each species are counted in their own **Transfer arrivals** column, reported separately from these donor-side events — in the CSV export that column keeps the fixed name `transfer_arrivals` (see below).
- **Nodes**: full node detail table (#, Name, Type, Event, Species, plus Gene tree when several gene trees are loaded). Nodes are classified **Extant gene / Gene loss / Internal node** — losses are no longer folded into "Internal node" — and are listed extant genes first, then losses, then internal events. The table is capped at 500 rows; when truncated it shows a "Top X of Y · Table truncated (first 500 rows)" note.
- **Export CSV**: writes the statistics to `<filename>-stats.csv` with **stable English column names** and a **UTF-8 BOM** (so Windows Excel opens species names correctly), plus a header recording where the data came from (source file, app version, timestamp). Sections: `families`, `transfer_matrix`, `species` — including a `transfer_arrivals` column and an extra row whose species column is the literal `NA` whenever nodes without a species assignment exist (the on-screen table labels that same row `(no species)`) — and `nodes`, which adds `donors`, `recipients`, `time_slice`, `confidence` and `branch_length` columns. The CSV is never truncated.

### 7.3 Transfer network

A **circular graph** of donor → recipient transfers:

- Nodes = species, sized by transfer count; arrows = transfer direction, thicker means more transfers.
- **Hover** a node to focus its related transfers; the rest dim.
- Self-transfers (donor = recipient) render as small rings.
- Shows "No transfers" when there are none.

### 7.4 Data checks

Sixteen structural checks run on the loaded data. The panel opens with the verdict and **Export data-check report**, then lists only the checks that failed — each with its count, the problem and a one-click jump to the first flagged node — and closes with a compact **Passing** list, so a single anomaly never drowns in fifteen passes. The table below is the complete catalogue:

| Check (name) | Problem found |
|--------------|---------------|
| Species references | A gene node references a species absent from the species tree |
| Species name uniqueness | The species tree contains duplicate species names |
| Species assignment | A gene node has no species assigned |
| Extant genes at species-tree tips | An extant gene sits at an internal species-tree node |
| Branching-out arrivals | A branching-out node has no transfer arrival in its departing subtree |
| Transfer arrival parent | A transfer arrival has no parent node |
| Transfer arrival donor | A transfer arrival's parent is not a branching-out or bifurcation-out node |
| Bifurcation-out arrivals | A bifurcation-out node has no transfer arrival in its subtree |
| Terminal events | A loss or extant-gene event has child nodes |
| Speciation / duplication node arity | A speciation/duplication node does not have exactly two children |
| Transfer time direction | A transfer arrives into an ancestor species (backwards in time) — flagged as an error; when time slices are present on both sides they are compared directly |
| Same-species transfer | A transfer arrives in the same species it left — possible within-species gene transfer; reported separately because it is a model question, not a time-direction error |
| Transfer direction | No time slice on the donor event or the arrival event and the two species are not in an ancestor–descendant relation, so the time direction cannot be determined (topology depth is not time) |
| Event confidence range | An event confidence value is above 1 and at most 100, while the confidence filter expects 0–1 |
| Negative / non-finite values | A branch length or time slice is negative or not finite; it is clamped to 0 for drawing |
| Gene edge between unrelated species | A non-transfer gene edge connects two species that are not in an ancestor–descendant relation — impossible without a transfer; check the species recorded on each event |

When everything passes the panel reports **"All data checks passed"** at the top; otherwise it reads "N of M checks raised an issue" and lists the failures first.

### 7.5 Annotations

Central management for the current document's annotations: each entry lists its node and text, with jump / edit / remove actions. When empty: "No annotations yet. Shift-click a gene node (or use annotation mode) to add one."

### 7.6 Differences (compare mode)

Only visible in compare view (4.7):

- Lists the **nodes that differ between the two files** — on any compared dimension (event type, species mapping, or transfer donor/recipient) or present in only one file — as one clickable table whose event and species columns come in **Primary / Comparison** pairs; clicking a row locates the node on the primary canvas.
- The compare **status bar** (4.7) carries the headline numbers: agreement %, species-mapping agreement %, and the matched / only-in-A / only-in-B counts; the eye button there hides or restores the diff highlighting.
- Read together with the status bar's "Nodes differing between files" chip.

---

## 8. Legend

The legend overlays the bottom-left of the canvas (toggle **Layout parameters → Show legend**) and is included in exported images:

**Events and symbols** (glyph — item):

| Glyph | Event |
|-------|-------|
| Filled dot (gene-family color) | Speciation |
| Filled square | Duplication |
| Cross ✕ | Loss |
| Dashed arc arrow (donor → recipient) | Transfer |
| Short arrowhead plus dot | Transfer arrival |
| Filled diamond ◆ | Bifurcation out |
| Open ring | Branching out |
| Filled wedge | Collapsed clade |
| Filled dot (gene-family color) | Extant gene |

The on-screen legend carries one extra row, `Located node marker` — the ring left behind by a search hit or a data-check locate; it is drawn only on the interactive canvas and not in exported images.

**Gene families**: one color swatch + name per gene tree. Each swatch is a color picker — click to **change that family's color** (undoable).

A toggle button in the legend's corner switches between **Vertical layout** and **Horizontal layout**.

---

## 9. Exporting

The **Export** menu (disabled while empty; `⌘E` / `Ctrl+E` exports PNG directly):

### 9.1 Export image

| Format | Notes |
|--------|-------|
| **PNG** | Raster; resolution selectable in the menu: **2× screen size (192 DPI) / 300 / 600 / 1200 / 2400 / 4800 DPI** (or any custom value from 72 upward — a density below 96 is honoured as a smaller image rather than quietly raised), good for slides and documents. Oversized drawings are clamped to whichever platform canvas limit bites first — 16,384 px on the longest edge **and** 16,384²/4 ≈ 6.7×10⁷ px in total (for a near-square drawing the area limit binds first, at roughly 8,192 px per side). A message reports the DPI actually used |
| **SVG** | Vector, infinitely scalable; good for further editing |
| **PDF** | Vector page; good for paper figures |
| **HTML** | Interactive HTML (keeps zoom / pan / tooltips); shareable offline |

- Nested / compare views export **multiple panes in one image / page**, arranged as on screen (Split stacked, or Side by side when the pane toggle is set).
- The size shown next to the DPI field is the **whole document's** pixel size — every pane, its title and its legend included — so it matches the file you get.
- **Background** applies to the figure itself: **White background** also draws the label halos and hollow glyph centres white (they used to stay dark over a white page), and **Transparent background** removes the pane background entirely, in PNG, PDF and HTML alike.
- The default file name is the source file name without extension (special characters replaced by `_`), e.g. `myfile.png`.
- While exporting, the menu shows "Export…"; an "Exported" message confirms success, "Export failed" reports errors.

### 9.2 Data

- **NHX (extended dialect)…**: this item in the Export menu's Data section writes the current reconciliation as NHX-annotated gene trees (NHX is Newick carrying `[&&NHX]` event annotations — the menu has no separate Newick item), saved as `<filename>.nhx`. It is unavailable when the document holds no gene tree, because NHX describes a gene tree and there would be nothing to write. NHX is an **extended event format** of this app, not a universal exchange format: the export writes **all transfer arrivals** (`TB=`, further arrivals on the same node as `TB2=`, `TB3=` and so on, with no upper limit), `timeSlice` (`TS=`) and event confidence (`CN=`) **of the terminal event**, node support (`B=`), and the branch length both as the standard Newick `:length` and a redundant `BL=` tag; where an **internal** node has no species of its own, its `S=` tag is taken from the nearest ancestor that has one. A **leaf** without a species keeps `S=?` (unknown) instead of inheriting one, and a transfer whose donor is not stated keeps an unknown donor — both stay unstated when the file is opened again, rather than being invented. A species name that is itself wrapped in quotes survives the round trip. A time slice or confidence attached to a transfer **arrival** has no place in this dialect and is not written. It also loses the **species tree itself** (NHX rebuilds it from `S=` tags), **species branch lengths**, **gene-tree names**, the **kind** of each support value (bootstrap, posterior or aLRT is stored as a bare number and read back as untyped), the **name of an unnamed species clade** (written under an internal placeholder), and **species never sampled by any gene tree**. The "This NHX file will not include:" list states every one of them for the document at hand before you choose **Export NHX anyway**.
- **recPhyloXML (full export, re-readable)**: this item in the Export menu's Data section writes the reconciliation back as recPhyloXML with the species tree (including branch lengths), every event, multiple `transferBack` arrivals, `timeSlice` and confidence intact. Clade-support elements are read but not written back, so the file can be opened again but is not byte-for-byte identical. The headless CLI exposes the same export as `npm run cli -- export --session <file>.rpvsession.json --out <file>.recphyloxml`; it also exports SVG / HTML / NHX and writes stats / checks reports — see the [CLI reference](./CLI.md) and [Section 18](#18-known-limitations) for what the command line does not export.

> Desktop builds use the native save dialog; the browser build downloads to the default downloads folder. On macOS and Linux, saving over an existing file keeps the permissions that file already had, while a new file gets the system's default permissions for new files — usually readable by other users unless your system restricts that. The write is atomic, so an interrupted save leaves the previous file intact.

---

## 10. Session Save & Load

**File → Save session as…** (`⌘S` / `Ctrl+S`) writes the current session as `.rpvsession.json`; **File → Open session…** restores one.

The session is plain JSON (it records a format version in its `version` field — this build writes **version 3**) and captures:

- the source file content (`xml`) plus the nested / comparison sources and their names, and the **species tree you loaded separately** (Load species tree), so a leaf-only NHX gene tree still parses after a restore
- the **parse-time name of each document** (`idSeed`), kept apart from its display title: a tab renamed after the session was written reopens with its annotations, collapses and per-node renames still attached
- for a merged document, the **full list of source files** (`sourceFiles`), so a merge can be rebuilt exactly — menu load and startup recovery share one restore path, so every merged gene family comes back
- all layout parameters, render parameters, theme — and, since version 2, **each background tab keeps its own layout / style options**
- species-mirror sets (main, nested **and compare** canvases stored separately), collapse sets — including the compare pane's own mirror, collapse and family-colour state
- per-gene-tree colors, per-node annotations, and label renames — by label text **and by node id**, so one of several same-named labels can be renamed alone
- the current **search & filter criteria** (the search text, the regex switch, the event filter, the gene-family filter, the confidence range and the show-only-matches flag)
- **snapshots of every other open tab** — each with its own layout / style options and the name its node ids were derived from — and which of them is active, so saving and reloading restores the whole session, not just the active document

**Saving with a blank tab in front**: **Save session** writes the whole workspace, so it stays available (and `⌘S` keeps working) when the front tab is blank but other tabs hold documents; only a workspace with no document at all reports "There is no document to save in this session yet." A successful save marks **every** tab it wrote clean, so the unsaved-edit dot and the close confirmation do not keep reappearing for tabs that are already on disk.

**What is not saved**: the zoom/pan camera of each canvas is deliberately not part of the session (nor of the autosave) — restored views re-fit to the content, and only layout / style / mirror / collapse state is restored.

**Compatibility**: a session file that omits fields opens with those fields at their defaults; a session file whose format version is newer than this build is refused — the app says "This session was created by a newer version of PhyloRecViewer (vN); please update to open it." A JSON file without the `xml` field is rejected with "Not a PhyloRecViewer session file".

**Autosave & startup restore**: the session autosaves about once per second (quick successive edits are folded into one save; unchanged state is not rewritten), and closing the window writes the last edits too, so they are not lost. On startup the app **asks** instead of silently restoring: the **Restore last session?** dialog offers **Restore** (it shows when the snapshot was taken) or **Start blank** (discards the snapshot). If a snapshot cannot be restored — for example because it was written by a newer app version — it is **quarantined**: kept untouched and reported, rather than deleted, so its content can still be recovered from local storage.

> A session stores source content and view state, **not** exported images, so it stays small and archivable.

---

## 11. Undo / Redo

- **Undo**: `⌘Z` / `Ctrl+Z`, or the floating-toolbar `↶`
- **Redo**: `⌘⇧Z` / `Ctrl+Shift+Z` or `Ctrl+Y`, or `↷`

Undoable actions: species mirroring, collapse/expand, gene-family color changes, annotation add/edit/remove, label renames (single and batch), reduce crossings, reset mirroring. History is capped at **100 steps**; consecutive drags of the same slider merge into one step.

> Shortcuts are ignored while a text input is focused, to avoid conflicting with text editing.

---

## 12. Menu Bar Reference

| Menu | Item | Description |
|------|------|-------------|
| **File** | New document | Open a fresh blank tab |
| | Open file `⌘O` | Open one or more files (multi-select) |
| | Paste tree from clipboard | Open a Newick/NHX tree pasted as text |
| | Samples | Three bundled samples (Showcase / Comparison / Nested) |
| | Save session as… `⌘S` | Save session `.rpvsession.json` |
| | Open session… | Restore a session |
| | Close tab `⌘W` | Close the current tab |
| | Load species tree (Newick)… | Provide a standalone species tree for leaf-only S= NHX gene trees |
| | + Nested level / Nested: <filename> | Add / remove the host layer of the 3-level view |
| | + Compare / Compare: <filename> | Add / remove the comparison |
| **Export** | Export PNG / Export SVG / Export PDF / Export HTML | The menu's **Export image** section |
| | Copy SVG / Copy PNG | Copy the current figure to the clipboard |
| | recPhyloXML (full export, re-readable) | Native export: species tree, branch lengths, all events (incl. multiple arrivals), time slice, confidence |
| | NHX (extended dialect)… | Shows the "This NHX file will not include:" list first; switch to recPhyloXML or choose "Export NHX anyway" |
| | PNG output density (DPI) | 2× screen size (192 DPI) / 300 / 600 / 1200 / 2400 / 4800, plus a custom DPI field with an output pixel estimate |
| | Background | Theme background / White background / Transparent background |
| **View** | Language: 中文 / English | Switch UI language |
| | Theme: Light theme / Dark theme / System theme | Three theme modes |
| **Preferences** (menu-bar button) | Preferences | Open the preferences dialog — it sits to the right of View, it is not an item inside View |
| **Help** | Shortcuts & help `?` | Open the shortcuts & interactions card |
| | Tour | Replay the five-step onboarding tour |
| | About PhyloRecViewer | Shows the version, license and citation, and copies the diagnostics text to the clipboard |

The menu bar also shows a **warnings badge** (e.g. `3 warnings`) — it is a button, and clicking it opens the Data checks panel with the full list. The empty area of the menu bar drags the window (desktop build).

---

## 13. Preferences & Themes

The **Preferences** button in the menu bar opens the preferences dialog:

- **Theme**: Light theme / Dark theme / **System theme** (follows the OS dark/light setting live). Default: system theme.
- **Language**: 中文 / English. Default: **English** on every platform and in every browser, whatever the operating-system locale is; switching applies instantly and is remembered; data (gene and species names) is never translated.
- **PNG output density (DPI)**: the six fixed choices 2× screen size (192 DPI) / 300 / 600 / 1200 / 2400 / 4800, linked with the Export menu; this dialog has no custom choice — a custom DPI is offered only in the Export menu's numeric field.
- **Tour**: replay the five-step onboarding tour.
- **Default view**: **Set as default view** — store the current layout / style as the initial state for every new document; **Clear default view** restores the built-in defaults.
- **Reset preferences**: factory reset (theme = system, PNG DPI = 300, default layout / style; the UI language is kept unchanged) and clears the default view.

Themes affect the UI and canvas only; exports always render in the current theme.

---

## 14. Help & Onboarding

- **Shortcuts & help card** (`?` or **Help → Shortcuts & help**): all keyboard shortcuts, on-canvas gestures, and mouse/touch hints, with a one-click tour replay at the bottom. Close it with `Esc`, by clicking outside the card, or with the close button.
- **Onboarding tour**: **5 steps** (Controls — shape the drawing → Analysis — read the data → Canvas — nodes are interactive → Nested & compare views → Export) with a spotlight highlight; `←` / `→` to navigate, skippable. Play it any time from the **Help menu / Preferences / help card**.
- **Empty state**: a blank tab explains how to open a recPhyloXML file, offers the three sample buttons under the **Load sample:** label, and shows a drag-and-drop hint.
- **Parse-error panel**: shows "Could not parse this file" with supported formats, plus three recovery actions — **Back to previous / Choose another file / Load sample**.

---

## 15. Supported File Formats

The format is auto-detected; no manual selection needed:

| Format | Extensions | Notes |
|--------|------------|-------|
| **recPhyloXML** | `.recphyloxml` `.recphylo` `.xml` | Native format; root element `<recPhylo>`. The extensions are only containers — the file content must be recPhyloXML |
| **NHX** | `.nhx` `.nwk` `.newick` | Reconciled gene trees (with `[&&NHX]` annotations). Internal nodes carrying `S=` reconstruct the species tree; a tag-free Newick opens in topology-only mode; a partly annotated file needs a separately loaded species tree |
| **Newick** | `.nwk` `.newick` | Phylogenetic tree. A tag-free tree is read in topology-only mode (clade names become the species tree, no events are available); a fully annotated NHX file is read as a reconciliation |

> **Plain PhyloXML is not supported**: a `<phyloxml>` document without `<recPhylo>` content is not a reconciliation, and the app refuses it ("No `<recPhylo>` root element was found"). Run a reconciliation tool (Ancestors, ALE, Ranger-DTL, GeneRax, …) first.
> **Plain Newick is viewable, not reconciled**: a Newick file without any NHX species or event tags opens in topology-only mode with its clade names as the species tree and no reconciliation events; load a species tree first or add `S=`/event tags if you need a reconciliation.

**How the format is detected**: the first 8000 characters are searched for `<recPhylo` or `[&&NHX]` / a Newick statement or a leading `(`; if none of them is found, the file extension decides; if the extension is inconclusive too, recPhyloXML is assumed.

**NHX tag dialect**: the app reads `S=` (the species a node lives in — `SP=` is accepted as an alias), `D=` (duplication), `L=` (loss), `BO=` (transfer donor), `BC=` (bifurcation donor), `TB=` (transfer arrival; the exporter numbers further arrivals on the same node `TB2=`, `TB3=` and so on, without an upper limit, and the app reads them all), `TS=` (time slice), `CN=` (event confidence), `B=` (clade support) and `BL=` (gene-tree branch length, redundant with the standard Newick `:length`). A node carrying no event tag falls back to extant gene / speciation by structure; when several event tags compete on one node, the recPhyloXML precedence applies (duplication > loss > transfer donor > bifurcation donor) and a warning names the conflict. Any other tag key stays in the file but is ignored when the file is read, and a warning lists the ignored key names, so the loss is never silent.

**Multi-file merge**: see 4.2 — gene families merge against the first file's species tree; missing species are reported as warnings.

**Unnamed clades**: a species clade with no `<name>` is shown with the empty mark `—` and is written back as an unnamed clade (`<name/>` in recPhyloXML). The internal key that keeps such clades apart inside the app never appears in the interface or in an export.

**Encoding**: files must be UTF-8. A file whose bytes cannot be decoded as UTF-8 (including a single stray Latin-1 byte in a taxon name, anywhere in the file) opens with a warning that explains what was found and how to re-save it, instead of silently showing `�` in place of the affected letters.

**Desktop file association**: after installation, double-clicking `.recphyloxml` / `.recphylo` or `.nhx` / `.nwk` / `.newick` opens them in PhyloRecViewer (see 4.4).

---

## 16. Keyboard Shortcut Reference

| Shortcut | Action |
|----------|--------|
| `⌘O` / `Ctrl+O` | Open file |
| `⌘S` / `Ctrl+S` | Save session |
| `⌘E` / `Ctrl+E` | Export PNG |
| `⌘Z` / `Ctrl+Z` or `⌘⇧Z` / `Ctrl+Shift+Z` / `Ctrl+Y` | Undo / redo |
| `⌘F` / `Ctrl+F` | Jump to the search field in the analysis panel |
| `⌘W` / `Ctrl+W` or `Delete` | Close the current tab (`Delete` / `Backspace` needs focus on a tab in the tab bar) |
| `⌘+` / `⌘=` / `Ctrl+=` or `⌘-` / `Ctrl-` | Zoom in 1.2× / zoom out 1/1.2 |
| `F` / `P` | Fit to window / presentation mode (collapses both side panels; press `P` or `Esc` again to leave) |
| `?` | Open the shortcuts & help card |
| `Esc` | Close dialogs / menus / the right analysis panel; cancel inline rename |
| `⌘Enter` / `Ctrl+Enter` | Save the annotation while its editor is open |
| `←` / `→` / `Home` / `End` | Focus-dependent navigation keys: with focus on the tab bar or an analysis-panel tab, `←` / `→` switch tab and `Home` / `End` jump to first / last; with focus on a panel divider, they resize that panel by 8 px per step (24 px with `Shift`); in an open menu use `↑` / `↓` with `Home` / `End` to move between items; arrow keys on the minimap move the visible area (see 5.4) |

**Canvas mouse / touch**:

| Action | Effect |
|--------|--------|
| Scroll wheel / drag empty space | Zoom (centred on the cursor) / pan |
| Click a gene node | Highlight lineage |
| `Shift` + click a gene node | Add / edit annotation (or enter annotation mode with the pencil button, then click) |
| `Alt` / `⌥` or `⌘` + click an internal gene node | Collapse / expand subtree |
| Click a species branch | Mirror subtree |
| Click a name label | Rename in place (Enter commits / Esc cancels) |
| Hover a node | Tooltip (name / event @ species) |
| Click empty space | Clear highlight |

> These shortcuts are suppressed while focus is inside a text field (the annotation editor and rename inputs have their own Enter / Esc semantics).

---

## 17. Troubleshooting

### Q1 "Could not parse this file" when opening

- Confirm the file is a **recPhyloXML** (root `<recPhylo>`) or **NHX** reconciliation result. A tag-free Newick tree can be opened for topology-only viewing, but it has no reconciliation events; a partly annotated NHX file requires loading a species tree first.
- Plain **PhyloXML** trees without reconciliation annotations are not supported — run a reconciliation tool (Ancestors, ALE, Ranger-DTL, GeneRax, …) first.
- Check the file is valid UTF-8 and not truncated.
- The error panel offers **Back to previous** and **Load sample** so you can keep working.

### Q2 Nested level or comparison fails to load

- Nesting and comparison are **mutually exclusive**: loading one clears the other — intentional.
- Loading a new primary file clears both the nested level and the comparison.
- The nested / comparison file is parsed independently; errors show as a yellow banner above the canvas ("Nested file error: …").

### Q3 Many transfer crossings; the drawing looks cluttered

- Use **Reduce crossings** in the left panel (also optimises the nested canvas).
- Manually **click species branches** to mirror them one by one.
- Enable **Compact layout** for tighter packing.
- Increase **Transfer arc curvature** to make arc endpoints easier to trace.

### Q4 Exported image is blurry / too low resolution

- For publication figures prefer vector formats (**SVG / PDF**).
- For **PNG**, pick 300 / 600 / 1200 / 2400 / 4800 DPI in **Export menu → PNG output density (DPI)** or in **Preferences**; a custom DPI is offered only in the Export menu's numeric field, never in **Preferences**.

### Q5 Session file won't open

- Confirm it is a `.rpvsession.json` and valid JSON.
- If created by a newer version, older versions refuse it with "please update to open it" — update the app.
- A JSON file without the `xml` field is rejected ("Not a PhyloRecViewer session file").

### Q6 How to batch-import multiple gene families

- **Multi-select** several files in the picker (or drop several onto the window) and choose **Merge into one document**.
- The merge uses the first file's species tree; choosing **One tab per file** keeps them separate.

### Q7 Browser build vs. desktop build

| Feature | Desktop | Browser |
|---------|---------|---------|
| File dialog | Native system | Browser default |
| File-association open | Supported | Not supported |
| Save location | Chosen path | Downloads folder |
| Offline | Fully offline | Offline after first load |

### Q8 How to recover a closed tab that had annotations

Closing a tab with unsaved annotations / mirroring / colors asks for confirmation ("Close anyway?"). If you saved a session beforehand, restore it via **File → Open session…**. In addition, the session autosave snapshots **all open tabs** (not just the active one) about once per second and is flushed again when the window closes, so after an unexpected quit the next launch **offers to restore** every tab's document and view state (dialog **Restore last session?** with **Restore** / **Start blank**).

---

## 18. Known limitations

- **No XSD validation**: recPhyloXML files are parsed structurally, not validated against the official schema; the data checks (7.4) catch common mistakes but are not a schema validator.
- **File-reader messages come in fixed English wording**: the interface translates the messages it knows; a message without a translation is shown in English.
- **Zoom / pan camera is not saved**: neither sessions nor the autosave store each canvas's zoom/pan state; restored views re-fit to the content.
- **PDF font embedding depends on the environment**: the PDF is vector, with text embedded using the fonts available to the converter; a full-page image is produced only if the converter fails.
- **The command-line tool (`npm run cli`) exports SVG / HTML / recPhyloXML / NHX and JSON stats + checks, but no PNG** (a PNG needs a browser canvas to draw the image).
- **Compare agreement covers event type + species mapping + transfer donor/recipient — not topology or support values**: nodes are matched by gene/family name (unnamed clades by their leaf set), so renamed clades count as mismatches, and differing clade support is not compared.

---

## 19. Appendix

### A. Architecture (for developers)

- Frontend: React 18 + TypeScript (strict) + Vite + Zustand (state) + d3-zoom / d3-selection + SVG rendering
- Desktop shell: Tauri 2 (Rust) — native file dialogs, file association, `open-file` event
- Parsers: `fast-xml-parser` (recPhyloXML) + custom NHX / Newick parser
- Layout: a six-step process (species placement → gene placement → transfer arcs → optimisation)
- Export: `jspdf` + `svg2pdf.js` (PDF), native SVG / PNG serialisation, custom interactive HTML export
- Tests: Vitest (covers parsers, layout, statistics, checks, session, …)

### B. Event types

The Glyph column is the mark the interactive canvas draws for that event type, not the legend swatch of [Section 8](#8-legend): a transfer arrival's own node marker is a plain filled dot in its gene-family color, and the arrowhead readers see belongs to the dashed arc that runs from the donor node into it.

| Internal type | Chinese | English | Glyph |
|---------------|---------|---------|-------|
| speciation | 物种形成 | Speciation | Filled dot |
| duplication | 基因重复 | Duplication | Filled square |
| loss | 基因丢失 | Loss | Cross ✕ |
| branchingOut | 出枝转移 | Branching out | Open ring |
| transferBack | 转移到达 | Transfer arrival | Filled dot (the arrowhead is on the incoming transfer arc) |
| bifurcationOut | 树外分叉 | Bifurcation out | Filled diamond |
| leaf | 现存基因 | Extant gene | Filled dot |

### C. Session file fields

`version` (the format version of the file — 3 in this build), `fileName`, `idSeed` (parse-time namespace seed for node ids, v3), `xml`, `sourceFiles` (the full file list of a merged document), `nestedName` / `nestedXml`, `compareName` / `compareXml`, `externalSpeciesTree` (separately loaded species tree, v3), `layoutOptions`, `renderOptions`, `themeId`, `swapped`, `nestedSwapped`, `compareSwapped` / `compareCollapsed` / `compareGeneColors` (the compare pane's own state, v2), `collapsed`, `geneColors`, `annotations`, `labelOverrides`, `labelOverridesById` (renames keyed by node id, v2), `tabs` (a snapshot of every other open tab, each with its own `layoutOptions` / `renderOptions` and `idSeed`, v2/v3), `activeTabIndex`, and the search/filter criteria `searchQuery`, `searchRegex`, `onlyMatches` (v2), `eventFilter`, `familyFilter`, `confidenceMin`, `confidenceMax`. The per-canvas zoom/pan camera is not part of the file.

### D. Practical ceilings

These are hard limits in the code, not configuration suggestions; hitting one produces a readable error rather than a silent truncation.

| Limit | Value | Where it applies | Behaviour when exceeded |
|---|---:|---|---|
| Maximum file size opened | 64 MiB | native open dialog and OS-association open | the file is refused with a message naming the limit |
| Clade nesting depth | 1,000 | reading recPhyloXML, NHX and Newick files | parse aborts with a "nested too deep" error instead of a stack overflow |
| Newick nodes per file | 2,000,000 | reading Newick files | parse aborts with an error |
| Newick trees per file | 100,000 | reading Newick files | parse aborts with an error |
| Remembered dialog paths | 256 | desktop version | the oldest remembered path is dropped |
| Reduce-crossings candidates | 256 per round | Reduce crossings button | only the 256 smallest transfer-involved subtrees are tried |
| Reduce-crossings rounds | 8 | Reduce crossings button | the search stops early if no improvement is found |
| Undo history | 100 steps | each open document | the oldest step is discarded |
| PNG canvas | 16,384 px per edge **and** ≈6.7×10⁷ px total | export | scale is reduced and the effective DPI is reported |
| Statistics tables | top 25 rows; node table 500 rows | right panel | the per-species and transfer-matrix tables list the 25 largest entries; the node detail table caps at 500 rows with a truncation note; CSV export is not truncated |
| Only the visible part is drawn | above 1,500 gene nodes | canvas | gene elements outside the visible area are not drawn; species tubes, labels and transfer arcs always are |
| Detail at low zoom | zoom < 0.42× and < 0.16× | canvas | independent of document size: event glyphs are no longer drawn below 0.42×; all labels and gene-edge halos drop below 0.16× |

---

*The Chinese edition of this manual is [`docs/USER_MANUAL.zh-CN.md`](./USER_MANUAL.zh-CN.md).*
