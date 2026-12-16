/**
 * Regression pins for the export / render defects of the review report:
 * M-2 (compare pane colours + legend), M-3 (legend height in the canvas),
 * M-4 (white / transparent background), L-8 (multi-line annotations),
 * L-11 (canvas estimate + DPI below the screen reference) and L-13 (pane title
 * width). Every case asserts a PROPERTY of the produced document, so a fix that
 * only shifts a number in one place still fails.
 */
import { describe, it, expect } from "vitest";
import { layout, type LayoutResult } from "../layout";
import { parseReconciliation } from "../parser/formats";
import { defaultRenderOptions } from "../render/options";
import { themes } from "../render/theme";
import {
  buildDocSvg,
  estimateDocSize,
  sceneToInteractiveHtml,
  sceneToSvgString,
  type ExportDoc,
  type ExportLegendConfig,
  type ExportPane,
} from "./exporters";

const SPECIES_TREE = `<spTree><phylogeny rooted="true"><clade><name>R</name>
  <clade><name>A</name></clade><clade><name>B</name></clade>
</clade></phylogeny></spTree>`;

function twoLeafXml(geneA = "g1", geneB = "g2"): string {
  return `<recPhylo>${SPECIES_TREE}<recGeneTree><phylogeny rooted="true"><clade><name>r</name>
    <eventsRec><speciation speciesLocation="R"/></eventsRec>
    <clade><eventsRec><leaf speciesLocation="A" geneName="${geneA}"/></eventsRec></clade>
    <clade><eventsRec><leaf speciesLocation="B" geneName="${geneB}"/></eventsRec></clade>
  </clade></phylogeny></recGeneTree></recPhylo>`;
}

function lay(xml = twoLeafXml(), name = "a.recphyloxml"): LayoutResult {
  return layout(parseReconciliation(xml, name));
}

function pane(result: LayoutResult, over: Partial<ExportPane> = {}): ExportPane {
  return { result, options: defaultRenderOptions, ...over };
}

function doc(panes: ExportPane[], extra: Partial<ExportDoc> = {}): ExportDoc {
  return { theme: themes.light, panes, ...extra };
}

function parseMarkup(svg: string): Document {
  const parsed = new DOMParser().parseFromString(svg, "image/svg+xml");
  expect(parsed.querySelector("parsererror")).toBeNull();
  return parsed;
}

const legend = (colors: string[]): ExportLegendConfig => ({
  eventsTitle: "Events",
  familiesTitle: "Families",
  families: colors.map((color, i) => ({ name: `fam${i}`, color })),
});

/** A one-leaf document, where the whole drawing is a single tip. */
const SOLO_XML = `<recPhylo><spTree><phylogeny rooted="true"><clade><name>R</name></clade></phylogeny></spTree>
  <recGeneTree><phylogeny rooted="true"><clade><eventsRec><leaf speciesLocation="R" geneName="solo"/></eventsRec></clade></phylogeny></recGeneTree>
</recPhylo>`;

/** A SHORT drawing whose legend is taller than the drawing itself. */
function tallLegendDoc(background?: "white" | "transparent"): ExportDoc {
  const result = lay(SOLO_XML, "solo.recphyloxml");
  const families = Array.from({ length: 24 }, (_, i) => `#${(0x101010 + i).toString(16)}`);
  return doc([pane(result, { legend: legend(families) })], {
    background: background === "white" ? "#ffffff" : background === "transparent" ? null : undefined,
  });
}

describe("M-2: a compare pane exports in its own family colours", () => {
  it("gives each pane its own marker ids and its own legend colours", () => {
    const a = lay(twoLeafXml("a1", "a2"), "a.xml");
    const b = lay(twoLeafXml("b1", "b2"), "b.xml");
    const colorA = "#101010";
    const colorB = "#202020";
    const docX = doc([
      pane(a, { geneColors: { 0: colorA }, legend: legend([colorA]), title: "A" }),
      pane(b, { geneColors: { 0: colorB }, legend: legend([colorB]), title: "B" }),
    ]);
    const svg = sceneToSvgString(docX);
    const reparsed = parseMarkup(svg);
    // The legend of the second pane must show the second pane's colour.
    expect(reparsed.documentElement.innerHTML.toLowerCase()).toContain(colorA);
    expect(reparsed.documentElement.innerHTML.toLowerCase()).toContain(colorB);
    // …and the two panes must not share a marker definition: marker ids are
    // namespaced per pane, so the first pane's colour cannot win for both.
    const markerIds = Array.from(reparsed.querySelectorAll("marker[id]")).map(
      (m) => m.getAttribute("id") ?? "",
    );
    expect(new Set(markerIds).size).toBe(markerIds.length);
  });
});

