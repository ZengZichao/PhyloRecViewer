# Changelog

All notable changes to PhyloRecViewer are documented in this file. Released
versions are archived on Zenodo: the **concept DOI**
(`10.5281/zenodo.23053317`) always resolves to the newest deposit, and each
archived version carries its own immutable **version DOI**: v0.1.0 is
`10.5281/zenodo.23053318`, v0.1.2 is `10.5281/zenodo.23653805`, v0.2.0 is
`10.5281/zenodo.24108315`, v0.3.0 is `10.5281/zenodo.25008969`, v0.3.1 is
`10.5281/zenodo.25011750` and v0.4.0 is `10.5281/zenodo.25437689`. There is no
archived v0.1.1 release.

## [Unreleased]

### Security

- Updated development-only dependency pins to clear the three default-branch Dependabot advisories: Vite 6.4.5 → 6.4.6, the `minimatch` override 11.0.8 → 11.0.20, and transitive `semver` to 6.3.2 / 7.8.6. No application source files changed; lint, typecheck, the 56-file / 666-test suite and the production build pass.

### Documentation

- Added a documentation index, a dedicated CLI reference, and a Chinese benchmark-data guide.
- Updated the READMEs, user manuals, contributing guides, security policy, issue forms, and metadata wording to match v0.4.0 behaviour and the current documentation conventions.
- Added a complete 432-crate Rust dependency license inventory (`THIRD-PARTY-NOTICES-RUST.csv`), refreshed the third-party notices with the resolved versions and MPL-2.0 / dual-license notes, and documented topology-only Newick behaviour in both user manuals.
- Removed submission-specific coverage snapshots from the repository; coverage reports remain local and CI artifacts.

### Data

- Refreshed the four frozen benchmark tables and `data/MANIFEST.json` with ten runs measured from a clean checkout of tag `v0.4.0`; the fold reproduces byte-for-byte with `python3 scripts/aggregate-measurements.py --from-runs --check`.

## [0.4.0] — 2026-12-20

A fixes-and-documentation release. Every fault confirmed during the 0.3.x series
is repaired — desktop saving, the publishing workflow, and the offline copy of
the web version among them — the guides now explain the application in ordinary
language, and saved sessions move to format 3. Nothing has to be converted:
documents open as before, and sessions written by earlier versions still load.

### Desktop application: saving a file

- **Saving no longer fails on a file you just chose.** The desktop shell keeps
  its own record of the paths a native open/save dialog has handed out, and then
  checked a save against that record. A save could therefore end with a "not
  permitted" message even though you had picked the destination yourself a moment
  earlier. The record is now filled from the dialog result and compared on the
  resolved path, so the file you chose is the file that is written, while a path
  the page names on its own still cannot reach the disk. No `fs:*` permission is
  granted and the content-security policy is unchanged.
- **A save can no longer leave a half-written file.** Writing now goes to a
  temporary file beside the destination, is flushed to disk, keeps the permission
  bits of the file it replaces, and is then renamed into place; the directory
  entry is flushed too. If the process is interrupted or the disk fills up, the
  previous file is still there and intact instead of truncated.

### Web version: updating, and working offline

- A returning visitor now receives the current build. The page document is
  fetched from the network first, with the offline copy used only as a fallback,
  so a redeploy no longer leaves a browser showing the build it first loaded while
  the site itself is up to date.
- The offline copy is filled during the first online visit, so a refresh while
  disconnected opens the viewer instead of the browser's error page. The cache
  name carries a version, so an older cache cannot outlive the worker that wrote
  it, and the browser checks the worker for updates on every load.

### Publishing: one draft release, not three

- The three platform builds each tried to create the GitHub release for a version
  tag, and could all look before any of them created. The losers then failed with
  an "already exists" error, or left a second draft behind. One job now creates
  the draft release once and passes its id to the builds, so a tag push produces
  exactly one draft holding all three installers, and a re-run reuses it instead
  of failing.

### Saved sessions: format 3

- A session now records two things it previously lost: the internal name each
  tab was first read under, which its node identities are derived from, and the
  species tree that was supplied from outside the gene file. The first keeps a
  tab's node identities stable across a restore, so a renamed tab no longer loses
  the collapse, swap and annotation state saved against it; the second lets a
  file that contains only gene-tree leaves be read again after reopening. Every
  new field is optional and defaults sensibly, so sessions from earlier versions
  still load.

### Documentation

- The user manual (English and 中文) is rewritten in ordinary language: everyday
  descriptions replace internal shorthand, each screen, panel and menu entry is
  introduced by what it does for you, and the quick start and troubleshooting
  chapters are written for a first-time reader rather than for a developer.

## [0.3.1] — 2026-12-09

A patch release: the application's behaviour is unchanged, except for the
language every new user starts in, plus two things that only show up in
deployment.

### Default language is English

- The interface now opens in **English** on every platform and in every browser.
  An earlier rule started Chinese when the operating-system locale began with
  `zh`; the switch is in the View menu and in the preferences dialog, and an
  explicit choice is remembered, so this only decides the first screen. The
  desktop bundle and the GitHub Pages deployment therefore start in English too.

### A Pages redeploy now reaches a returning visitor

- The service worker served every request — including the HTML entry document —
  from its cache first. Because the entry names the hashed bundle of the
  deployment it belongs to, a returning visitor kept loading the previous build:
  the site was current on the server and stale in the browser. Navigations are
  now network-first with the cache only as the offline fallback, the cache name
  is versioned (`rpv-assets-v2`, so `activate` purges old entries), and
  registration passes `updateViaCache: "none"`. `src/platform/serviceWorker.test.ts`
  pins those properties, because `public/sw.js` is plain JavaScript that no
  bundler or type checker inspects.

