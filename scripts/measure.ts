/**
 * Benchmark measurements for the bundled and synthetic datasets.
 *
 * Run from the project root:  npm run measure
 *
 * 1. Reports species / gene-node counts of the bundled datasets using the
 *    application's own parser (single source of truth for the node counts the
 *    documentation quotes).
 * 2. Benches parse / layout / full-scene SVG serialization on the bundled
 *    datasets and on deterministically generated synthetic reconciliations of
 *    increasing size (median [IQR] of 5 runs after one warm-up), writing
 *    _build/benchmarks-datasets.csv and _build/benchmarks.csv.
 *
 * This script emits data only. Anything that turns those numbers into figures
 * for release lives outside the repository.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { parseReconciliation } from "../src/parser/formats";
import { layout } from "../src/layout";
import { Scene } from "../src/render/Scene";
import { lightTheme } from "../src/render/theme";
import { defaultRenderOptions } from "../src/render/options";
import { computeStats } from "../src/analysis/stats";
import { checkConsistency } from "../src/analysis/validate";
import type { Reconciliation } from "../src/model/types";
import { makeRecPhyloxml } from "./synthetic";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const OUT = resolve(ROOT, "_build");
mkdirSync(OUT, { recursive: true });

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

interface Timing {
  parse: number;
  layout: number;
  svg: number;
}

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function summarize(samples: Timing[]): string {
  const pick = (k: keyof Timing): number[] =>
    samples.map((s) => s[k]).sort((a, b) => a - b);
  const fmt = (k: keyof Timing): string => {
    const v = pick(k);
    const med = quantile(v, 0.5);
    const q1 = quantile(v, 0.25);
    const q3 = quantile(v, 0.75);
    return `${med.toFixed(1)} [${q1.toFixed(1)}–${q3.toFixed(1)}]`;
  };
  return `parse ${fmt("parse")} | layout ${fmt("layout")} | svg ${fmt("svg")}`;
}

function bench(label: string, text: string, runs = 5): Timing[] {
  const samples: Timing[] = [];
  for (let i = 0; i <= runs; i++) {
    const t0 = performance.now();
    const recon = parseReconciliation(text, label);
    const t1 = performance.now();
    const res = layout(recon);
    const t2 = performance.now();
    renderToStaticMarkup(
      createElement(Scene, {
        result: res,
        theme: lightTheme,
        options: defaultRenderOptions,
        highlight: null,
        interactive: false,
        detail: "full",
        showBackground: true,
      }),
    );
    const t3 = performance.now();
    if (i > 0) samples.push({ parse: t1 - t0, layout: t2 - t1, svg: t3 - t2 });
  }
  console.log(
    `${label.padEnd(28)} ${summarize(samples)}  (${runs} runs + warm-up)`,
  );
  return samples;
}

/**
 * Parse one input and refuse to measure it when the application's own
 * consistency checks report an error.
 *
 * A benchmark of an input the software itself calls invalid measures how the
 * pipeline behaves on malformed data, not how it scales on reconciliations, and
 * the numbers would then be quoted as if they described valid ones. The
 * generated sweep used to contain exactly such nodes (an arrival wrapper with no
 * terminal event), so this gate is what keeps the published tables honest; the
 * error text names the offending nodes so the generator can be fixed rather
 * than the input quietly skipped.
 */
function measureReady(label: string, text: string): Reconciliation {
  const recon = parseReconciliation(text, label);
  const issues = checkConsistency(recon);
  const errors = issues.filter((i) => i.level === "error");
  if (errors.length > 0) {
    const detail = errors
      .map((e) => `${e.code} x${e.count}${e.examples.length ? ` (${e.examples.join(", ")})` : ""}`)
      .join("; ");
    throw new Error(`Refusing to measure "${label}": the document is not a valid reconciliation - ${detail}`);
  }
  const warnings = issues.filter((i) => i.level === "warning");
  if (warnings.length > 0) {
    console.log(
      `  note: "${label}" carries ${warnings.length} warning-level finding(s): ` +
        warnings.map((w) => `${w.code} x${w.count}`).join(", "),
    );
  }
  return recon;
}

// ---------------------------------------------------------------------------
// 1. dataset inventory (via the application's parser)
// ---------------------------------------------------------------------------

