# PhyloRecViewer

[中文](./README.zh-CN.md) | **English**

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.23053317.svg)](https://doi.org/10.5281/zenodo.23053317)
[![CI](https://github.com/ZengZichao/PhyloRecViewer/actions/workflows/ci.yml/badge.svg)](https://github.com/ZengZichao/PhyloRecViewer/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![ORCID](https://img.shields.io/badge/ORCID-0000--0001--6553--970X-a6ce39?logo=orcid&logoColor=white)](https://orcid.org/0000-0001-6553-970X)

Beautiful, offline, interactive **recPhyloXML / NHX** phylogenetic-reconciliation viewer. Built with Tauri v2 (Rust + React 18 / TypeScript strict) with a deterministic, pure-style SVG renderer.

## Features

- **Format support**: recPhyloXML and NHX/Newick parsing (probed by content; unknown input falls back to recPhyloXML), multi-file merge. NHX import reconstructs the species tree from `S=` annotations — reliable for self-contained files, but horizontal transfers that are unmarked in the input cannot be distinguished, so prefer recPhyloXML for results that contain HGT
- **Visualization**: species + gene-tree reconciliation drawing, four orientations, tidy/rectangular layouts
- **Nested view**: 3-level nesting (gene → symbiont → host), plus a compare view whose panes stack vertically by default with a side-by-side toggle
- **Analysis**: search / filter / statistics / data checks, transfer network
- **Export**: SVG / PNG / PDF / interactive HTML / NHX; session save & restore with session-wide autosave across all open tabs. The headless CLI additionally exports **recPhyloXML** — the re-readable, full-event-fidelity round-trip (clade support elements are parsed but not re-emitted, so it is not byte-for-byte). NHX is an extended dialect: it carries every transfer arrival's donor and recipient, together with terminal-event time slices and confidences, node support and gene branch lengths. Time slices and confidences attached to a transfer arrival itself are **not** written, and the species tree, species branch lengths, gene-tree names and species never sampled by any gene tree are lost, so NHX re-opens here without losing events but is not a general exchange format
- **Platform**: bilingual (中文 / English), light & dark themes; runs fully offline
- **Open source**: MIT license; installers for macOS, Windows, and Linux

## Installation

### Web (no installation)

The app also runs directly in the browser at
**<https://zengzichao.github.io/PhyloRecViewer/>** — open or drag & drop a
`.recphyloxml` / `.nhx` / `.nwk` file and everything (parsing, layout, render,
export) happens locally in your browser; no file ever leaves your machine. The
web build is redeployed by the `pages.yml` workflow on every push to `main`.
Native-only features (OS file association, "Open with") are unavailable there.

### Pre-built binaries

Download the latest release from [GitHub Releases](https://github.com/ZengZichao/PhyloRecViewer/releases).

| Platform | File |
|---|---|
| macOS (Apple Silicon & Intel) | `PhyloRecViewer_<version>_universal.dmg` |
| Windows | `PhyloRecViewer_<version>_x64-setup.exe` |
| Linux (Debian/Ubuntu) | `PhyloRecViewer_<version>_amd64.deb` |
| Linux (portable) | `PhyloRecViewer_<version>_amd64.AppImage` |

Installers are produced by the `release.yml` workflow on each `v*` tag and are
**not** code-signed or notarized: on macOS allow the app once via right-click →
Open, and `chmod +x` the `.AppImage`. See [SECURITY.md](./SECURITY.md) for the
threat model this implies.

### Build from source

```bash
# Prerequisites: Node.js 20+, npm 9+, Rust 1.77+ (desktop build only), and
# on Linux WebKitGTK 4.1+ to run the desktop build
git clone <repository URL>
cd PhyloRecViewer
npm ci                # or npm install (keeps package-lock.json in sync)
npm run build         # production web build -> dist/
npm run tauri build   # native desktop bundle
```

For development:

```bash
npm run dev           # web dev server (Vite, http://localhost:5173)
npm run tauri dev     # desktop (Tauri) dev
npm run preview       # serve the built dist/ over http:// (the bundle uses
                      # ES-module scripts, so opening dist/index.html from the
                      # filesystem is blocked by CORS)
npm run typecheck     # tsc -b
npm run lint          # eslint . --max-warnings 0
npm test              # vitest
npm run coverage      # vitest with a coverage report
npm run check:tracked # every imported file is committed (see CONTRIBUTING.md)
npm run cli           # headless export from a saved session (.rpvsession.json):
                      # stats CSV, checks JSON, SVG / HTML / recPhyloXML / NHX
```

`npm run measure` exercises the real parser → layout → renderer path and writes
benchmark CSVs into `_build/` (git-ignored). CI runs it on Linux so the script
cannot rot silently. The frozen benchmark tables the manuscript cites are under
`data/`; `scripts/aggregate-measurements.py` merges repeated runs into that
directory (or into `_build/aggregates/` for a non-destructive replay).

## Usage

1. Launch PhyloRecViewer.
2. Open a `.recphyloxml` / `.recphylo` / `.xml` file (the app reads
   **recPhyloXML content**; plain PhyloXML trees without a `<recPhylo>` root are
   not reconciliations and are refused) or a `.nhx` / `.nwk` / `.newick` gene
   tree via **File → Open file**, drag & drop, or OS file association.
3. Use the left panel to adjust layout, style, and labels.
4. Use the right panel for search, statistics, transfer network, and data checks.
5. Export to SVG / PNG / PDF / HTML via the **Export** menu.

See the [full user manual (English)](./docs/USER_MANUAL.md) or [详细使用手册 (中文)](./docs/USER_MANUAL.zh-CN.md) for detailed instructions.

## Documentation & community

Every user-facing document ships in English and in Chinese. The English file is
the primary one; the `.zh-CN.md` file is its translation and is kept in step
with it. Editorial notes under `docs/` (UI glossary, style guide) are
maintainer-facing and currently Chinese-only.

- [User manual](./docs/USER_MANUAL.md) · [使用手册](./docs/USER_MANUAL.zh-CN.md)
- [Contributing guide](./CONTRIBUTING.md) · [贡献指南](./CONTRIBUTING.zh-CN.md) — toolchain, checks, release process
- [Security policy](./SECURITY.md) · [安全策略](./SECURITY.zh-CN.md)
- [Code of conduct](./CODE_OF_CONDUCT.md) · [行为准则](./CODE_OF_CONDUCT.zh-CN.md)

## Architecture

```
src/
├── model/      # Normalized data model
├── parser/     # recPhyloXML + NHX parsers
├── layout/     # Six-pass layout pipeline
├── analysis/   # Statistics, comparison, validation
├── render/     # Pure SVG renderer
├── export/     # SVG/PNG/PDF/HTML/recPhyloXML/NHX export
├── state/      # Zustand store, undo/redo
├── app/        # React components
├── samples/    # Bundled sample reconciliations
└── platform/   # Tauri desktop integration
```

## Citation

If you use PhyloRecViewer in your research, please cite the current release:

> Zeng, Z., & Wang, Y. (2026). *PhyloRecViewer* (v0.3.1) [Computer software]. Zenodo. https://doi.org/10.5281/zenodo.25011750

v0.3.1 was released on 2026-12-09; `10.5281/zenodo.25011750` is its immutable
**version** DOI. The archive's **concept** DOI,
https://doi.org/10.5281/zenodo.23053317, always resolves to the newest archived
version. Earlier version DOIs are v0.3.0 = `10.5281/zenodo.25008969`,
v0.2.0 = `10.5281/zenodo.24108315`, v0.1.2 = `10.5281/zenodo.23653805` and
v0.1.0 = `10.5281/zenodo.23053318`; there is no archived v0.1.1 release.

The machine-readable form is [CITATION.cff](./CITATION.cff).

## License

MIT — see [LICENSE](./LICENSE).