### Dependencies

- `cross-spawn`, `dompurify` and `minimatch` are raised to their patched
  versions (`minimatch` through the `@typescript-eslint/typescript-estree`
  override, now 11.0.8); `cookie` in the Rust tree moves 0.18.1 → 0.18.3.
  `npm audit --omit=dev` now reports 0 vulnerabilities. What remains is
  dev-only lint tooling at low severity, plus `glib` 0.18.5, which cannot move
  to the patched 0.20 without leaving the tauri 2.11.5 → gtk 0.18 line; that one
  is upstream-bound and accepted.

## [0.3.0] — 2026-12-09

A correctness release. It changes results a user can see — which node count as a
transfer donor, what the comparison reports as agreement, and how an NHX file
whose species names contain a pipe round-trips — so it is a minor version rather
than a patch. The benchmark tables under `data/` were regenerated from this
revision.

### Transfer resolution, comparison and NHX reading

Correctness round on the three places where the application's own modules
disagreed about the same input, plus the measurement input.

**Changed — one transfer rule, shared by every module**

- A transfer departure is now resolved in ONE place, `src/model/transfers.ts`,
  and layout, statistics, the consistency checks, the comparison, the network,
  the crossing optimizer and the inspector all call it. The donor is the nearest
  ancestor whose terminal event is `branchingOut`; an arrival may sit anywhere
  in that departing subtree, walking through `bifurcationOut` nodes, which are
  splits inside an unsampled lineage and never donors. This is the rule the
  recPhyloXML paper states and the shape the reference distribution's ALE sample
  uses; the layout previously accepted a direct child only while the checks
  accepted any descendant, so one document could be drawn as a transfer and
  reported as unpaired at the same time.
- The transfer matrix, the network panel and the arc tooltips now report each
  arrival's OWN donor, recipient, time slice and confidence instead of
  collapsing a multi-arrival node onto its host species.
- The transfer-arrival inspector opens the arrival that was clicked, not the
  node's first one.

**Changed — comparison**

- `compare` now compares EVERY transfer arrival of a node, as a sorted
  multiset of donor→recipient pairs, so two histories that differ only in their
  second arrival are no longer reported as agreeing. Arrival order in the file
  does not matter; multiplicity does.
- A node that is unnamed and childless (a `<loss/>` without a `<name>`, or a
  bare `<transferBack/>`) is now matched by its position in the tree instead of
  by its event type and species. Those two are the dimensions being compared,
  so folding them into the identity turned one node that moved to another
  species into two unrelated nodes.
- The diff CSV gained `arrivals_a` / `arrivals_b`, holding every arrival of the
  row in file order.

**Fixed — NHX reading**

- `TB=<donor>|<recipient>` is now split on the RAW value and each side decoded
  afterwards. Decoding first turned a `%7C` inside a species name back into the
  field separator, so `TB=A%7Cx|B` was read as donor `A`, recipient `x`, and the
  real recipient was dropped.

**Fixed — measurement input**

- The synthetic sweep generator moved to `scripts/synthetic.ts` and now builds
  reconciliations the application itself accepts: every node carries a terminal
  event, a departed lineage continues inside the recipient species, and vertical
  edges stay in the species subtree. `scripts/measure.ts` refuses to measure a
  document whose consistency checks report an error, naming the offending nodes,
  and `src/test/synthetic-generator.test.ts` asserts the generator's rules at
  every sweep size.
- The tables under `data/` were re-measured from that generator (10 runs) and
  `data/MANIFEST.json` now also records whether the measured working tree was
  dirty (`source_dirty`) and a SHA-256 over the files on the measurement path
  (`source_tree_sha256`).

### Copy and terminology pass (2026-11-21)

A scientific-language pass over every interface string, in both languages,
checked against the recPhyloXML schema and paper rather than against habit.

**Changed — event vocabulary**

- `bifurcationOut` is now **"Bifurcation out / 树外分叉"** (the event happens in
  an unsampled lineage and is not a transfer donor); the glossary's old
  "二叉输出" is retired.
- `branchingOut` is now **"Branching out / 出枝转移"**; the legend arc is
  **"Transfer arc / 转移弧"**, the summary's transfer count is labelled as
  arrivals, and the per-species column is **"Transfer arrivals / 转移到达"**
  instead of the conflicting "Incoming transfers / 转入事件".
- `transferBack` stays **"Transfer arrival / 转移到达"** everywhere (legend,
  statistics, checks) so one concept has one name.
- The collapsed-clade marker is **"折叠演化支"**, and "highlight lineage" now
  says what the interaction does: highlight the ancestors and descendants.

**Changed — statistics, checks and panels**

- Summary: **"Extant gene / 现存基因"** replaces "Tip node" for the leaf-event
  count; **"Non-loss gene nodes"** replaces "Non-loss lineages" (the number is a
  node count, not a copy number); the transfer matrix is a
  **"Transfer-count matrix"**; the copy heatmap is a **"Gene-lane occupancy
  heatmap"**.
- Data checks use neutral rule names ("Species references", "Terminal events",
  "Transfer arrival parent", …) so a failed card no longer reads as a true
  statement, info-level findings are no longer called "异常", and the
  confidence check covers **event confidence only** — a 0–100 bootstrap support
  is no longer reported as suspicious.
- Panels are named unambiguously: **"Transfer network"**, **"Data checks"**,
  **"Differences"**, **"Node details"**; the analysis tab row wraps only when the
  sixth (compare) tab is present.
