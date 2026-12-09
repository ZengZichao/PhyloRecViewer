/**
 * Deterministic synthetic reconciliations used by the benchmark sweep.
 *
 * These inputs are generated, not observed: they exist to measure how the
 * parser, the layout engine and the SVG serializer behave as one gene family
 * grows against a fixed species tree. The tables under `data/` report the
 * MEASURED node counts, so what the manuscript documents always matches what
 * was actually generated.
 *
 * The generator has to produce reconciliations that the application's own
 * consistency checks accept, because `scripts/measure.ts` refuses to measure a
 * document that reports an error. Two rules follow from that and from
 * recPhyloXML itself:
 *
 *   1. A gene node's vertical children stay inside its own species subtree, so
 *      a speciation in species S splits into S's two daughter species and a
 *      duplication keeps both children in S.
 *   2. A transfer departure (`branchingOut`) is a binary split: one child stays
 *      in the donor species, the other is the departing lineage, whose root
 *      carries the `transferBack` arrival and then continues inside the
 *      recipient species. The arrival node therefore has a terminal event of
 *      its own (a `speciation`, or a `leaf` when the lineage ends there) — an
 *      earlier version emitted the arrival wrapper with no terminal event,
 *      which the parser turned into a `leaf` with children and the consistency
 *      checks then correctly reported as an error.
 *
 * `scripts/synthetic.ts` is imported by the measurement script and by
 * `src/test/synthetic-generator.test.ts`, which asserts those rules directly.
 */

/** One species-tree node: a name and its children (none for an extant species). */
export interface SyntheticSpecies {
  name: string;
  children: SyntheticSpecies[];
}

export interface SyntheticSpeciesTree {
  root: SyntheticSpecies;
  /** Every node, pre-order (parents before children). */
  nodes: SyntheticSpecies[];
  /** Extant species only. */
  leaves: SyntheticSpecies[];
  /** Name of every node's parent; the root is absent. */
  parentOf: Map<string, string>;
  xml: string;
}

/** Deterministic PRNG so every run of the measurement script uses the same input. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A balanced binary species tree over `nLeaves` tips named Species1..SpeciesN. */
export function makeSpeciesTree(nLeaves: number): SyntheticSpeciesTree {
  const names = Array.from({ length: nLeaves }, (_, i) => `Species${i + 1}`);
  let internal = 0;
  const build = (group: string[]): SyntheticSpecies => {
    if (group.length === 1) return { name: group[0], children: [] };
    const mid = Math.floor(group.length / 2);
    return {
      name: `I${++internal}`,
      children: [build(group.slice(0, mid)), build(group.slice(mid))],
    };
  };
  const root = build(names);

  const nodes: SyntheticSpecies[] = [];
  const parentOf = new Map<string, string>();
  const walk = (n: SyntheticSpecies, parent?: SyntheticSpecies): void => {
    nodes.push(n);
    if (parent) parentOf.set(n.name, parent.name);
    for (const c of n.children) walk(c, n);
  };
  walk(root);

  const toXml = (n: SyntheticSpecies): string =>
    n.children.length === 0
      ? `<clade><name>${n.name}</name></clade>`
      : `<clade><name>${n.name}</name>${n.children.map(toXml).join("")}</clade>`;

  return {
    root,
    nodes,
    leaves: nodes.filter((n) => n.children.length === 0),
    parentOf,
    xml: `<phylogeny rooted="true">${toXml(root)}</phylogeny>`,
  };
}

/** Ancestor names of a species, nearest first. */
function ancestorsOf(tree: SyntheticSpeciesTree, name: string): string[] {
  const out: string[] = [];
  for (let p = tree.parentOf.get(name); p; p = tree.parentOf.get(p)) out.push(p);
  return out;
}

/** Split `budget` into two child budgets, both at least 1. */
function splitBudget(budget: number): [number, number] {
  const first = Math.max(1, Math.floor((budget - 1) * 0.45));
  return [first, Math.max(1, budget - 1 - first)];
}

/**
 * One gene tree with approximately `nGeneNodes` clades on a fixed 32-species
 * tree, as recPhyloXML.
 *
 * The count is not exactly the requested size: the departing lineage of a
 * transfer writes one extra arrival clade that is not charged against the
 * budget, so a requested 50 arrives slightly larger and 20,000 arrives as
 * roughly 23,700. The measured counts are what the tables report.
 */
