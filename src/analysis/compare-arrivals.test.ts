/**
 * The comparison's transfer dimension covers EVERY arrival, not the first one.
 *
 * The parser accepts several `<transferBack>` elements on one node, the layout
 * draws one arc per arrival and the NHX writer round-trips them as TB/TB2/TB3,
 * so a comparison that read only the first arrival would report two histories as
 * agreeing on a transfer whenever their first arrivals happened to match.
 */
import { describe, expect, it } from "vitest";
import { parseRecPhyloXML } from "../parser/recphyloxml";
import { computeDiff } from "./compare";

const SP = `<spTree><phylogeny rooted="true"><clade><name>R</name>
  <clade><name>A</name></clade>
  <clade><name>B</name></clade>
  <clade><name>C</name></clade>
</clade></phylogeny></spTree>`;

/**
 * One departure from R whose arrival node carries the given arrival list.
 * `dest` is the list of arrival species in file order; the node's own host
 * species is held at `host` so that reordering the arrivals does not also move
 * the node and turn this into a species-mapping test.
 */
const twoArrivals = (dest: string[], donor = "R", host = "B") =>
  parseRecPhyloXML(`<recPhylo>${SP}<recGeneTree><phylogeny rooted="true">
  <clade><name>root</name><eventsRec><speciation speciesLocation="R"/></eventsRec>
    <clade><name>donor</name><eventsRec><branchingOut speciesLocation="${donor}"/></eventsRec>
      <clade><eventsRec><loss speciesLocation="A"/></eventsRec></clade>
      <clade><name>arr</name><eventsRec>${dest
        .map((d) => `<transferBack destinationSpecies="${d}"/>`)
        .join("")}<duplication speciesLocation="${host}"/></eventsRec>
        <clade><eventsRec><leaf speciesLocation="${host}" geneName="g1"/></eventsRec></clade>
        <clade><eventsRec><leaf speciesLocation="${host}" geneName="g2"/></eventsRec></clade>
      </clade>
    </clade>
  </clade>
  </phylogeny></recGeneTree></recPhylo>`);

const arrPair = (a: ReturnType<typeof twoArrivals>, b: ReturnType<typeof twoArrivals>) => {
  const d = computeDiff(a, b);
  return { d, pair: d.pairs.find((p) => p.eventA === "duplication" && p.arrivalsA.length > 0) };
};

describe("compare: every transfer arrival takes part", () => {
  it("reports a difference when only the SECOND arrival differs", () => {
    const { d, pair } = arrPair(twoArrivals(["B", "C"]), twoArrivals(["B", "A"]));
    expect(pair).toBeDefined();
    expect(pair!.agreeTransfer).toBe(false);
    expect(d.agreeTransfer).toBe(0);
    expect(d.disagreeA.size).toBeGreaterThan(0);
  });

  it("agrees when all arrivals match, whatever order they are written in", () => {
    const { d, pair } = arrPair(twoArrivals(["B", "C"]), twoArrivals(["C", "B"]));
    expect(pair!.agreeTransfer).toBe(true);
    expect(d.disagreeA.size).toBe(0);
    expect(d.disagreeB.size).toBe(0);
  });

  it("reports a difference when one side has an extra arrival", () => {
    const { pair } = arrPair(twoArrivals(["B", "C"]), twoArrivals(["B"]));
    expect(pair!.agreeTransfer).toBe(false);
    expect(pair!.arrivalsA).toEqual(["R\u2192B", "R\u2192C"]);
    expect(pair!.arrivalsB).toEqual(["R\u2192B"]);
  });

  it("keeps a repeated donor-recipient pair repeated (multiset, not set)", () => {
    const { pair } = arrPair(twoArrivals(["B", "B"]), twoArrivals(["B"]));
    expect(pair!.agreeTransfer).toBe(false);
    expect(pair!.arrivalsA).toEqual(["R\u2192B", "R\u2192B"]);
  });

  it("reports a difference when the donor changes but the recipients do not", () => {
    const { pair } = arrPair(twoArrivals(["B", "C"], "R"), twoArrivals(["B", "C"], "A"));
    expect(pair!.agreeTransfer).toBe(false);
  });

  it("exposes the first arrival on the legacy per-pair fields", () => {
    const { pair } = arrPair(twoArrivals(["B", "C"]), twoArrivals(["B", "C"]));
    expect(pair!.donorA).toBe("R");
    expect(pair!.recipientA).toBe("B");
  });
});