- Layout controls name their axis and unit: **"Species level spacing"**,
  **"Gene lane spacing"**, **"Species slot spacing"**, **"Align species tips"**,
  **"Transfer arc curvature"**, **"Gene branch thickness"**, **"Halo behind
  gene edges"**, **"Event markers"**; the branch-length toggle explains that it
  treats branch lengths as a time proxy.
- Compare metrics state their denominators: **"{p}% node agreement"** and
  **"{p}% species-mapping agreement"**, with units on the paired/only-in counts
  and a **"Differs in"** status column.
- DPI copy distinguishes output density from pixel size; the annotation-clear
  prompt names both **Ctrl+Z** and **⌘Z**; the node details card's inactive
  "pin highlight" button was removed rather than left as a no-op.

**Fixed — statements and behaviour**

- A branching-out departure now accepts a transfer arrival **anywhere in the
  departing subtree**. recPhyloXML's own ALE sample routes the return through a
  `bifurcationOut` before transferring back; the previous direct-child rule
  flagged that valid file.
- The NHX export disclosure no longer claims that multiple arrivals are
  truncated or that transfer-arrival time slices/confidences are unwritable:
  the writer emits `TB=`, `TB2=`, … and terminal `TS=`/`CN=`. The dialog now
  lists only real losses.
- The recPhyloXML export is described as **"full export, re-readable"** instead
  of "lossless round-trip": clade support elements are parsed but not re-emitted.
- The merge dialog reports **species-name** differences (what it can actually
  detect), not "species-tree agreement"; the close prompt says "unsaved
  changes" because layout and label edits also make a document dirty.
- Search matches the localized event name ("基因重复" finds duplication nodes),
  and the export/support failure messages render as sentences rather than
  implementation strings.
- `GLOSSARY-UI.md`, both user manuals and the exporter comments follow the new
  vocabulary.

### UI design review round (2026-11-21)

A visual-consistency pass over every surface: light and dark themes, English
and Chinese, narrow and wide windows, the empty hub, the working view, nested
and compare splits, menus, the tour, the help card and Preferences.
`docs/STYLE-GUIDE-UI.md` now records the visual system (colour, spacing,
radii, shadows, icons, motion, layout) beside the copy rules, and a
design-system test pins the invariants that can be checked mechanically.

**Added — one motion language (transitions, not keyframes)**

- **Entrances, exits and interruptions** (`src/app/hooks.ts`, `src/styles.css`):
  a single `usePresence` hook keeps menus, dialogs, the tour card, the toast,
  the tooltip, the node inspector, the minimap and the annotation editor
  mounted for one exit transition. They enter from a few pixels away with an
  ease-out curve, and leave by sliding a short distance while fading and
  blurring — never by cutting out or flying off screen. Re-opening a surface
  mid-exit turns the transition around in place, and every state change is a
  CSS transition, so a second click can interrupt the first.
- **Cross-fading icon toggles** (`src/app/Icon.tsx`): `IconSwap` overlaps the
  outgoing and incoming glyph and cross-fades them with a small scale/blur, so
  the diff-visibility and legend-direction toggles change meaning without
  hard-swapping one shape for another.
- **Soft content switch and staggered entrance**: a changed analysis tab fades
  and scales in from 99.5%; the empty hub, the sidebar sections and the
  Preferences groups enter their parts on a short stagger instead of as one
  block.
- The locate ring's infinite keyframe pulse and the toast's one-shot entrance
  keyframe are gone; the ring is a static, high-contrast outline and the toast
  uses the same interruptible transition as every other surface.

**Changed — a single visual system**

- **App shell** (`src/styles.css`): the window is a neutral canvas holding
  four floating surfaces — the menu/tab strip, the work area and the two side
  panels — each with one radius, one layered shadow and an 8px gutter. The
  sidebar is no longer a full-height band pressed against the window edge; it
  is inset, rounded like the canvas and the analysis panel, and its two inner
  gutters are equal even while it scrolls.
- **Sidebar rhythm** (`src/app/Sidebar.tsx`, `src/styles.css`): section titles
  and every control label share one 16px left edge; the disclosure chevron
  moved to the right edge and stopped indenting the title column. Rows are
  36px high (40px headers) with 4px between rows inside a group and a
  hairline-plus-padding boundary between groups, so group spacing is visibly
  looser than row spacing. Pin buttons, collapse buttons and the slider hit
  areas grew to 28–32px, and a hover/focus tint replaces their resting frames.
- **Preferences is a grouped page, not a framed list**
  (`src/app/Settings.tsx`): the outer card frame is gone (borderless surface,
  one soft shadow), the title uses the dialog type step, and the rows are
  grouped under Appearance / Export / Workspace / Help headings with 24px
  between groups and 4px inside one. The two destructive actions (clear
  autosave data, reset preferences) sit alone under a rule at the bottom.
  Rows keep the one-setting-per-row rule: name left, control right.
- **Icon set** (`src/app/Icon.tsx`, `src/app/MenuBar.tsx`,
  `src/app/App.tsx`, `src/app/RightPanel.tsx`, `src/app/Legend.tsx`,
  `src/app/TabBar.tsx`, `src/app/Sidebar.tsx`): every glyph in the chrome is
  now drawn on one 24-unit stroked grid. The theme-menu emoji (☀/🌙/🖥), the
  ✓/✕/⇔/⇕/◎/◉/▸/▾/‹/›/✎/⋯/⋮ text symbols, the font-drawn checkmark and the
  CSS-drawn caret are gone; the data-health warning became a quiet icon+count
  button instead of a bordered badge, and the issue-count chip became plain
  tabular text.
