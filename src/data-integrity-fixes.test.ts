/**
 * Regression pins for the parser / data-integrity and analysis defects of the
 * review report: M-6, M-7, L-1, L-2, L-6, L-12, L-15, L-3, L-5, L-16.
 *
 * They sit in one file because each case spans at least two modules (parse →
 * export → re-parse, or parse → check → CSV), which is exactly where the bugs
 * were: every module was self-consistent and the pair was not.
 */
import { describe, it, expect } from "vitest";
import { parseReconciliation, detectEncodingProblem } from "./parser/formats";
import { parseNhxReconciliation } from "./parser/nhx";
import { parseRecPhyloXML } from "./parser/recphyloxml";
import { reconToNhx } from "./export/newickExport";
import { reconToRecPhyloXml, nhxExportLosses } from "./export/recPhyloXmlExport";
import { checkConsistency } from "./analysis/validate";
import { computeStats, statsToCsv } from "./analysis/stats";
import { computeTransfers } from "./model/transfers";
import type { Reconciliation } from "./model/types";

/* --------------------------------------------------------------- fixtures */

const SPECIES = `<spTree><phylogeny rooted="true"><clade><name>R</name>
  <clade><name>A</name></clade><clade><name>B</name></clade>
</clade></phylogeny></spTree>`;

function doc(geneBody: string, species = SPECIES): string {
  return `<recPhylo>${species}<recGeneTree><phylogeny rooted="true">${geneBody}</phylogeny></recGeneTree></recPhylo>`;
}

/** M-6: a fully annotated speciation-only NHX file, exactly what this app writes
 *  for a reconciliation without losses or transfers. */
const NHX_ALL_D_N = "(A[&&NHX:S=A:D=N],B[&&NHX:S=B:D=N])R[&&NHX:S=R:D=N];";

describe("M-6: D=N is an event marker", () => {
  it("does not claim a fully D=N annotated file has no event markers", () => {
    const recon = parseNhxReconciliation(NHX_ALL_D_N, "ns");
    expect(recon.geneTrees.length).toBe(1);
    const falseClaim = recon.warnings.find((w) => /no event markers at all/i.test(w));
    expect(falseClaim).toBeUndefined();
  });
});

