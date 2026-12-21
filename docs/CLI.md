# PhyloRecViewer CLI reference

**English** | [中文](./CLI.zh-CN.md)

> **Applicable version:** v0.4.0
> **Entry point:** `npm run cli -- <command> [options]`
> **Source:** `scripts/cli.ts`

The CLI is a headless, offline companion to the desktop and browser applications. It reads a saved `.rpvsession.json` file and produces reproducible statistics, consistency reports, or exports without opening a window. It does not write to the session file and makes no network requests.

## Requirements and invocation

The CLI runs from the repository root using the project's installed dependencies:

```bash
npm ci
npm run cli -- --help
```

Node.js 20+ and npm 9+ are required; see the [contributing guide](../CONTRIBUTING.md#prerequisites) for the full toolchain. The command is a thin wrapper around `tsx --tsconfig tsconfig.scripts.json scripts/cli.ts`.

## Commands

### `stats` — reconciliation statistics as CSV

```bash
npm run cli -- stats --session example.rpvsession.json
npm run cli -- stats --session example.rpvsession.json --out example-stats.csv
```

Writes the reconciliation statistics CSV to `--out`, or to standard output when `--out` is omitted. The CSV includes a provenance header (source file, app version, generation timestamp) and stable English column names for families, transfer matrix, species, and nodes.

### `check` — consistency checks as JSON

```bash
npm run cli -- check --session example.rpvsession.json
npm run cli -- check --session example.rpvsession.json --out example-checks.json
```

Runs the same structural consistency checks as the application's Data checks panel and collects parser warnings into a JSON report. The report contains the input name, parser `warnings`, and `issues` (code, level, count, examples, node ids).

Exit code is **1** when any error-level issue or any parser warning is present, **0** when the report is clean. A short count summary is printed to standard error; the JSON report goes to `--out` or standard output.

### `export` — rebuild and export the active document

```bash
npm run cli -- export --session example.rpvsession.json --out example.svg
npm run cli -- export --session example.rpvsession.json --out example.html
npm run cli -- export --session example.rpvsession.json --out example.recphyloxml
npm run cli -- export --session example.rpvsession.json --out example.nhx
```

`--out` is required. The output format is selected from the filename extension (case-insensitive):

| Extension | Output |
|---|---|
| `.svg` | Standalone SVG drawing with a `<metadata>` provenance block (app version, source file, generation time, layout options) |
| `.html` | Self-contained interactive HTML page with pan and zoom |
| `.recphyloxml` | Re-readable recPhyloXML export of the reconciliation |
| `.nhx` | NHX export using this application's extended event dialect |

The CLI reuses the active document, view options, and theme saved in the session file. It exports **only the active document**: inactive tabs and nested/compare panes are not included. For the exact recPhyloXML and NHX field coverage and lossy cases, see the [user manual](./USER_MANUAL.md#92-data) and [known limitations](./USER_MANUAL.md#18-known-limitations).

## Options and exit codes

| Option | Meaning |
|---|---|
| `--session <file>` | Session file to read; required by every command |
| `--out <file>` | Output path; optional for `stats` and `check`, required for `export` |
| `--help` | Print usage and exit |

| Exit code | Meaning |
|---:|---|
| `0` | Command completed successfully; for `check`, no error-level issue or parser warning |
| `1` | `check` found an error-level issue or parser warning, or a runtime error occurred |
| `2` | Usage error (unknown command/option, missing required option, unsupported export extension) |

## What the CLI does not do

- It cannot export PNG (rasterisation requires the browser canvas) or PDF through the command line; use the application's **Export** menu for those formats.
- It does not read raw `.recphyloxml` / `.nhx` files directly; first open the file in the application and save a session with **File → Save session as…**.
- It does not operate on more than one session per invocation.

## Related documentation

- [User manual — Exporting](./USER_MANUAL.md#9-exporting)
- [User manual — Known limitations](./USER_MANUAL.md#18-known-limitations)
- [Contributing guide — Benchmark script](../CONTRIBUTING.md#benchmark-script)
- [Security policy](../SECURITY.md)