- **Detail rules**: `font-variant-numeric: tabular-nums` is inherited by the
  whole document, a real (screen-reader-only) `h1` plus
  `text-wrap: balance` on all headings stops stranded heading lines, hardcoded
  3px/50%/999px radii joined the token scale, and floating surfaces use
  layered shadows instead of borders in both themes.

**Fixed**

- **Legend and stats chip overlapped on a 648px canvas** (`src/styles.css`,
  `src/app/App.tsx`): both dock to the bottom of the drawing, so on a 1280
  window with both panels open the stats chip sat on the legend's corner. The
  work area is now a container: below 620px of canvas width the stats readout
  yields while the legend is shown (the counts stay in the Statistics tab).
- **The nested/compare arrangement control hid a pane button**
  (`src/app/App.tsx`, `src/styles.css`): the floating split control was docked
  over the panes — top-right, where it covered the second pane's
  analysis-panel button in the side-by-side arrangement, and still clipping a
  toolbar when centred on the divider. It is now a normal control in the app
  bar (only present while a nested or compare view is open), shared by both
  split views, and its two segments map to the arrangements they name (the old
  toggle mapped "stacked" to the wrong state).
- **Filter chips lost their pressed state** (`src/app/RightPanel.tsx`,
  `src/styles.css`): event-type filters are real filter tags now (buttons with
  `aria-pressed`) instead of checkbox rows, and the pressed tag is filled in
  both themes.
- **Slider fills used a gradient** (`src/app/Sidebar.tsx`,
  `src/app/RightPanel.tsx`, `src/styles.css`): the accent part of every range
  track is a solid element behind the native input, sharing one `range-wrap`
  geometry between the sidebar and the confidence filter.
- **Node inspector header wrapped** (`src/app/NodeInspector.tsx`): the pane
  name moved to its own meta line and the header buttons got 24px targets
  instead of a wrapped, truncated first row.

### Maintenance round (2026-11-18)

**Fixed**

- **The offline cache never installed on GitHub Pages**
  (`src/platform/swUrl.ts`, `src/main.tsx`): the service worker was registered
  from a hardcoded `/sw.js`, which resolves against the domain root while the
  site lives at `/PhyloRecViewer/`; the request 404'd and the registration's
  `.catch` swallowed it. The URL is now resolved from the app base, so the
  worker installs on both a root and a sub-path deploy.

**Changed**

- Removed `src/types/shims.d.ts`: svg2pdf.js ships its own `types.d.ts`, so the
  shim only masked the real types as `any`.
- Documentation aligned with the code: the Dependabot section became manual
  dependency updates (`.github/dependabot.yml` was removed on 2026-11-14),
  `TRAE Minimalist` became Radix tokens, the tsconfig project count was
  corrected, the removed `.phyloxml` extension and the moved-out dated UI
  review were dropped, and the NHX `TB2..TB9` reader-ceiling note was clarified.
- Removed dead exports (`branchPath`, `vLine`, `completeInternalNames`,
  `MIN_PNG_DPI`, `screenLegendRows`, `exportLegendRows`) and the internal
  review codes in comments.

### Published-site defect round (2026-11-17)

A round of fixes for defects found by black-box testing of the published
site. Each finding was re-checked against the running build before being
treated as real, so tester-side false positives are not encoded here.

**Fixed**

- **Collapsed clades could not be expanded**: the marker's own caption was
  drawn over its hit area and swallowed the click. The caption is now
  non-interactive, the marker has a generous hit target, and plain click,
  Alt/⌥/⌘-click and Enter/Space all toggle it.
- **Modals with no exit**: `Help → About` and the refresh "Restore last
  session?" prompt now close on Escape and on an outside click.
- **Tab hygiene**: re-opening a file that is already on a tab focuses that tab
  instead of stacking a duplicate; "New document" on an empty Untitled tab
  reuses it instead of adding a second identical tab.
- **Plain Newick** (no `[&&NHX:S=]`) was refused although the welcome page and
  the file picker advertise Newick. It now loads in a clearly labelled
  topology-only mode; partially annotated files keep the actionable error.
- **recPhyloXML dialect**: files that omit the `<phylogeny>` wrapper under
  `<spTree>` / `<recGeneTree>` are read instead of being reported as "no
  clades"; `.phyloxml` is no longer advertised as a supported extension.
- **Quoted names**: Newick labels wrapped in double quotes and NHX `S="…"`
  values are read correctly; negative branch lengths are reported.
- **Keyboard**: `Delete`, `←/→`, `Home`/`End` and `Esc` work regardless of which
  surface last held focus; `Ctrl/⌘+0` resets the zoom to 100%.
- **Feedback**: "Reduce crossings" reports the measured before → after crossing
  count (or says the layout is already optimal / the document has no transfers);
  `+ Nested level` / `+ Compare` confirm what they added.
- **Preferences**: "Clear autosave data" confirms, clears the snapshot and
  updates the status line; the event-type filter chips persist across reloads.
- **Presentation mode** hides the menu bar and requests fullscreen.
- **Offline**: a service worker caches the static build so a reload works
  offline; the species-tree picker validates its input immediately.
- **Accessibility / polish**: focus rings, switch `aria-checked`, rail button
  names, legend button state, minimap labelling, menu shortcut separators and
  print styles.

### UI design review round (2026-11-06)

A dedicated visual pass over the interface — headless-browser screenshots of
every major surface at 1440/1280/1024 window widths, light and dark themes,
both languages — with every finding traced back to its root cause and fixed.

**Added**

- **Nested-split orientation toggle** (`src/app/App.tsx`, `src/styles.css`):
  the ⇔/⇕ button lived only in the compare status bar, so the nested view had
  no reachable way to switch stacked/side-by-side even though the shared
  `rpv.split.orientation` preference supports both. A floating toggle now sits
  at the top-right of the nested split, reusing the existing strings.

