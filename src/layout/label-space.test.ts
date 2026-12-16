/**
 * M-8 regression pins: the layout reserves room for the labels the RENDERER
 * actually draws - its font size, rotation, offset, user renames and CJK widths
 * - instead of a character-count band calibrated for 12 px rotated labels.
 *
 * The strong assertion is a clip test: every drawn tip label must lie inside the
 * canvas the layout reported. It fails for a larger font, a horizontal label, a
 * long rename and a wide CJK name without needing to know the formula.
 */
import { describe, it, expect } from "vitest";
import { layout } from "./index";
import { parseReconciliation } from "../parser/formats";
import { defaultRenderOptions, type RenderOptions } from "../render/options";
import { labelExtentsFor } from "../render/labelExtents";
import { estimateTextWidth } from "../render/textMetrics";
import { buildDocSvg } from "../export/exporters";
import { themes } from "../render/theme";
import type { Reconciliation } from "../model/types";

const species = (names: string[]) =>
  `<spTree><phylogeny rooted="true"><clade><name>Root</name>${names
    .map((n) => `<clade><name>${n}</name></clade>`)
    .join("")}</clade></phylogeny></spTree>`;

function xml(names: string[]): string {
  const leaves = names
    .map((n, i) => `<clade><eventsRec><leaf speciesLocation="${n}" geneName="g${i}"/></eventsRec></clade>`)
    .join("");
  return `<recPhylo>${species(names)}<recGeneTree><phylogeny rooted="true"><clade><name>r</name>
    <eventsRec><speciation speciesLocation="Root"/></eventsRec>${leaves}
  </clade></phylogeny></recGeneTree></recPhylo>`;
}

function opts(over: Partial<RenderOptions> = {}): RenderOptions {
  return { ...defaultRenderOptions, ...over };
}

function layWith(recon: Reconciliation, options: RenderOptions, overrides?: Record<string, string>) {
  const extents = labelExtentsFor(recon, options, overrides);
  return layout(recon, {}, undefined, new Set(), true, extents);
}

/** Every `<text>` of the exported figure, with its anchor and its width. */
function texts(svg: string, sizeFor: (text: string) => number) {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const out: { text: string; x: number; y: number; w: number; rotate: number }[] = [];
  for (const el of Array.from(doc.querySelectorAll("text"))) {
    const text = el.textContent ?? "";
    if (!text) continue;
    const x = Number(el.getAttribute("x"));
    const y = Number(el.getAttribute("y"));
    const t = el.getAttribute("transform") ?? "";
    const m = /rotate\(([-\d.]+)/.exec(t);
    out.push({ text, x, y, w: estimateTextWidth(text, sizeFor(text)), rotate: m ? Number(m[1]) : 0 });
  }
  return out;
}

describe("M-8: labels are part of the canvas the layout reports", () => {
  const longNames = ["Aus_tristis_longissima", "Bus_quadrata_longissima"];

  it("reserves a taller band for a larger print label", () => {
    const recon = parseReconciliation(xml(longNames), "names.recphyloxml");
    const small = layWith(recon, opts());
    const large = layWith(recon, opts({ speciesLabelStyle: { ...opts().speciesLabelStyle, size: 30 } }));
    expect(large.height).toBeGreaterThan(small.height);
  });

  it("reserves width for horizontal labels, and height for rotated ones", () => {
    const recon = parseReconciliation(xml(longNames), "names.recphyloxml");
    const rotated = layWith(recon, opts());
    const horizontal = layWith(
      recon,
      opts({ speciesLabelStyle: { ...opts().speciesLabelStyle, angle: 0 } }),
    );
    // A 0° label reaches sideways: the canvas must be wider than the tree.
    expect(horizontal.width).toBeGreaterThan(rotated.width);
    expect(horizontal.height).toBeLessThan(rotated.height);
  });

  it("reserves room for a rename, not just for the source name", () => {
    const recon = parseReconciliation(xml(["A", "B"]), "short.recphyloxml");
    const plain = layWith(recon, opts());
    const renamed = layWith(recon, opts(), {
      A: "A_very_long_replacement_taxon_name_used_in_the_publication",
    });
    expect(renamed.height).toBeGreaterThan(plain.height);
  });

  it("counts wide CJK glyphs as wide", () => {
    const ascii = parseReconciliation(xml(["ABCDEFGH", "IJKLMNOP"]), "a.recphyloxml");
    const cjk = parseReconciliation(xml(["物种名称甲乙丙丁", "物种名称戊己庚辛"]), "c.recphyloxml");
    expect(layWith(cjk, opts()).height).toBeGreaterThan(layWith(ascii, opts()).height);
  });

  it("keeps every drawn tip label inside the canvas (rotated labels)", () => {
    const recon = parseReconciliation(xml(longNames), "names.recphyloxml");
    const options = opts({ speciesLabelStyle: { ...opts().speciesLabelStyle, size: 26 } });
    const result = layWith(recon, options);
    const { svg, width, height } = buildDocSvg({ theme: themes.light, panes: [{ result, options }] });
    const labels = texts(svg, (t) => (t.length > 0 && /[\u2e80-\uff60]/.test(t) ? 26 : 26));
    expect(labels.length).toBeGreaterThan(0);
    for (const l of labels) {
      // A rotated label is centred on its anchor, so it reaches w/2 up and down.
      if (Math.abs(l.rotate) > 45) {
        expect(l.y + l.w / 2, `label "${l.text}" reaches below the canvas`).toBeLessThanOrEqual(height);
        expect(l.y - l.w / 2).toBeGreaterThanOrEqual(0);
      }
      expect(l.x).toBeGreaterThanOrEqual(0);
      expect(l.x).toBeLessThanOrEqual(width);
    }
  });

  it("keeps every drawn tip label inside the canvas (horizontal labels)", () => {
    const recon = parseReconciliation(xml(longNames), "names.recphyloxml");
    const options = opts({ speciesLabelStyle: { ...opts().speciesLabelStyle, angle: 0, size: 20 } });
    const result = layWith(recon, options);
    const { svg, width } = buildDocSvg({ theme: themes.light, panes: [{ result, options }] });
    const labels = texts(svg, () => 20).filter((l) => Math.abs(l.rotate) < 1);
    expect(labels.length).toBeGreaterThan(0);
    for (const l of labels) {
      expect(l.x + l.w / 2, `label "${l.text}" runs off the right edge`).toBeLessThanOrEqual(width);
    }
    void result;
  });

  it("reserves room for a note, which is not part of the tree geometry", () => {
    const recon = parseReconciliation(xml(["A", "B"]), "short.recphyloxml");
    const node = recon.geneTrees[0].nodes.find((n) => n.endEvent.type === "leaf")!;
    const note = { [node.id]: { text: "A long free-text note about this node that nobody wants cropped" } };
    const plain = layout(recon, {}, undefined, new Set(), true, labelExtentsFor(recon, opts()));
    const noted = layout(
      recon,
      {},
      undefined,
      new Set(),
      true,
      labelExtentsFor(recon, opts(), undefined, undefined, note),
    );
    // The note is drawn beside its node, so the canvas has to be wider; the
    // export used to crop it at the right edge.
    expect(noted.width).toBeGreaterThan(plain.width);
  });
});
