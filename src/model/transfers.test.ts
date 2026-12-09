/**
 * The transfer resolver: one rule, asserted end to end.
 *
 * recPhyloXML encodes a transfer as a `branchingOut` departure plus one or more
 * `transferBack` arrivals, and allows the departing lineage to bifurcate inside
 * an unsampled species (`bifurcationOut`) before it re-enters the sampled tree.
 * The resolver is what layout, statistics, comparison, export and the
 * consistency checks all call, so these cases assert the same edge set from
 * every module rather than only that no warning was raised - the previous
 * version could warn that an arrival had no donor while the renderer drew it
 * anyway.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseRecPhyloXML } from "../parser/recphyloxml";
import { computeStats } from "../analysis/stats";
import { checkConsistency } from "../analysis/validate";
import { layout } from "../layout";
import { Scene } from "../render/Scene";
import { lightTheme } from "../render/theme";
import { defaultRenderOptions } from "../render/options";
import {
  computeTransfers,
  departureNodeIds,
  isTransferDonor,
  resolveDonor,
} from "./transfers";

const SP = `<spTree><phylogeny rooted="true"><clade><name>R</name>
  <clade><name>A</name></clade>
  <clade><name>B</name></clade>
</clade></phylogeny></spTree>`;

const doc = (geneTree: string) =>
  parseRecPhyloXML(`<recPhylo>${SP}<recGeneTree><phylogeny rooted="true">${geneTree}</phylogeny></recGeneTree></recPhylo>`);

/** A departure from A whose single arrival lands in B as a direct child. */
const DIRECT = doc(`<clade><name>root</name><eventsRec><speciation speciesLocation="R"/></eventsRec>
  <clade><name>donor</name><eventsRec><branchingOut speciesLocation="A"/></eventsRec>
    <clade><eventsRec><leaf speciesLocation="A" geneName="kept"/></eventsRec></clade>
    <clade><eventsRec><transferBack destinationSpecies="B"/><leaf speciesLocation="B" geneName="arr"/></eventsRec></clade>
  </clade>
  <clade><eventsRec><loss speciesLocation="B"/></eventsRec></clade>
</clade>`);

/** The reference ALE shape: departure, out-of-tree bifurcation, two arrivals. */
const VIA_BIFURCATION = doc(`<clade><name>root</name><eventsRec><speciation speciesLocation="R"/></eventsRec>
  <clade><name>donor</name><eventsRec><branchingOut speciesLocation="R"/></eventsRec>
    <clade><name>kept</name><eventsRec><speciation speciesLocation="R"/></eventsRec>
      <clade><eventsRec><leaf speciesLocation="A" geneName="keptA"/></eventsRec></clade>
      <clade><eventsRec><leaf speciesLocation="B" geneName="keptB"/></eventsRec></clade>
    </clade>
    <clade><name>out</name><eventsRec><bifurcationOut/></eventsRec>
      <clade><eventsRec><transferBack destinationSpecies="B"/><leaf speciesLocation="B" geneName="arr1"/></eventsRec></clade>
      <clade><eventsRec><transferBack destinationSpecies="A"/><leaf speciesLocation="A" geneName="arr2"/></eventsRec></clade>
    </clade>
  </clade>
  <clade><eventsRec><loss speciesLocation="A"/></eventsRec></clade>
</clade>`);

/** Two arrivals on ONE node, entering different species. */
const TWO_ON_ONE_NODE = doc(`<clade><name>root</name><eventsRec><speciation speciesLocation="R"/></eventsRec>
  <clade><name>donor</name><eventsRec><branchingOut speciesLocation="A"/></eventsRec>
    <clade><eventsRec><leaf speciesLocation="A" geneName="kept"/></eventsRec></clade>
    <clade><eventsRec><transferBack destinationSpecies="B"/><transferBack destinationSpecies="A"/>
      <speciation speciesLocation="A"/></eventsRec>
      <clade><eventsRec><leaf speciesLocation="A" geneName="c1"/></eventsRec></clade>
      <clade><eventsRec><leaf speciesLocation="B" geneName="c2"/></eventsRec></clade>
    </clade>
  </clade>
  <clade><eventsRec><loss speciesLocation="B"/></eventsRec></clade>
</clade>`);

/** An arrival under an ordinary speciation: not a transfer, no edge. */
const UNPAIRED = doc(`<clade><name>root</name><eventsRec><speciation speciesLocation="R"/></eventsRec>
  <clade><eventsRec><leaf speciesLocation="A" geneName="a"/></eventsRec></clade>
  <clade><eventsRec><transferBack destinationSpecies="B"/><leaf speciesLocation="B" geneName="b"/></eventsRec></clade>
</clade>`);