**Fixed**

- **Compare status bar covered the bottom pane's interaction hints**
  (`src/app/App.tsx`, `src/styles.css`): the bar was an absolute overlay on top
  of the canvas-hint chip, with translucent text bleeding through both layers.
  It is now an in-flow sibling of the pane row (`.split-outer`), so the panes
  make room in both split orientations.
- **Split-pane titles hid under the floating toolbar** (`src/styles.css`):
  the centered `.pane-label` sat at the toolbar's own top band, so on narrower
  panes the title slid completely behind it. Titles now render below the
  toolbar with an ellipsis cap for long file names.
- **Export-menu labels truncated or center-clipped** (`src/styles.css`): the
  fixed 1fr chip grid clipped "Export PNG" to "Export…" on all four format
  buttons and cut long radio labels from both ends ("Screen 2× (192 DPI)" →
  "n 2×("). Chips are now content-sized and wrap (`flex-wrap`), so every
  format, DPI and background label reads in full.
- **Preferences buttons ellipsis-truncated** (`src/styles.css`): "Screen 2×
  (19…", "Use current vi…", "Clear autosav…", "Reset prefere…" now wrap to a
  second line instead, keeping the fixed track alignment.
- **Narrow-window panel policy** (`src/app/App.tsx`): the launch thresholds
  (1000/820) left both panels open at 1024×768, tripling up the legend, stats
  pill and hint chip on a ~470px canvas. Panels now close below 1180/920, the
  hint caps at 60% width and the legend scrolls beyond `calc(100% - 96px)`.
  The presentation-mode restore effect no longer runs on mount — it used to
  re-open both panels right after the narrow-viewport effect closed them.
- **Node inspector covered the sidebar** (`src/app/App.tsx`): the card is
  absolutely positioned bottom-left but rendered at the app root, so its
  anchor was the viewport. It now renders inside `.main` and docks to the
  canvas.
- **Minimap collided with the floating toolbar** (`src/styles.css`): on narrow
  canvases the toolbar's last buttons ran under the minimap; the minimap now
  sits below the toolbar band.
- **Presentation exit button sat on the menu bar** (`src/styles.css`): it now
  floats bottom-center, clear of Preferences/Help.
- **Shortcuts & interactions card rows duplicated themselves**
  (`src/app/HelpOverlay.tsx`): kbd chips contained whole sentences repeated
  verbatim in the label column, one row restated the mouse tip below, and the
  clear-selection row was labelled with Esc semantics. The gesture catalogue
  now pairs short gesture chips with distinct consequences.
- **Narrow-pane toolbar clipped its last buttons** (`src/styles.css`): the
  toolbar wraps and caps at the canvas width, and a container query hides the
  zoom-percentage readout below a 480px canvas so the bar keeps one row (the
  +/− buttons and keyboard zoom are unaffected).
- **Legend and canvas-hint collided on ~500px panes** (`src/styles.css`): when
  the legend is shown, `:has(.legend)` reserves its footprint so the hint chip
  never slides underneath it.
- **Sidebar control labels truncated** (`src/styles.css`): "Species branch
  thickn…" now wraps, matching the section-title wrapping policy.
- **Transfer-network tab mixed alignments** (`src/app/RightPanel.tsx`): the
  hint line was centred while the scope note under it was left-aligned; both
  are left-aligned notes now.
- **Tab context menu styling** (`src/styles.css`): square corners, a hardcoded
  shadow, gray hover and 12px text made it a second, off-system menu style
  next to the dropdowns; it now shares the dropdown treatment (radius,
  layered shadow, accent-weak hover, body-size text), verified in dark theme.

### Added

- **Stale-build chunk recovery** (`src/platform/preloadRecovery.ts`): a
  `vite:preloadError` listener reloads the page once per session when a
  lazily-imported chunk cannot be fetched, so a tab left open across a deploy
  lands back on one consistent build generation instead of degrading. Installed
  from the entry module rather than an inline `<script>`, because the desktop
  build's CSP allows no `script-src 'unsafe-inline'`.

### Changed

- **Located nodes get an outline, not just a pan** (`src/render/Scene.tsx`,
  `src/app/Canvas.tsx`): clicking a 匹配结果 row, a 定位第一处 finding or any
  other locate target now draws a bold ring on the node in the canvas, because
  dimming everything else left the located node unfindable. A background click
  clears it. The legend gained a key for it.
- **Empty-state hub** (`src/app/EmptyState.tsx`, `src/styles.css`): the sample
  choices and the action buttons are now equal-width, centered groups, and the
  open-a-file instructions were condensed into one line plus a compact
  three-step strip (the drag instruction used to appear twice).
- **Settings is a menu-bar destination** (`src/app/MenuBar.tsx`): 设置 sits
  beside 视图 instead of being buried at the bottom of its dropdown, and its
  option rows are one uniform grid.
- **Export menu layout** (`src/app/MenuBar.tsx`): formats, clipboard actions,
  DPI options and background choices are grouped into even chip rows instead of
  a mix of full-width menu rows and ragged inline controls.
- **Legend event key** (`src/app/Legend.tsx`): ten marks, laid out as two even
  rows of five in horizontal mode instead of a wrapped 6 + 4.
- **Every split pane carries the editing toolbar** (`src/app/Canvas.tsx`):
  undo, redo and the analysis-panel toggle are no longer restricted to the
  primary pane, so the lower level of a nested or compare view is not inert.
- The `all-events` bundled sample was removed from the catalog; its XML is kept
  as an inline test fixture so the every-event-type routing and glyph coverage
  is unchanged.
- **Bilingual copy aligned with the term table** (`src/i18n.ts`,
  `src/i18nDiagnostics.ts`, `docs/USER_MANUAL.md`, `docs/USER_MANUAL.zh-CN.md`):
  an audit of every interface string found the two locales drifting from
  `docs/GLOSSARY-UI.md` — 「数据健康」 beside the `Data checks` panel title,
  「丢失」 beside 「基因丢失」, "Species names" / "Gene names" beside "All
  labels", "By family" for a gene family — plus counts hedged as `key(s)`
  instead of declined, internal identifiers such as `timeSlice` echoed into
  user-visible English, and the `——` and ` — ` dash styles mixed in one
  catalogue. Counts that one locale spelled out and the other wrote as a digit
  (`已将 {n} 个文件合并为 1 个文档` beside "… into one document", "3-level"
  beside 「三层」) were unified, and the manuals now quote the copy the app
  actually renders. Each fix is enforced at the string: the text guards also
  cover the localiser's Chinese rule strings and the canonical English the
  parsers build, a new guard re-reads every sentence the manuals introduce as
  verbatim UI text against the copy the code holds, and every number a producer
  interpolates is checked for the same treatment in both locales — so a doc that
  drifts from a toast, or a rule that keeps a count in one language only, fails
  the suite. The six translated documents are now compared with each other —
  their headings, tables, code blocks, anchors and URLs must match, and so must
  every figure they state, a number one edition may spell out and the other
  write as a digit — which is the largest single class the audit found. A
  document that names another one's section also has to name a heading that
  exists. Working through those two rules corrected CONTRIBUTING's stale section
  name, the `TB2=`…`TB9=` range the manual credited the exporter with (only the
  reader had a ceiling, and that ceiling is now gone — see the entry below), an
  agreement score the English edition paraphrased where the Chinese one gave
  100%, and a missing pair of spaces around `=`. Two examples in
  `docs/STYLE-GUIDE-UI.md` were corrected to quote real shipped copy, and the
  language menu's own entries — 「中文」 and "English", names that must not move
  with the locale — went into the catalogue as `langNameZh` / `langNameEn` so
  that no Chinese literal is written in a component any more and the guard that
  used to excuse them has no exception left to abuse. The term table now marks
  its notation rows — `donor → recipient`, the `—` empty mark,
  `Confidence (0–1)` — as symbols rather than copy, so a sweep cannot report a
  dash rule or a banned alias where the row prescribes a sign, and
  `THIRD-PARTY-NOTICES.md` spells "license" and the English manual "color" the
  way the About panel, the README and the interface labels themselves do.
  A fixed class cannot silently reopen.

### Fixed

- **Every transfer arrival survives the NHX round trip** (`src/parser/nhx.ts`):
  the exporter numbers a node's arrivals `TB=`, `TB2=`, `TB3=` and onward with no
  ceiling, but the reader interpreted only `TB` plus `TB2=`…`TB9=`, so a node
  with ten arrivals modelled nine of them and listed the rest among the "tag
  keys this reader does not interpret". Any `TB<n>` is read now, in numeric
  order — `TB10` is the tenth arrival, not the second, which is why the tags are
  sorted by their number rather than as text. Four parser tests cover the count,
  the order, the round trip and the `TB1=` key the exporter never writes.
- **Native file dialogs follow the interface language** (`src/i18n.ts`,
  `src/platform/desktop.ts`, `src-tauri/src/lib.rs`): the open dialog's filter
  read "All supported trees" and the save dialog's fallback filter read "File"
  whatever the locale, because both were Rust string literals handed to the
  operating system by the shell. They are catalogue copy now (`filterAllTrees` /
  `filterAnyFile`), passed with each dialog request. The per-format names a save
  dialog offers — `recPhyloXML`, `NHX`, `PNG`, … — are format names, not copy,
  and stay.
- **The full-labels switch had gone missing** (`src/app/Sidebar.tsx`): the
  option, the canvas cap it lifts (`renderOptions.fullLabels`, `LABEL_MAX` in
  `src/render/Scene.tsx`) and its session round-trip all existed, but the
  Labels section had lost its row during a label-shortening edit, so a long
  accession name could only be read in full from the tooltip. It is back as
  「完整标签」 / "Full labels", and a render test now fails if the row
  disappears again.
- **Data-check rows printed a literal `\u2713`** (`src/app/RightPanel.tsx`):
  backslash escapes are a JavaScript string-literal feature and are not decoded
  in JSX text children, so the tick rendered as six characters. Same class of
  bug fixed for the `\u2026` overflow marker.
- **QC report CSV was header-only for a clean document**
  (`src/app/RightPanel.tsx`): the report emitted one row per *fired* issue, so
  a document that passes every check exported nothing. It now writes one row
  per check for every loaded reconciliation level (a new `tree` column), which
  also means the nested level is finally checked at all.
- **PDF export failed with "Failed to fetch dynamically imported module"**
  (`src/export/exporters.ts`): both PDF paths awaited the same lazily-fetched
  jsPDF chunk, so a chunk renamed by a later deploy made the vector->raster
  fallback reject on the identical missing file and the export died outright
  instead of degrading. jsPDF is now a static import (the raster fallback needs
  zero network requests, and no `jspdf` chunk is emitted at all) and the
  svg2pdf.js converter is fetched through a guarded loader that reports
  unavailability rather than throwing.
- **A duplication did not render as a branch point**
  (`src/layout/geneEmbed.ts`, `src/render/geometry.ts`): the two copies of a
  duplication only separated at the species fork below it — or at the tip
  baseline — so 对比示例 result B looked identical to result A despite calling
  both nodes duplications, and the nested sample's copies split at the leaves.
  The duplication node is now centered between its copies' lanes and each child
  edge diverges from the duplication glyph itself, while every point still
  stays inside its host species tube (the property the tube-routing fix
  `7f645f8` introduced is preserved).

## 0.2.0 (2026-11-10)

Released as GitHub release v0.2.0 and archived on Zenodo with version DOI
`10.5281/zenodo.24108315`.

A large review round: comparison, export, session/autosave and analysis
behaviour were reworked, and the documentation was brought back in step with
the code.

### Added

- **recPhyloXML export** (`src/export/recPhyloXmlExport.ts`): serializes a
  reconciliation back to recPhyloXML — species tree with branch lengths,
  gene-tree names, every event in schema order, multiple transferBack arrivals
  per node, timeSlice, confidence and gene branch lengths — a full event-fidelity
  round-trip pinned by round-trip tests. Exposed through the headless CLI
  (`npm run cli -- export --out <file>.recphyloxml`).
- **Headless CLI** (`npm run cli`, `scripts/cli.ts`): `stats` (CSV), `check`
  (JSON consistency report with meaningful exit codes) and `export`
  (SVG / interactive HTML / recPhyloXML / NHX), all rebuilt deterministically
  from a saved session file. Fully offline; no PNG (rasterization needs a
  browser canvas).
- **Three-dimensional comparison** (`src/analysis/compare.ts`): nodes are now
  compared on terminal event type, species mapping AND transfer
  donor/recipient, so a result that merely moves a gene to another species can
  no longer score a false 100%. Agreement % is computed against the union of
  comparable nodes; the compare status bar shows the species-mapping
  agreement, matched count and the only-in-A / only-in-B breakdown.
- **Link views**: a checkbox in the compare status bar keeps the two panes'
  zoom/pan in sync; unchecked, each pane navigates independently.
- **Split-orientation toggle** for nested/compare views: panes stack
  vertically by default; a ⇕/⇔ button switches to side-by-side and the choice
  is remembered.
- **Node inspector**: clicking a gene node (or a transfer arc) opens a detail
  card — species, family, donor/recipient, timeSlice, confidence/support,
  branch length, parent/children and the user annotation — with locate,
  annotate and copy-details actions.
- **Support values**: clade-level `<confidence>` elements (recPhyloXML), NHX
  `B=` tags and purely numeric internal Newick labels are read as statistical
  support; the "Support values" toggle shows event confidence and node/clade
  support; node tooltips carry timeSlice, confidence/support, branch length
  and every transfer arrival.
- **Session schema v2**: the compare pane's own mirror/collapse/colour state,
  per-node label renames (`labelOverridesById`), the `onlyMatches` flag and
  per-tab layout/style options are now stored. Files written by a newer app
  version are refused, as before.
- **Autosave hardening**: startup now **asks** "Restore last workspace? /
  Start blank" instead of silently restoring; `beforeunload` / `pagehide`
  flush prevents losing the last second of edits on a quick close; a snapshot
  that fails to restore is quarantined (kept and reported) instead of deleted.
- **Minimap keyboard support**: arrow keys pan the viewport, `Enter`/`Space`
  re-centres on the drawing; the minimap sits in the canvas's top-right
  corner.
- Input hardening: non-UTF-8 files (NUL bytes, mismatched XML declaration) are
  refused with a targeted message; recPhyloXML files declaring a DTD are
  refused (entity-expansion attack vector); a foreign XML namespace produces a
  warning.
- **Data health panel**: parser warnings (including the previously DISCARDED
  nested/compare layer warnings) are merged into the Checks tab with severity
  chips, click-to-locate on flagged nodes and a QC CSV export; the menu-bar
  warning badge became a keyboard-accessible button.
- **File menu restructured**: New workspace / Open… / Paste tree from
  clipboard / Load species tree (Newick)… / Close tab (`Ctrl+W`) / Save session
  as… / Open session…; Help menu gains an About dialog (version, citation,
  copy-diagnostics).
- **Export menu extended**: recPhyloXML item, NHX loss-disclosure dialog (with
  a one-click recPhyloXML alternative), Screen 2× / 300 / 600 / 1200 / custom
  DPI with an output-pixel estimate, transparent/white/theme background,
  Copy SVG / Copy PNG to the clipboard; exported PNGs now carry a pHYs chunk
  with their real DPI, and SVG/HTML/PDF carry a provenance metadata block.
- **Node/branch renames are per node**: renaming one of several same-named
  labels now offers "this node" (default) vs "all N same-named labels".
- **Presentation mode** (`P`): collapses both panels for a clean figure view;
  `Esc` exits.
- **Compare status bar**: one bottom bar replacing three overlapping overlays —
  agreement %, species agreement, matched / only-A / only-B counts, Link views,
  diff visibility and split-orientation toggles.
- **Paired diff table**: the Diff tab lists matched pairs with both sides'
  event/species/status, an only-differences filter and CSV export.
- **Search upgrades**: invalid regexes are reported inline instead of silently
  degrading to substring matching; a results list (click to locate + inspect);
  the search scope covers annotation text, transfer donor/recipient species,
  event types and time slices.
- **Dirty state rebuilt**: a per-document edit counter with a clean baseline —
  saving a session clears the dirty dot, restored documents start clean, and
  layout/style edits count as changes.
- **Keyboard & a11y**: species tubes are focusable (Enter mirrors), the
  interactive SVG uses role=group, roving tabindex survives viewport culling,
  menu items expose aria-checked, right-panel tabs get tab/tabpanel wiring,
  panel separators are keyboard-operable, error toasts use role=alert with a
  close button, and tables expose `scope`.
- **Desktop shell**: `.xml` / `.phyloxml` were removed from the default file
  associations (kept: `.recphyloxml` / `.recphylo` / `.nhx` / `.nwk` /
  `.newick`); the window title now names the open document.
- Tab bar: right-click menu (close / close others / close all / rename),
  drag-to-reorder, merged-document tooltip, and a working Delete-to-close.
- Batch rename shows a live match count and before→after previews before
  applying; "Reset all" is undoable; the first visit opens the layout controls.

### Changed

- **Default UI language is English** unless the system locale starts with
  `zh` (previously every non-English locale started Chinese).
- **Default PNG export DPI is 300** (was 600; the 600-floor forced every quick
  figure to be huge and pushed large drawings into the canvas-limit
  downgrade). The floor is now 72 (screen resolution).
- **NHX export dialect extended** (`src/export/newickExport.ts`): writes every
  transfer arrival (`TB=` for the first, then `TB2=`, `TB3=` and so on, with no
  upper limit; at the time of this release the reader stopped at nine arrivals —
  that ceiling was removed on 2026-11-13, see [Unreleased](#unreleased)),
  `TS=` timeSlice, `CN=` event confidence, `B=` node support and the branch
  length both as the standard Newick `:length` and a redundant `BL=` tag;
  `S=` species tags are inferred for internal nodes from their ancestors.
  recPhyloXML is the full event-fidelity round trip; NHX still loses the species tree
  itself, species branch lengths, gene-tree names and species never sampled by
  any gene tree.
- **Plain PhyloXML is (and stays) unsupported**: the app parses recPhyloXML
  content and NHX/Newick only. `.xml` / `.phyloxml` are treated as containers
  for recPhyloXML content; a `<phyloxml>` tree without a `<recPhylo>` root is
  refused with a "No <recPhylo> root element" error.
- **Statistics**: nodes are classified extant leaf / loss / internal (losses
  were previously folded into "internal") and listed tips-first, then losses,
  then internal events; the statistics CSV export uses stable English column
  names with a UTF-8 BOM and a provenance header, adds `transfer_arrivals`
  columns (separate from donor-side branchingOut/bifurcationOut), carries
  `donors` / `recipients` / `time_slice` / `confidence` / `branch_length` node
  columns, and reports unassigned nodes in an `(no species)` row.
- **Data checks grew from eleven to sixteen**: same-species transfers are
  reported under their own code; transfers into an ancestor species are
  flagged as errors; without timeSlice data the time-direction check reports
  "not assessable" instead of silently passing; new checks cover suspicious
  confidence scales (0–100 vs 0–1), negative/invalid branch lengths and
  vertical gene edges between unrelated clades.
- **Tab claim on open**: opening a file (drag & drop included) reuses the
  current tab only when it is blank or shows an *unmodified* bundled sample;
  a modified document always gets a new tab so existing work is kept.
- Multi-file merge: same-basename family names are disambiguated with a
  numbered suffix; species-tree topology mismatches between merged files are
  warned about in both directions (missing and extra branches).
- "Branch lengths" now explicitly affects the species tree only; "Align tips"
  flattens extant tips onto one baseline (overriding length-derived tip
  positions) — documented as a warning.
- Parser: `Infinity` branch lengths are treated as absent instead of poisoning
  layout coordinates; negative lengths are clamped to 0 for drawing.

### Fixed

- **First-launch freeze**: the onboarding tour's spotlight re-measurement ran
  in an infinite render loop the moment the tour was actually shown (the tour
  was opt-in before, which masked the bug; the new first-launch auto-show
  surfaced it). The step list is now stable across renders and the spotlight
  only commits when the measured rectangle changes.
- Loading a session from the File menu silently dropped every merged gene
  family, the search/filter criteria and the saved tab order; all restore
  paths (menu load and startup recovery) now share one code path and rebuild
  merged documents from their full `sourceFiles` list.
- Closing the window could lose the last second of edits (no unload flush
  existed).
- Compare agreement could reach 100% for results that only moved a gene to
  another species (event type was the only compared dimension).
- Minimap documentation: it sits in the top-right corner of the canvas, not
  bottom-left.

### Docs

- User manual (English and 中文) updated to v0.2.0: three-dimensional compare
  view and its status-bar breakdown, recPhyloXML/NHX export semantics, session
  schema v2 fields, autosave restore prompt, minimap position and keyboard
  support, support values, statistics/CSV format, sixteen data checks, format
  table (plain PhyloXML removed), default language, drag & drop tab claim, and
  a new "Known limitations" section.
- README (English and 中文) and `CITATION.cff` updated to v0.2.0
  (2026-11-10); this changelog created.

## 0.1.2 (2026-10-26)

Archived as GitHub release v0.1.2 and Zenodo version DOI
`10.5281/zenodo.23653805`.

- Maintenance release: gene edges are drawn along species tubes in segments;
  legend wording and horizontal-layout corrections.

## 0.1.1 (2026-10-08)

- Documentation and packaging release: project badges, GitHub Pages (web
  build) deployment. This version was never published as a GitHub or Zenodo
  release; use v0.1.2 instead.

## 0.1.0 (2026-09-29)

Archived as GitHub release v0.1.0 and Zenodo version DOI
`10.5281/zenodo.23053318` (record deposited 2026-09-30).

- Initial public release: recPhyloXML / NHX parsing, six-pass layout pipeline,
  nested and compare views, statistics, transfer network, consistency checks,
  SVG / PNG / PDF / HTML export, session save/load, bilingual UI.
