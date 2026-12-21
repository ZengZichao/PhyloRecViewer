# PhyloRecViewer

**English** | [中文](./README.zh-CN.md) | [Documentation index](./docs/README.md)

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.23053317.svg)](https://doi.org/10.5281/zenodo.23053317)
[![CI](https://github.com/ZengZichao/PhyloRecViewer/actions/workflows/ci.yml/badge.svg)](https://github.com/ZengZichao/PhyloRecViewer/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![ORCID](https://img.shields.io/badge/ORCID-0000--0001--6553--970X-a6ce39?logo=orcid&logoColor=white)](https://orcid.org/0000-0001-6553-970X)

An offline, interactive viewer for **recPhyloXML** and **NHX** gene–species reconciliations. Built with Tauri v2 (Rust + React 18 / TypeScript) and a deterministic SVG renderer.

## Features

- **Format support**: recPhyloXML and NHX/Newick input, detected from file content and extension; multi-file merge into one shared species tree. NHX import reconstructs the species tree from `S=` annotations — reliable for self-contained files, but horizontal transfers that are unmarked in the input cannot be distinguished, so prefer recPhyloXML for results that contain HGT.
- **Visualization**: reconciled species and gene trees, four orientations, compact contour layout, and optional branch-length scaling for the species tree.
- **Views**: 3-level nesting (gene → symbiont → host) and a comparison view for two reconciliations, with stacked panes by default and a side-by-side toggle.
- **Analysis**: search and filtering, reconciliation statistics, a transfer network, and structural data checks.
- **Export and sessions**: PNG, SVG, PDF, interactive HTML, re-readable **recPhyloXML**, and NHX from the Export menu; session save/restore with autosave across all open tabs. The headless CLI operates on saved sessions and exports SVG / HTML / recPhyloXML / NHX plus CSV statistics and JSON checks — see the [CLI reference](./docs/CLI.md). NHX is an extended dialect, not a general exchange format; its exact coverage is documented in the [user manual](./docs/USER_MANUAL.md#92-data).
- **Platform**: bilingual interface (中文 / English), light and dark themes, and fully offline operation.
- **Open source**: MIT licence; installers for macOS, Windows, and Linux.

## Installation

### Web (no installation)

The app also runs directly in the browser at **<https://zengzichao.github.io/PhyloRecViewer/>**. Open or drop a `.recphyloxml` / `.nhx` / `.nwk` file — parsing, layout, rendering, and export all happen locally in the browser; files never leave the machine. The browser build is rebuilt and published automatically from the source. Native-only features (OS file associations and "Open with") are unavailable there.

### Pre-built binaries

Download the latest release from [GitHub Releases](https://github.com/ZengZichao/PhyloRecViewer/releases).

| Platform | File |
|---|---|
| macOS (Apple Silicon & Intel) | `PhyloRecViewer_<version>_universal.dmg` |
| Windows | `PhyloRecViewer_<version>_x64-setup.exe` |
| Linux (Debian/Ubuntu) | `PhyloRecViewer_<version>_amd64.deb` |
| Linux (portable) | `PhyloRecViewer_<version>_amd64.AppImage` |

Installers are built automatically for each tagged release and are **not** code-signed or notarized: on macOS allow the app once via right-click → Open, and `chmod +x` the `.AppImage`. See [SECURITY.md](./SECURITY.md) for the threat model this implies.

### Build from source

Prerequisites: Node.js 20+, npm 9+, Rust 1.77+ for the desktop build (and WebKitGTK 4.1+ on Linux).

```bash
git clone https://github.com/ZengZichao/PhyloRecViewer.git
cd PhyloRecViewer
npm ci                # install the locked dependency set
npm run build         # production web build -> dist/
npm run tauri build   # native desktop app
```

For development:

```bash
npm run dev           # web dev server (Vite, http://localhost:5173)
npm run tauri dev     # desktop (Tauri) dev
npm run preview       # serve dist/ over http://localhost:4173
npm run typecheck     # tsc -b
npm run lint          # eslint . --max-warnings 0
npm test              # vitest
npm run coverage      # tests plus a coverage report
npm run check:tracked # verify every relative import and documentation link resolves
npm run cli -- --help # headless CLI: stats / checks / SVG / HTML / recPhyloXML / NHX
```

`npm run measure` runs the parse → layout → render pipeline and writes timing tables into `_build/` (git-ignored). CI runs it on Linux so the path stays exercised. Frozen benchmark tables are stored under `data/` with their provenance and reproduction commands in [data/README.md](./data/README.md); `scripts/aggregate-measurements.py` folds repeated runs into that directory, or into `_build/aggregates/` for a trial run that leaves the stored tables untouched.

## Usage

1. Launch PhyloRecViewer.
2. Open a `.recphyloxml` / `.recphylo` / `.xml` file — these must contain **recPhyloXML** content with a `<recPhylo>` root; plain PhyloXML trees are rejected — or a `.nhx` / `.nwk` / `.newick` gene tree via **File → Open file**, drag & drop, or OS file association.
3. Use the left panel to adjust layout, style, and labels.
4. Use the right panel for search, statistics, the transfer network, and data checks.
5. Use the **Export** menu for PNG / SVG / PDF / HTML images or re-readable recPhyloXML / NHX data.

See the [full user manual](./docs/USER_MANUAL.md) for detailed instructions, keyboard shortcuts, format notes, and troubleshooting.

## Documentation

The [documentation index](./docs/README.md) lists every guide, its audience, and its maintenance rules. User and contributor guides ship as English/Chinese pairs; release notes, the licence text, and machine-readable metadata stay single-language as noted there.

- [User manual](./docs/USER_MANUAL.md) · [使用手册](./docs/USER_MANUAL.zh-CN.md)
- [CLI reference](./docs/CLI.md) · [命令行参考](./docs/CLI.zh-CN.md)
- [Contributing guide](./CONTRIBUTING.md) · [贡献指南](./CONTRIBUTING.zh-CN.md) — tools, checks, benchmarks, and release process
- [Security policy](./SECURITY.md) · [安全策略](./SECURITY.zh-CN.md)
- [Code of conduct](./CODE_OF_CONDUCT.md) · [行为准则](./CODE_OF_CONDUCT.zh-CN.md)
- [Changelog](./CHANGELOG.md)
- [Third-party notices](./THIRD-PARTY-NOTICES.md) · [第三方声明](./THIRD-PARTY-NOTICES.zh-CN.md)

Maintainer-facing UI copy references live in [docs/GLOSSARY-UI.md](./docs/GLOSSARY-UI.md) and [docs/STYLE-GUIDE-UI.md](./docs/STYLE-GUIDE-UI.md) (Chinese only).

## Architecture

```
src/
├── model/      # Normalized reconciliation model
├── parser/     # recPhyloXML + NHX parsers
├── layout/     # Six-pass layout pipeline
├── analysis/   # Statistics, comparison, validation
├── render/     # Pure SVG renderer
├── export/     # SVG/PNG/PDF/HTML/recPhyloXML/NHX export
├── state/      # Zustand store, autosave, undo/redo
├── app/        # React components
├── samples/    # Bundled sample reconciliations
└── platform/   # Tauri desktop integration
```

## Citation

If you use PhyloRecViewer in your research, please cite the current release:

> Zeng, Z., & Wang, Y. (2026). *PhyloRecViewer* (v0.4.0) [Computer software]. Zenodo. https://doi.org/10.5281/zenodo.25437689

**Current release**

- **v0.4.0** — released on 2026-12-20.
- **Version DOI** (permanently tied to v0.4.0): `10.5281/zenodo.25437689`.
- **Concept DOI** (always opens the newest archived version): https://doi.org/10.5281/zenodo.23053317.

**Earlier versions**

| Version | DOI |
|---|---|
| v0.3.1 | `10.5281/zenodo.25011750` |
| v0.3.0 | `10.5281/zenodo.25008969` |
| v0.2.0 | `10.5281/zenodo.24108315` |
| v0.1.2 | `10.5281/zenodo.23653805` |
| v0.1.0 | `10.5281/zenodo.23053318` |

There is no archived v0.1.1 release.

A machine-readable record for reference managers is in [CITATION.cff](./CITATION.cff).

## License

MIT — see [LICENSE](./LICENSE).