describe("transfer resolver: which event is a donor", () => {
  it("treats branchingOut as the only donor", () => {
    const donors = DIRECT.geneTrees[0].nodes.filter((g) => isTransferDonor(g));
    expect(donors.map((g) => g.name)).toEqual(["donor"]);
  });

  it("does not treat an out-of-tree bifurcation as a donor", () => {
    const bifurc = VIA_BIFURCATION.geneTrees[0].nodes.find(
      (g) => g.endEvent.type === "bifurcationOut",
    );
    expect(bifurc).toBeDefined();
    expect(isTransferDonor(bifurc!)).toBe(false);
  });

  it("walks through the out-of-tree bifurcation to the real donor", () => {
    const arrival = VIA_BIFURCATION.geneTrees[0].nodes.find(
      (g) => g.endEvent.geneName === "arr1",
    );
    expect(arrival).toBeDefined();
    expect(resolveDonor(arrival!)?.name).toBe("donor");
  });

  it("returns no donor for an arrival under an ordinary speciation", () => {
    const arrival = UNPAIRED.geneTrees[0].nodes.find(
      (g) => g.events.some((e) => e.type === "transferBack"),
    );
    expect(resolveDonor(arrival!)).toBeNull();
    expect(computeTransfers(UNPAIRED)).toEqual([]);
    expect(checkConsistency(UNPAIRED).some((i) => i.code === "transferBackNoDonor")).toBe(true);
  });
});

describe("transfer resolver: one edge per arrival", () => {
  it("resolves a direct-child arrival", () => {
    const arcs = computeTransfers(DIRECT);
    expect(arcs).toHaveLength(1);
    expect(arcs[0].from.name).toBe("donor");
    expect(arcs[0].donorSpecies).toBe("A");
    expect(arcs[0].recipientSpecies).toBe("B");
  });

  it("resolves every arrival of a departed lineage through one bifurcation", () => {
    const arcs = computeTransfers(VIA_BIFURCATION);
    expect(arcs).toHaveLength(2);
    for (const a of arcs) {
      expect(a.from.name).toBe("donor");
      expect(a.donorSpecies).toBe("R");
    }
    expect(arcs.map((a) => a.recipientSpecies)).toEqual(["B", "A"]);
  });

  it("keeps multiple arrivals on one node distinct, numbered and per-recipient", () => {
    const arcs = computeTransfers(TWO_ON_ONE_NODE);
    expect(arcs).toHaveLength(2);
    expect(arcs.map((a) => a.arrivalIndex)).toEqual([0, 1]);
    expect(new Set(arcs.map((a) => a.id)).size).toBe(2);
    expect(arcs.map((a) => a.recipientSpecies)).toEqual(["B", "A"]);
  });

  it("drops the vertical edges of the departed path, and only of that path", () => {
    const arcs = computeTransfers(VIA_BIFURCATION);
    const departed = departureNodeIds(arcs);
    const nodes = VIA_BIFURCATION.geneTrees[0].nodes;
    const out = nodes.find((g) => g.name === "out")!;
    const arr1 = nodes.find((g) => g.endEvent.geneName === "arr1")!;
    const kept = nodes.find((g) => g.name === "kept")!;
    expect(departed.has(out.id)).toBe(true);
    expect(departed.has(arr1.id)).toBe(true);
    expect(departed.has(kept.id)).toBe(false);
  });
});

describe("transfer resolver: every module agrees on the same input", () => {
  const arcs = computeTransfers(VIA_BIFURCATION);

  it("statistics count one matrix entry per arrival, with its own recipient", () => {
    const stats = computeStats(VIA_BIFURCATION);
    expect(stats.transferMatrix).toContainEqual({ from: "R", to: "B", count: 1 });
    expect(stats.transferMatrix).toContainEqual({ from: "R", to: "A", count: 1 });
    expect(stats.transferMatrix.reduce((n, p) => n + p.count, 0)).toBe(arcs.length);
  });

  it("the consistency checks accept the departed lineage", () => {
    const problems = checkConsistency(VIA_BIFURCATION).filter((i) => i.level !== "info");
    expect(problems).toEqual([]);
  });

  it("the layout carries the same edges", () => {
    const res = layout(VIA_BIFURCATION);
    expect(res.transfers).toHaveLength(arcs.length);
  });

  it("the SVG scene draws one arc per resolved arrival", () => {
    const markup = renderToStaticMarkup(
      createElement(Scene, {
        result: layout(VIA_BIFURCATION),
        theme: lightTheme,
        options: defaultRenderOptions,
        interactive: false,
        detail: "full",
        showBackground: true,
      }),
    );
    const dashed = markup.match(/stroke-dasharray="2 4"/g) ?? [];
    expect(dashed).toHaveLength(arcs.length);
  });
});