export function makeRecPhyloxml(nGeneNodes: number, seed = 42): string {
  const rng = mulberry32(seed);
  const sp = makeSpeciesTree(32);
  let geneId = 0;

  // A terminal event is a `leaf` only in an extant species; anywhere else the
  // lineage ends as a loss, because an extant gene cannot sit on an internal
  // branch.
  const terminalEvent = (node: SyntheticSpecies): string =>
    `<eventsRec><${node.children.length === 0 ? "leaf" : "loss"} speciesLocation="${node.name}"/></eventsRec>`;

  /**
   * The departing lineage: its root carries the arrival, then continues in the
   * recipient species with a terminal event of its own. No node is ever left
   * without one.
   */
  const arrival = (dest: SyntheticSpecies, budget: number): string => {
    const id = geneId++;
    const head =
      `<clade><name>g${id}t</name><eventsRec>` +
      `<transferBack destinationSpecies="${dest.name}"/>`;
    if (budget <= 1) {
      // The lineage ends where it arrived. An extant gene (a `leaf`) is only
      // possible in an extant species; in an internal one the lineage is lost.
      const end =
        dest.children.length === 0
          ? `<leaf speciesLocation="${dest.name}" geneName="GEN${id}"/>`
          : `<loss speciesLocation="${dest.name}"/>`;
      return `${head}${end}</eventsRec></clade>`;
    }
    const [b1, b2] = splitBudget(budget);
    if (dest.children.length === 2) {
      // After the arrival the lineage speciates in the recipient species.
      const [c1, c2] = dest.children;
      return (
        `${head}<speciation speciesLocation="${dest.name}"/></eventsRec>` +
        `${gene(c1, b1)}${gene(c2, b2)}</clade>`
      );
    }
    // An extant recipient cannot speciate, so the arrived copy duplicates.
    return (
      `${head}<duplication speciesLocation="${dest.name}"/></eventsRec>` +
      `${gene(dest, b1)}${gene(dest, b2)}</clade>`
    );
  };

  /** A destination that is neither the donor species nor one of its ancestors. */
  const pickDestination = (donor: SyntheticSpecies): SyntheticSpecies | null => {
    const forbidden = new Set<string>([donor.name, ...ancestorsOf(sp, donor.name)]);
    const candidates = sp.nodes.filter((n) => !forbidden.has(n.name));
    if (candidates.length === 0) return null;
    return candidates[Math.floor(rng() * candidates.length)];
  };

  const gene = (here: SyntheticSpecies, budget: number): string => {
    const id = geneId++;
    const name = `g${id}`;
    if (budget <= 1) {
      return `<clade><name>${name}</name>${terminalEvent(here)}</clade>`;
    }
    const r = rng();

    // Speciation: split into the two daughter species of the current one.
    if (here.children.length === 2 && r < 0.62) {
      const [b1, b2] = splitBudget(budget);
      const [c1, c2] = here.children;
      return (
        `<clade><name>${name}</name>` +
        `<eventsRec><speciation speciesLocation="${here.name}"/></eventsRec>` +
        `${gene(c1, b1)}${gene(c2, b2)}</clade>`
      );
    }

    const duplication = (): string => {
      const [b1, b2] = splitBudget(budget);
      return (
        `<clade><name>${name}</name>` +
        `<eventsRec><duplication speciesLocation="${here.name}"/></eventsRec>` +
        `${gene(here, b1)}${gene(here, b2)}</clade>`
      );
    };

    // Duplication: both children stay in this species.
    if (r < 0.82) return duplication();

    const dest = pickDestination(here);
    if (!dest) return duplication();

    // Transfer: one child keeps the donor species, the other departs.
    const keptBudget = Math.max(1, Math.floor((budget - 1) * 0.4));
    const arrivalBudget = Math.max(1, budget - 1 - keptBudget);
    return (
      `<clade><name>${name}</name>` +
      `<eventsRec><branchingOut speciesLocation="${here.name}"/></eventsRec>` +
      `${gene(here, keptBudget)}${arrival(dest, arrivalBudget)}</clade>`
    );
  };

  const geneTree = gene(sp.root, nGeneNodes);
  return (
    `<recPhylo><spTree>${sp.xml}</spTree>` +
    `<recGeneTree><phylogeny rooted="true">${geneTree}</phylogeny></recGeneTree>` +
    `</recPhylo>`
  );
}