describe("M-3: a legend is part of the canvas", () => {
  it("grows the canvas to the legend's height, not just the drawing's", () => {
    const withTallLegend = buildDocSvg(tallLegendDoc());
    const withoutLegend = buildDocSvg(doc([pane(lay(SOLO_XML, "solo.recphyloxml"))]));
    // The six-family key is taller than a one-tip drawing: the canvas used to
    // end at the pane bottom and cut the key off.
    expect(withTallLegend.height).toBeGreaterThan(withoutLegend.height);
    expect(estimateDocSize(tallLegendDoc()).height).toBe(withTallLegend.height);
  });

  it("stacks the next pane below the previous pane's legend", () => {
    const result = lay();
    const tall = legend(Array.from({ length: 6 }, (_, i) => `#00000${i}`));
    const one = buildDocSvg(doc([pane(result, { legend: tall, title: "A" })]));
    const two = buildDocSvg(
      doc([pane(result, { legend: tall, title: "A" }), pane(result, { legend: tall, title: "B" })]),
    );
    // Two panes = at least two pane heights plus a gap; with the legend
    // overlapping the next pane this stayed at roughly one pane height.
    expect(two.height).toBeGreaterThan(one.height * 1.4);
  });
});

describe("M-4: the chosen background reaches the drawing itself", () => {
  const dark = themes.dark;

  it("draws white-background exports with a white halo, not the dark theme's", () => {
    const result = lay();
    const white = buildDocSvg({ theme: dark, background: "#ffffff", panes: [pane(result)] });
    const themeBg = buildDocSvg({ theme: dark, panes: [pane(result)] });
    // Scene paints label halos with `theme.background`; the white export must
    // therefore not carry the dark theme's background colour anywhere.
    expect(themeBg.svg.toLowerCase()).toContain(dark.background.toLowerCase());
    expect(white.svg.toLowerCase()).not.toContain(dark.background.toLowerCase());
  });

  it("paints no background at all for a transparent export", () => {
    const { svg } = buildDocSvg({ theme: dark, background: null, panes: [pane(lay())] });
    const reparsed = parseMarkup(svg);
    const rootRect = reparsed.documentElement.querySelector("rect");
    expect(rootRect).toBeNull();
    expect(sceneToInteractiveHtml({ theme: dark, background: null, panes: [pane(lay())] }, "t", {
      lang: "en", zoomIn: "in", zoomOut: "out", fit: "fit",
    })).toContain("background:transparent");
  });
});

describe("L-8: a multi-line annotation keeps its line breaks", () => {
  it("writes one tspan per line", () => {
    const result = lay();
    const node = result.reconciliation.geneTrees[0].nodes[0];
    const svg = sceneToSvgString(
      doc([pane(result, { annotations: { [node.id]: { text: "first\nsecond\nthird", color: "#f00" } } })]),
    );
    const reparsed = parseMarkup(svg);
    const spans = Array.from(reparsed.querySelectorAll("tspan")).map((t) => t.textContent);
    expect(spans).toContain("first");
    expect(spans).toContain("second");
    expect(spans).toContain("third");
    // The one-run rendering collapsed them into "first second third".
    expect(reparsed.documentElement.textContent).not.toContain("first\nsecond");
  });
});

describe("L-11: the PNG size estimate describes the real document", () => {
  it("matches the canvas buildDocSvg produces", () => {
    const single = doc([pane(lay())]);
    const multi = tallLegendDoc("white");
    for (const d of [single, multi, doc([])]) {
      const built = buildDocSvg(d);
      expect(estimateDocSize(d)).toEqual({ width: built.width, height: built.height });
    }
  });

  it("counts every pane, not just the first", () => {
    const result = lay();
    const one = estimateDocSize(doc([pane(result)]));
    const two = estimateDocSize(doc([pane(result), pane(result)]));
    expect(two.height).toBeGreaterThan(one.height);
  });
});

describe("L-13: a long pane title still fits in the canvas", () => {
  it("widens the canvas for a title wider than the drawing", () => {
    const result = lay();
    const short = buildDocSvg(doc([pane(result, { title: "A" }), pane(result, { title: "B" })]));
    const longTitle = "a-very-long-family-file-name-that-exceeds-the-drawing-width.reczoo.xml";
    const long = buildDocSvg(
      doc([pane(result, { title: longTitle }), pane(result, { title: "B" })]),
    );
    expect(long.width).toBeGreaterThan(short.width);
    expect(long.svg).toContain(longTitle);
  });
});