console.log("== bundled datasets (application parser) ==");
const realFiles: Record<string, string> = {
  "showcase.recphyloxml": readFileSync(
    resolve(ROOT, "src/samples/showcase.recphyloxml"),
    "utf8",
  ),
  "nested-gene-symbiont": readFileSync(
    resolve(ROOT, "src/samples/nested-gene-symbiont.recphyloxml"),
    "utf8",
  ),
  "nested-symbiont-host": readFileSync(
    resolve(ROOT, "src/samples/nested-symbiont-host.recphyloxml"),
    "utf8",
  ),
  "compare-tool-a": readFileSync(
    resolve(ROOT, "src/samples/compare-tool-a.recphyloxml"),
    "utf8",
  ),
  "compare-tool-b": readFileSync(
    resolve(ROOT, "src/samples/compare-tool-b.recphyloxml"),
    "utf8",
  ),
  "9999.nhx": readFileSync(
    resolve(ROOT, "src/parser/__fixtures__/9999.nhx.xml"),
    "utf8",
  ),
};

const describeRecon = (label: string, text: string): void => {
  const recon = measureReady(label, text);
  const leaves = recon.species.nodes.filter((n) => n.children.length === 0).length;
  const geneNodes = recon.geneTrees.reduce((n, t) => n + t.nodes.length, 0);
  const stats = computeStats(recon);
  console.log(
    `${label.padEnd(28)} species ${String(leaves).padStart(3)} | gene nodes ${String(
      geneNodes,
    ).padStart(3)} | families ${recon.geneTrees.length} | transfers ${stats.transferMatrix.reduce(
      (n, p) => n + p.count,
      0,
    )}`,
  );
};
for (const [label, text] of Object.entries(realFiles)) describeRecon(label, text);

// ---------------------------------------------------------------------------
// 2. benchmarks: bundled datasets + synthetic sweep
// ---------------------------------------------------------------------------

console.log("\n== benchmarks: bundled datasets (ms, median [IQR] of 5) ==");
// The raw per-dataset timings are written to their own CSV (from this same run)
// so the benchmark tables under data/ carry them; the synthetic sweep goes to
// benchmarks.csv, which is what the scaling analysis reads.
const datasetHeader =
  "dataset,nodes,parse_med_ms,parse_q1,parse_q3,layout_med_ms,layout_q1,layout_q3,svg_med_ms,svg_q1,svg_q3";
const datasetRows: string[] = [datasetHeader];
for (const [label, text] of Object.entries(realFiles)) {
  const nodes = measureReady(label, text).geneTrees.reduce(
    (s, t) => s + t.nodes.length,
    0,
  );
  const samples = bench(label, text);
  const cell = (k: keyof Timing): string => {
    const v = samples.map((s) => s[k]).sort((a, b) => a - b);
    return `${quantile(v, 0.5).toFixed(2)},${quantile(v, 0.25).toFixed(2)},${quantile(
      v,
      0.75,
    ).toFixed(2)}`;
  };
  datasetRows.push(`${label},${nodes},${cell("parse")},${cell("layout")},${cell("svg")}`);
}
writeFileSync(resolve(OUT, "benchmarks-datasets.csv"), datasetRows.join("\n") + "\n");
console.log(`\nwrote ${resolve(OUT, "benchmarks-datasets.csv")}`);

console.log("\n== benchmarks: synthetic sweep (ms, median [IQR] of 5) ==");
const sweepSizes = [50, 100, 250, 500, 1000, 2000, 4000, 10000, 20000];
const sweepRows: string[] = [
  "nodes,parse_med_ms,parse_q1,parse_q3,layout_med_ms,layout_q1,layout_q3,svg_med_ms,svg_q1,svg_q3",
];
for (const n of sweepSizes) {
  const xml = makeRecPhyloxml(n);
  const probe = measureReady(`sweep-${n}`, xml);
  const nodes = probe.geneTrees.reduce((s, t) => s + t.nodes.length, 0);
  const samples = bench(`synthetic-${n} (actual ${nodes})`, xml);
  const row = (k: keyof Timing): string => {
    const v = samples.map((s) => s[k]).sort((a, b) => a - b);
    return `${quantile(v, 0.5).toFixed(2)},${quantile(v, 0.25).toFixed(2)},${quantile(
      v,
      0.75,
    ).toFixed(2)}`;
  };
  sweepRows.push(`${nodes},${row("parse")},${row("layout")},${row("svg")}`);
}
writeFileSync(resolve(OUT, "benchmarks.csv"), sweepRows.join("\n") + "\n");
console.log(`\nwrote ${resolve(OUT, "benchmarks.csv")}`);
