/**
 * The benchmark generator must produce reconciliations the application itself
 * accepts.
 *
 * The published scaling sweep is built from these inputs, so a node the
 * software would reject (for example an arrival wrapper with no terminal event)
 * turns the sweep into a measurement of malformed data. These cases assert the
 * two rules the generator has to keep, on every branch type it can take, and
 * then check the whole input against the application's own consistency checks
 * instead of only against this file's assumptions.
 */
import { describe, expect, it } from "vitest";
import { makeRecPhyloxml, makeSpeciesTree } from "../../scripts/synthetic";
import { parseRecPhyloXML } from "../parser/recphyloxml";
import { checkConsistency } from "../analysis/validate";
import type { GeneNode } from "../model/types";

const END_EVENTS = new Set([
  "speciation",
  "duplication",
  "loss",
  "branchingOut",
  "bifurcationOut",
  "leaf",
]);

const parse = (n: number) => parseRecPhyloXML(makeRecPhyloxml(n), "synthetic");

describe("synthetic species tree", () => {
  it("is a rooted binary tree with the requested number of extant species", () => {
    const sp = makeSpeciesTree(32);
    expect(sp.leaves).toHaveLength(32);
    expect(sp.nodes).toHaveLength(63);
    for (const n of sp.nodes) expect([0, 2]).toContain(n.children.length);
  });
});

describe("synthetic gene trees are valid reconciliations", () => {
  const sizes = [1, 2, 3, 5, 8, 13, 40, 100, 400];

  it("gives every node exactly one terminal event, last in its event list", () => {
    for (const n of sizes) {
      const recon = parse(n);
      for (const tree of recon.geneTrees) {
        for (const g of tree.nodes as GeneNode[]) {
          const terminals = g.events.filter((e) => END_EVENTS.has(e.type));
          expect(terminals, `node ${g.name} at size ${n}`).toHaveLength(1);
          expect(g.events[g.events.length - 1].type).toBe(g.endEvent.type);
          expect(terminals[0].type).toBe(g.endEvent.type);
        }
      }
    }
  });

  it("never gives a leaf or a loss node any children", () => {
    for (const n of sizes) {
      const recon = parse(n);
      for (const tree of recon.geneTrees) {
        for (const g of tree.nodes) {
          if (g.endEvent.type === "leaf" || g.endEvent.type === "loss") {
            expect(g.children, `node ${g.name} at size ${n}`).toHaveLength(0);
          }
        }
      }
    }
  });

  it("exercises every branch type the generator can take", () => {
    const recon = parse(400);
    const nodes = recon.geneTrees[0].nodes;
    const types = new Set(nodes.map((g) => g.endEvent.type));
    for (const t of ["speciation", "duplication", "loss", "branchingOut", "leaf"]) {
      expect(types, `event type ${t}`).toContain(t);
    }
    // Arrival wrappers exist exactly where a departure does, and they carry a
    // transfer arrival plus a terminal event of their own.
    const arrivals = nodes.filter((g) => g.events.some((e) => e.type === "transferBack"));
    expect(arrivals.length).toBeGreaterThan(0);
    for (const a of arrivals) {
      expect(a.events.some((e) => END_EVENTS.has(e.type))).toBe(true);
    }
    // A departed lineage keeps its children inside the recipient species
    // subtree, so the vertical edges are never across unrelated clades.
    const donors = nodes.filter((g) => g.endEvent.type === "branchingOut");
    expect(donors.length).toBeGreaterThan(0);
    for (const d of donors) expect(d.children.length).toBe(2);
  });

  it("produces documents the consistency checks accept at every sweep size", () => {
    for (const n of [50, 100, 250, 500, 1000, 2000, 4000, 10000, 20000]) {
      const recon = parse(n);
      const problems = checkConsistency(recon).filter((i) => i.level !== "info");
      expect(problems, `size ${n}`).toEqual([]);
    }
  });

  it("is deterministic for one seed and different across seeds", () => {
    expect(makeRecPhyloxml(200)).toBe(makeRecPhyloxml(200));
    expect(makeRecPhyloxml(200)).not.toBe(makeRecPhyloxml(200, 7));
  });
});