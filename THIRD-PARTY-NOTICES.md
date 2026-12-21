# Third-party notices

[中文](./THIRD-PARTY-NOTICES.zh-CN.md) | **English**

What this file covers, and what the MIT [LICENSE](./LICENSE) does *not* cover:

1. one third-party **data** file that is redistributed inside the source archive,
   whose upstream repository declares no license (§1);
2. the third-party **code** the application links, and why "released under the MIT
   license" is not a complete description of an installer (§2);
3. the bundled data that is the authors' own, so it is visibly not at issue (§3);
4. the open items that affect redistribution (§4).

Everything below is reproducible with the commands given. Hashes and byte sizes are
quoted rather than asserted: they are the anchor anyone can re-check without asking
anyone's permission.

---

## 1. `src/parser/__fixtures__/9999.nhx.xml` — third-party demonstration data, permission pending

### 1.1 What it is, and why the repository carries it

A real NHX/PhyloXML reconciliation for 63 extant species, produced by NOTUNG. The
application uses it twice: as a parser/analysis test fixture, and as the reference
case for the statistics card (the card's numbers are this file's `computeStats()`
output). It is the only non-author-made
**data** file we have identified in the source tree, and it is the reason this file
exists. One provenance question stays open and is the authors' to close: the icon set
in `src-tauri/icons/` entered the repository together with the initial Tauri
scaffold, so nothing in the history distinguishes author-made artwork from the
scaffold's placeholder icons; if they are the scaffold defaults, their own license
terms apply and belong in this file too.

### 1.2 Provenance, with anchors a third party can fix

| Item | Value |
|---|---|
| Upstream repository | <https://github.com/WandrilleD/recPhyloXML> (Duchemin et al. 2018, the recPhyloXML project) |
| Upstream path | `testFiles/9999.nhx.xml` |
| Upstream commit anchor (default branch `master` HEAD) | `8c6b2849e219923b9e5da21df4483466724b09c2` — authored 2021-01-08T08:27:44Z, *"python converter from NOTUNG to xml : proper handling of events following a transferBack"*; repository `pushed_at` 2021-01-08T08:28:09Z |
| Upstream git blob id | `93e85800837ccd02277421090efc668110e629fb` |
| Upstream file | **22,307 bytes**, SHA-256 `972579ea48696152c8b0d2ca7b49ab0c707bbef73b9924b8271b1051fe2063a8` |
| Copy deposited here | **22,321 bytes**, SHA-256 `fd7ebfc5190268d45cda867440c31d4ca6fdd8f40d672cb186f8d0d8d9ecde34` |
| Copied / last touched in this repository | 2026-09-25 |
| Re-verified against the GitHub API | 2026-10-08 (blob id, size and commit anchor unchanged; upstream has had no commit since 2021-01-08) |

Re-check the anchors yourself (read-only, no credentials needed beyond a public API
request):

```bash
shasum -a 256 src/parser/__fixtures__/9999.nhx.xml            # fd7ebfc5…de34, 22,321 B
git hash-object src/parser/__fixtures__/9999.nhx.xml          # ≠ upstream blob: one edit, see 1.3
gh api repos/WandrilleD/recPhyloXML/contents/testFiles/9999.nhx.xml \
   --jq '{sha, size}'                                        # 93e85800…, 22307
gh api repos/WandrilleD/recPhyloXML/branches/master \
   --jq '.commit.sha, .commit.commit.author.date'             # 8c6b2849…, 2021-01-08T08:27:44Z
gh api repos/WandrilleD/recPhyloXML --jq .license             # null  → see 1.4
```

Content facts of the deposited copy, recomputed with `xml.etree.ElementTree`: 125
species clades of which 63 are species leaves; one `<recGeneTree>` (one gene
family); 23 gene nodes of which 12 are leaves; recorded events: 7 `speciation`, 4
`duplication`, 6 `loss`, 6 `leaf`, and no transfer event — a duplication/loss-only
reconciliation.

### 1.3 The single modification: 14 bytes, and why

The deposited copy differs from upstream in exactly one line, on the `<phylogeny>`
element that opens the species tree:

```diff
     <recPhylo>
       <spTree>
-        <phylogeny>
+        <phylogeny rooted="true">
```

`diff` reports one changed line (`grep -c '^[<>]'` → 2, i.e. one removed and one
added); nothing else in the file differs. The arithmetic of the size difference is
one leading space plus the 13 bytes `rooted="true"`:
`22,307 + 14 = 22,321`.

Why the edit is needed: the file has **two** `<phylogeny>` elements — the species
tree under `<spTree>` and the gene tree under `<recGeneTree>` — and upstream already
carries `rooted="true"` on the gene-tree one but not on the species-tree one. Both
schemas declare the attribute mandatory
(`xsd/recSpeciesTreeXML.xsd:47` and `xsd/recGeneTreeXML.xsd:46`,
`<xsd:attribute name="rooted" type="xsd:boolean" use="required"/>`, with the comment
that a species tree associated with a reconciled tree is always rooted), so the
untouched upstream file is not schema-valid and the application's own data checks
would reject the very file used to demonstrate them. The added attribute states a
fact about the data that the upstream author's own gene-tree element already states;
it changes no topology, no name, no annotation and no event.

The deposited copy is deliberately **not** annotated in place: its byte size and
SHA-256 are quoted in the provenance table above, so adding a header comment to the
XML would break the numbers anyone re-checking them relies on. Provenance therefore
lives here.

### 1.4 License status, and the two ways it will be closed out

* The upstream repository **declares no license at all**: the GitHub API returns
  `license: null`, and the repository root at the commit above contains
  `README.md cpp python python3 recPhyloXML-Bioinformatics.pdf testFiles xsd` —
  no `LICENSE`, `COPYING` or equivalent. The recPhyloXML article and the project
  pages distribute these test files, but distributing them is not the same as
  licensing their redistribution.
* **Permission is being requested** from the rights holders (Wandrille Duchemin and
  the recPhyloXML project authors) for redistribution of this file under the MIT
  license of this repository, with attribution. Until that permission is on file,
  this repository's MIT license does not cover §1's
  file, and any statement that *all* material in this repository is freely
  available under a license would overstate the position. This file is the place
  that gap is recorded.
* **Fallback plan**, if permission is not granted: replace the fixture with a
  license-clear equivalent — either a synthetic NHX/PhyloXML reconciliation generated
  by the authors (the recipe already exists in `scripts/measure.ts`, which emits
  deterministic synthetic reconciliations from a fixed seed), or a file from a
  source that does declare a data license. The replacement must preserve the
  quantities recorded in §1.2 (63 species leaves, 125 species
  clades, one gene family, 23 gene nodes, 12 gene leaves, no transfer events) and
  reproduce the statistics card, and the new size, SHA-256 and provenance
  would then replace §1.2 here.
* **One thing the fallback cannot undo**: the version DOI
  `10.5281/zenodo.23053318` archives the v0.1.0 deposit, and that
  immutable snapshot already contains this 22,321-byte copy. A replacement can only
  appear in a *later* version under the concept DOI `10.5281/zenodo.23053317`; the
  archived v0.1.0 deposit cannot be amended.

---

## 2. Third-party code, and what an installer is made of

The application's own code is written under the MIT license, but a built binary is
not only this repository's code: it statically links a dependency tree whose
license is Apache-2.0 or ISC in several places. "Released under the MIT license"
therefore describes the *source*, not the contents of a `.dmg` / `.msi` / `.AppImage`.

The runtime tree that ships, counted from the committed `package-lock.json` with
`npm ls --prod --all --parseable`, is **56 packages**. The direct dependencies, read
out of the installed tree at the versions the lockfile resolves to:

| Package | Resolved version | License |
|---|---|---|
| `react`, `react-dom` | 18.3.1 | MIT |
| `zustand` | 4.5.7 | MIT |
| `fast-xml-parser` (and its `strnum`) | 5.12.1 | MIT |
| `jspdf` | 4.2.1 | MIT |
| `svg2pdf.js` | 2.9.0 | MIT |
| `d3-selection`, `d3-zoom` (and the `d3-*` closure) | 3.0.0 | ISC; one leaf, `d3-ease`, BSD-3-Clause |
| `@tauri-apps/api` | 2.11.1 | Apache-2.0 OR MIT |