describe("M-7: the NHX writer stops inventing species and donors", () => {
  it("leaves an unplaced leaf unplaced instead of moving it into an ancestor", () => {
    const xml = doc(`<clade><name>r</name>
      <eventsRec><speciation speciesLocation="R"/></eventsRec>
      <clade><name>x</name><eventsRec><leaf/></eventsRec></clade>
      <clade><eventsRec><leaf speciesLocation="A" geneName="y"/></eventsRec></clade>
    </clade>`);
    const recon = parseRecPhyloXML(xml, "ns");
    expect(recon.geneTrees[0].nodes.some((n) => n.name === "x" && n.speciesId === "")).toBe(true);

    const nhx = reconToNhx(recon);
    // The `x` node must carry the unknown-species mark, not its parent's "R".
    expect(nhx).toMatch(/x\[&&NHX:S=\?/);
  });

  it("keeps a missing transfer donor unknown instead of using the parent species", () => {
    const xml = doc(`<clade><name>r</name>
      <eventsRec><speciation speciesLocation="R"/></eventsRec>
      <clade><name>bo</name><eventsRec><branchingOut speciesLocation="A"/></eventsRec>
        <clade><eventsRec><leaf speciesLocation="A" geneName="keep"/></eventsRec></clade>
        <clade><eventsRec><transferBack destinationSpecies="B"/><leaf speciesLocation="B" geneName="arr"/></eventsRec></clade>
      </clade>
    </clade>`);
    const recon = parseRecPhyloXML(xml, "ns");
    // The donor IS stated by the departure node, so the structural rule finds it.
    expect(reconToNhx(recon)).toMatch(/TB=A\|B/);

    // …but an arrival under a speciation has no donor at all.
    const orphan = doc(`<clade><name>r</name>
      <eventsRec><speciation speciesLocation="R"/></eventsRec>
      <clade><name>par</name><eventsRec><speciation speciesLocation="A"/></eventsRec>
        <clade><eventsRec><leaf speciesLocation="A" geneName="k"/></eventsRec></clade>
        <clade><eventsRec><transferBack destinationSpecies="B"/><leaf speciesLocation="B" geneName="arr"/></eventsRec></clade>
      </clade>
    </clade>`);
    const orphanRecon = parseRecPhyloXML(orphan, "ns");
    // The parent is a speciation, not a departure: no donor exists, so none may
    // be written (the old code attributed it to the parent's species "A").
    expect(reconToNhx(orphanRecon)).toMatch(/TB=\?\|B/);
  });

  it("discloses an unplaced internal node, which NHX cannot re-open", () => {
    const xml = doc(`<clade><name>r</name>
      <eventsRec><speciation/></eventsRec>
      <clade><eventsRec><leaf speciesLocation="A" geneName="y"/></eventsRec></clade>
      <clade><eventsRec><leaf speciesLocation="B" geneName="z"/></eventsRec></clade>
    </clade>`);
    const recon = parseRecPhyloXML(xml, "ns");
    const losses = nhxExportLosses(recon);
    expect(losses.some((l) => /cannot be re-opened/i.test(l))).toBe(true);
  });
});

describe("L-1: the kind of a support value is disclosed when NHX drops it", () => {
  it("reports the lost support type", () => {
    const xml = `<recPhylo>${SPECIES}<recGeneTree><phylogeny rooted="true"><clade><name>r</name>
      <confidence type="bootstrap">95</confidence>
      <eventsRec><speciation speciesLocation="R"/></eventsRec>
      <clade><eventsRec><leaf speciesLocation="A" geneName="a"/></eventsRec></clade>
      <clade><eventsRec><leaf speciesLocation="B" geneName="b"/></eventsRec></clade>
    </clade></phylogeny></recGeneTree></recPhylo>`;
    const recon = parseRecPhyloXML(xml, "ns");
    const support = recon.geneTrees[0].root.support;
    expect(support?.type).toBe("bootstrap");
    expect(nhxExportLosses(recon).some((l) => /bootstrap, posterior or aLRT/.test(l))).toBe(true);
  });
});

describe("L-2: a species name that is itself quoted survives NHX", () => {
  it("round-trips a name like '\"A\"'", () => {
    const quoted = `"A"`;
    const xml = `<recPhylo><spTree><phylogeny rooted="true"><clade><name>R</name>
      <clade><name>${quoted.replace(/"/g, "&quot;")}</name></clade>
    </clade></phylogeny></spTree>
    <recGeneTree><phylogeny rooted="true"><clade><name>r</name>
      <eventsRec><speciation speciesLocation="R"/></eventsRec>
      <clade><eventsRec><leaf speciesLocation="${quoted.replace(/"/g, "&quot;")}" geneName="g"/></eventsRec></clade>
    </clade></phylogeny></recGeneTree></recPhylo>`;
    const recon = parseRecPhyloXML(xml, "ns");
    expect(recon.species.byName.has(quoted)).toBe(true);

    const nhx = reconToNhx(recon);
    const back = parseNhxReconciliation(nhx, "ns2");
    expect(back.species.byName.has(quoted)).toBe(true);
    const leaf = back.geneTrees[0].nodes.find((n) => n.endEvent.type === "leaf");
    expect(leaf?.speciesId).toBe(quoted);
  });
});

describe("L-6: a mid-file replacement character is reported", () => {
  it("detects U+FFFD after the first characters", () => {
    expect(detectEncodingProblem("abc\uFFFDdef")).toMatch(/replacement character/i);
    expect(detectEncodingProblem("plain utf-8 text")).toBeNull();
  });
});

describe("L-12: an empty speciesLocation means 'no species'", () => {
  it("falls back to the transfer arrival's destination species", () => {
    const xml = doc(`<clade><name>r</name>
      <eventsRec><speciation speciesLocation="R"/></eventsRec>
      <clade><name>bo</name><eventsRec><branchingOut speciesLocation="A"/></eventsRec>
        <clade><eventsRec><leaf speciesLocation="A" geneName="keep"/></eventsRec></clade>
        <clade><eventsRec><transferBack destinationSpecies="B"/><leaf speciesLocation="" geneName="arr"/></eventsRec></clade>
      </clade>
    </clade>`);
    const recon = parseRecPhyloXML(xml, "ns");
    const arr = recon.geneTrees[0].nodes.find((n) => n.endEvent.geneName === "arr");
    expect(arr?.speciesId).toBe("B");
  });
});

describe("L-15: an unnamed species never surfaces as the internal placeholder", () => {
  it("is flagged synthetic and written back as an unnamed clade", () => {
    const xml = `<recPhylo><spTree><phylogeny rooted="true"><clade><name>R</name>
      <clade><name></name></clade>
    </clade></phylogeny></spTree>
    <recGeneTree><phylogeny rooted="true"><clade><name>r</name>
      <eventsRec><speciation speciesLocation="R"/></eventsRec>
      <clade><eventsRec><leaf speciesLocation="R" geneName="g"/></eventsRec></clade>
    </clade></phylogeny></recGeneTree></recPhylo>`;
    const recon = parseRecPhyloXML(xml, "ns");
    const unnamed = recon.species.nodes.filter((n) => n.children.length === 0);
    expect(unnamed.length).toBe(1);
    expect(unnamed[0].synthetic).toBe(true);

    const out = reconToRecPhyloXml(recon);
    expect(out).not.toContain("auto_");
  });
});

describe("L-3: negative numeric cells stay numeric in the statistics CSV", () => {
  it("does not prefix a negative branch length with an apostrophe", () => {
    const xml = `<recPhylo>${SPECIES}<recGeneTree><phylogeny rooted="true"><clade branch_length="-2"><name>r</name>
      <eventsRec><speciation speciesLocation="R"/></eventsRec>
      <clade branch_length="-3"><eventsRec><leaf speciesLocation="A" geneName="a"/></eventsRec></clade>
      <clade><eventsRec><leaf speciesLocation="B" geneName="b"/></eventsRec></clade>
    </clade></phylogeny></recGeneTree></recPhylo>`;
    const recon = parseRecPhyloXML(xml, "ns");
    const csv = statsToCsv(computeStats(recon));
    expect(csv).not.toContain("'-2");
    expect(csv).not.toContain("'-3");
    expect(csv).toContain("-2");
  });

  it("still neutralizes a formula-like text cell", () => {
    const xml = doc(`<clade><name>=1+1</name>
      <eventsRec><speciation speciesLocation="R"/></eventsRec>
      <clade><eventsRec><leaf speciesLocation="A" geneName="a"/></eventsRec></clade>
      <clade><eventsRec><leaf speciesLocation="B" geneName="b"/></eventsRec></clade>
    </clade>`);
    const csv = statsToCsv(computeStats(parseRecPhyloXML(xml, "ns")));
    expect(csv).toContain("'=1+1");
  });
});

describe("L-5: an unknown-species issue can be located", () => {
  it("carries the id of a node that references it", () => {
    const xml = doc(`<clade><name>r</name>
      <eventsRec><speciation speciesLocation="R"/></eventsRec>
      <clade><eventsRec><leaf speciesLocation="A" geneName="a"/></eventsRec></clade>
      <clade><eventsRec><leaf speciesLocation="ZZZ" geneName="b"/></eventsRec></clade>
    </clade>`);
    const recon = parseRecPhyloXML(xml, "ns");
    const issue = checkConsistency(recon).find((i) => i.code === "unknownSpecies");
    expect(issue).toBeDefined();
    expect(issue!.nodeIds.length).toBeGreaterThan(0);
  });
});

describe("L-16: each transfer arrival is judged in its own recipient species", () => {
  const ARRIVALS_XML = `<recPhylo><spTree><phylogeny rooted="true"><clade><name>R</name>
    <clade><name>A</name><clade><name>D</name><clade><name>X</name></clade></clade></clade>
  </clade></phylogeny></spTree>
  <recGeneTree><phylogeny rooted="true"><clade><name>r</name>
    <eventsRec><speciation speciesLocation="R"/></eventsRec>
    <clade><name>donor</name><eventsRec><branchingOut speciesLocation="D"/></eventsRec>
      <clade><eventsRec><leaf speciesLocation="D" geneName="stay"/></eventsRec></clade>
      <clade><eventsRec><transferBack destinationSpecies="X"/><transferBack destinationSpecies="A"/><leaf speciesLocation="X" geneName="arr"/></eventsRec></clade>
    </clade>
  </clade></phylogeny></recGeneTree></recPhylo>`;

  it("flags the arrival that enters an ancestor of the donor", () => {
    const recon = parseRecPhyloXML(ARRIVALS_XML, "ns");
    const recipients = computeTransfers(recon).map((t) => t.recipientSpecies).sort();
    expect(recipients).toEqual(["A", "X"]);
    const issues = checkConsistency(recon);
    expect(issues.some((i) => i.code === "transferBackwardsInTime")).toBe(true);
  });
});

describe("round trip sanity after the fixes", () => {
  it("re-reads everything the writer emits for a fully placed document", () => {
    const xml = doc(`<clade><name>r</name>
      <eventsRec><speciation speciesLocation="R"/></eventsRec>
      <clade><eventsRec><leaf speciesLocation="A" geneName="a"/></eventsRec></clade>
      <clade><eventsRec><leaf speciesLocation="B" geneName="b"/></eventsRec></clade>
    </clade>`);
    const recon: Reconciliation = parseRecPhyloXML(xml, "ns");
    const back = parseReconciliation(reconToNhx(recon), "again.nhx");
    expect(back.species.nodes.length).toBe(3);
    expect(back.geneTrees[0].nodes.filter((n) => n.endEvent.type === "leaf").length).toBe(2);
  });
});
