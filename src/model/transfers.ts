/**
 * The single transfer resolver shared by every module that needs to know which
 * gene lineage donated a horizontal transfer.
 *
 * recPhyloXML writes a transfer as two events (Duchemin et al. 2018):
 *
 *   <eventsRec><branchingOut speciesLocation="C"/></eventsRec>   the departure
 *   <eventsRec><transferBack destinationSpecies="B"/></eventsRec> the arrival
 *
 * `branchingOut` is therefore the ONLY transfer donor: "a gene lineage splits
 * and one gene copy exits the species tree branch while the other gene copy
 * remains in the species branch". A `bifurcationOut` is *not* a donor - it is
 * "a bifurcation in the gene tree that would happen while the gene evolves
 * along an unsampled/extinct species" - so it may sit BETWEEN a departure and
 * the arrival that eventually re-enters the sampled tree. The reference
 * distribution's own ALE conversion (testFiles/testAleTree.nwk.xml) has exactly
 * that shape:
 *
 *   branchingOut                departure from species g
 *   └── bifurcationOut          split inside the unsampled lineage
 *       ├── transferBack → d    arrival in d
 *       └── transferBack → 3    arrival in 3
 *
 * Layout, statistics, comparison, export and the consistency checks all call
 * the functions below, so one input can no longer be drawn as a transfer by one
 * module and rejected as unpaired by another. A previous version resolved the
 * donor in the layout module (direct parent only) and, differently, in the
 * consistency checker (any descendant of a donor), which is the inconsistency
 * this module removes.
 */
import type { GeneNode, RecEvent, Reconciliation, TransferEdge } from "./types";

/** Whether a gene node's terminal event is a transfer departure. */
export function isTransferDonor(g: GeneNode | null): boolean {
  return !!g && g.endEvent.type === "branchingOut";
}

/**
 * Whether a gene node is a split inside an unsampled lineage. Such a node can
 * stand between a departure and its arrivals, and is not itself a donor.
 */
export function isOutOfTreeBifurcation(g: GeneNode | null): boolean {
  return !!g && g.endEvent.type === "bifurcationOut";
}

/** The transfer-arrival events of a node, in file order. */
export function transferArrivals(g: GeneNode): RecEvent[] {
  return g.events.filter((e) => e.type === "transferBack");
}

/** Whether a gene node carries at least one transfer arrival. */
export function hasTransferArrival(g: GeneNode): boolean {
  return g.events.some((e) => e.type === "transferBack");
}

/**
 * The donor of the arrival recorded on `arrival`, or null when there is none.
 *
 * Walks up from the arrival: an out-of-tree bifurcation is walked through (the
 * lineage was already travelling outside the sampled tree), the first
 * `branchingOut` is the donor, and any other event means the arrival is not
 * attached to a departure. A direct parent relation is therefore the common
 * case, not the only accepted one.
 */
export function resolveDonor(arrival: GeneNode): GeneNode | null {
  let cur: GeneNode | null = arrival.parent;
  while (cur) {
    if (isTransferDonor(cur)) return cur;
    if (!isOutOfTreeBifurcation(cur)) return null;
    cur = cur.parent;
  }
  return null;
}

/** The gene-node ids on the departed path from the donor's child down to `to`. */
export function departureIdsFor(donor: GeneNode, to: GeneNode): string[] {
  const out: string[] = [];
  let cur: GeneNode | null = to;
  while (cur && cur !== donor) {
    out.push(cur.id);
    cur = cur.parent;
  }
  return out;
}

/** Species a node is placed in, or "" when the input does not say. */
function speciesOf(g: GeneNode): string {
  return g.speciesId || g.endEvent.speciesLocation || "";
}

/** Species an arrival event enters. */
function recipientOf(arrival: RecEvent, node: GeneNode): string {
  return arrival.destinationSpecies ?? speciesOf(node);
}

/**
 * Derive one directed transfer edge per arrival event.
 *
 * Edges are emitted in gene-tree order, and `arrivalIndex` numbers the arrivals
 * of one node so a clade with several outgoing transfers contributes one edge
 * each - never one merged edge. An arrival with no donor above it produces no
 * edge; `checkConsistency` reports it.
 */
export function computeTransfers(recon: Reconciliation): TransferEdge[] {
  const edges: TransferEdge[] = [];
  for (const tree of recon.geneTrees) {
    for (const g of tree.nodes) {
      const arrivals = transferArrivals(g);
      if (arrivals.length === 0) continue;
      const donor = resolveDonor(g);
      if (!donor) continue;
      const donorSpecies = speciesOf(donor);
      arrivals.forEach((arrival, i) => {
        edges.push({
          id: `t_${g.id}_${i}`,
          from: donor,
          to: g,
          treeIndex: tree.index,
          arrivalIndex: i,
          donorSpecies,
          recipientSpecies: recipientOf(arrival, g),
          timeSlice: arrival.timeSlice,
          confidence: arrival.confidence,
        });
      });
    }
  }
  return edges;
}

/**
 * Gene nodes whose vertical edge must not be drawn because it is the path a
 * departing lineage takes out of its species (the transfer arc represents it).
 *
 * This covers both the arrival nodes themselves and any out-of-tree
 * bifurcation the lineage passed through on the way.
 */
export function departureNodeIds(transfers: TransferEdge[]): Set<string> {
  const out = new Set<string>();
  for (const t of transfers) {
    for (const id of departureIdsFor(t.from, t.to)) out.add(id);
  }
  return out;
}