Two packages in that closure carry a **dual** license, and the option taken is
recorded here rather than left to the reader:

* `dompurify@3.5.1` (via `jspdf`) — `(MPL-2.0 OR Apache-2.0)`, taken under the
  **Apache-2.0** option, so no MPL file-level terms attach to the bundle;
* `rgbcolor@1.0.1` (via `canvg` ← `jspdf`) — `MIT OR SEE LICENSE IN FEEL-FREE.md`,
  taken under the **MIT** option.

The rest of the closure is MIT, with `pako@2.2.0` under `MIT AND Zlib` (both terms
permissive). Scanning the license field of every installed
`package.json` (329 packages, `npm ls --all --parseable`) turns up **no
GPL / AGPL / LGPL / SSPL / EPL / CPOL / non-commercial term**; the two terms worth
naming are build-time only and never enter the bundle — `caniuse-lite@1.0.30001806`
(CC-BY-4.0, via `browserslist`) and `argparse@2.0.1` (Python-2.0, via `js-yaml`). Re-run either
scan with:

```bash
npm ls --prod --all --parseable | sed 's#.*/node_modules/##' | sort -u   # the shipped closure
npx --yes license-checker --production --summary                          # same, with license strings
```

**Rust side, verified 2026-12-21.** Running `cargo metadata --locked --offline`
against `src-tauri/Cargo.lock` resolves 433 packages: the workspace crate
`phylorecviewer 0.4.0` (MIT) plus **432 registry crates**, all of which carry a
non-empty `license` field in their crates.io metadata. Of those 432 crates, 425
use permissive MIT / Apache-2.0 / BSD / ISC / Zlib / Unicode-3.0 / Unlicense /
0BSD / CC0-1.0 terms, and 2 (`r-efi` 5.3.0 and 6.0.0) offer
`MIT OR Apache-2.0 OR LGPL-2.1-or-later`; for both `r-efi` entries the MIT /
Apache-2.0 option is taken, so the LGPL alternative does not apply. The remaining
5 crates — `cssparser 0.36.0`, `cssparser-macros 0.6.1`, `dtoa-short 0.3.5`,
`option-ext 0.2.0` and `selectors 0.36.1` — are **MPL-2.0**, a file-level weak
copyleft license: if binaries are redistributed, the source for those files must
remain available under MPL-2.0 and the license text must be included. No
GPL-only, AGPL, LGPL-only, SSPL, EPL or non-commercial term appears in the Rust
closure. The complete crate-by-crate inventory (name, version, license and
repository URL for all 432 registry crates) is in
[`THIRD-PARTY-NOTICES-RUST.csv`](./THIRD-PARTY-NOTICES-RUST.csv); regenerate it
with `cargo metadata --locked --format-version 1` and the same field extraction.
The lockfile itself records no license text, so this inventory is metadata, not a
substitute for shipping the required license files alongside a binary.

On Linux the desktop bundle also links the system WebKitGTK / GTK / GLib stack.
Those are the distribution's own packages (GNU LGPL and BSD/MIT-style terms), are
not redistributed by this repository, and are why the documented Linux prerequisite
is "WebKitGTK 4.1+" rather than a bundled runtime.

---

## 3. Bundled data that is the authors' own

No third-party claim attaches to any of these; they are written by the authors and
are covered by the MIT license with the rest of the repository:

* the five demonstration reconciliations in `src/samples/`
  (`showcase`, the two `nested-*` levels of the 3-level demo, and the
  `compare-tool-a` / `compare-tool-b` pair);
* `src/parser/__fixtures__/conformant-minimal.recphyloxml` (2,380 bytes), whose own
  header comment records that it is a hand-written minimal schema-conformant
  document pinning how the parser reads the conformant dialect.

---

## 4. Open items

| # | Item | Status | Where it is tracked |
|---|---|---|---|
| 1 | Written permission to redistribute `9999.nhx.xml` (§1.4) | requested, not yet on file | this file |
| 2 | Replace the fixture with a license-clear equivalent if permission is refused | plan recorded, not started | §1.4 |

*Last reviewed 2026-12-21.*
