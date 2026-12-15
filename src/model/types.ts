/**
 * Core data model for recPhyloXML reconciliations.
 *
 * A recPhyloXML file contains one species ("upper") tree and one or more
 * reconciled gene ("lower") trees whose nodes are annotated with evolutionary
 * events (speciation, duplication, loss, transfer, ...).
 *
 * These types are the normalized, framework-agnostic representation produced by
 * the parser and consumed by the layout engine.
 */

/** Terminal ("end") event kinds as defined by the recGeneTreeXML schema. */
export type EndEventType =
  | "speciation"
  | "duplication"
  | "loss"
  | "branchingOut"
  | "bifurcationOut"
  | "leaf";

/** All event kinds, including the intermediary transfer-arrival event. */
export type EventType = EndEventType | "transferBack";

/** A single reconciliation event attached to a gene node. */
export interface RecEvent {
  type: EventType;
  /** Species this event happens in (most events). */
  speciesLocation?: string;
  /** For transferBack: the species the lineage arrives into. */
  destinationSpecies?: string;
  timeSlice?: number;
  confidence?: number;
  /** Optional explicit gene name carried by a leaf event. */
  geneName?: string;
}

/**
 * Node/branch-level statistical support (bootstrap, posterior, ...). Distinct
 * from the per-event `confidence` attribute: recPhyloXML carries clade-level
 * `<confidence>` elements and NHX/Newick files carry numeric internal labels or
 * `B=` tags, and none of them describe an EVENT.
 */
export interface NodeSupport {
  value: number;
  /** Declared or inferred kind; "unknown" when the input does not say. */
  type?: "bootstrap" | "posterior" | "alrt" | "unknown";
}

/**
 * A node of the species (host) tree.
 *
 * This is a pure structural description: geometry (x/y/width/laneCount) is
 * produced by the layout engine into a separate `Positions` map keyed by id,
 * never written back here.
 */
export interface SpeciesNode {
  id: string;
  name: string;
  /**
   * True when the input carried no name for this clade and `name` is the
   * parser's internal placeholder. Such a node has NO scientific name: the
   * display layer shows the empty mark and an export writes it back as an
   * unnamed clade instead of turning the placeholder into real data.
   */
  synthetic?: boolean;
  children: SpeciesNode[];
  parent: SpeciesNode | null;
  /** 0-based distance from the root. */
  depth: number;
  /** Optional branch length (from the parent), when the input provides one. */
  branchLength?: number;
  /** Clade-level statistical support (bootstrap / posterior), when provided. */
  support?: NodeSupport;
}

/**
 * A node of a reconciled gene tree.
 *
 * Pure structural description; geometry (x/y/lane) lives in the layout
 * `Positions` map keyed by id, not on the node.
 */
export interface GeneNode {
  id: string;
  name: string;
  children: GeneNode[];
  parent: GeneNode | null;
  /** Ordered events: any transferBack(s) followed by exactly one end event. */
  events: RecEvent[];
  /** Convenience pointer to the terminal event of this node. */
  endEvent: RecEvent;
  /** The species this node is placed in (endEvent.speciesLocation). */
  speciesId: string;
  /** Which gene tree this node belongs to (index into Reconciliation.geneTrees). */
  treeIndex: number;
  /**
   * Optional gene-tree branch length (from the parent), when the input provides
   * one. Preserved on parse and NHX round-trip so downstream analyses and the
   * `useBranchLengths` option are not fed an all-missing column.
   */
  branchLength?: number;
  /** Clade-level statistical support (bootstrap / posterior), when provided. */
  support?: NodeSupport;
}

export interface GeneTree {
  index: number;
  name?: string;
  root: GeneNode;
  /** Flat list of all nodes (parse order), for convenient iteration. */
  nodes: GeneNode[];
}

export interface SpeciesTree {
  root: SpeciesNode;
  /** name -> node, for resolving speciesLocation references. */
  byName: Map<string, SpeciesNode>;
  nodes: SpeciesNode[];
}

/** A complete two-level reconciliation (one species tree + N gene trees). */
export interface Reconciliation {
  species: SpeciesTree;
  geneTrees: GeneTree[];
  /** Non-fatal issues discovered while parsing (unknown refs, etc.). */
  warnings: string[];
}

/**
 * A directed gene transfer: one departure (`branchingOut`) and one arrival
 * (`transferBack`).
 *
 * One edge per arrival event, never one per node or one per donor, so a lineage
 * that arrives several times contributes several edges and each keeps its own
 * donor, recipient, time slice and confidence. Computed by
 * `model/transfers.ts`, which is the only place the donor rule is defined.
 */
export interface TransferEdge {
  id: string;
  /** The departing node (`branchingOut`); may be an ancestor of `to` when the
   *  lineage passed through a bifurcation out of the species tree. */
  from: GeneNode;
  /** The node carrying the arrival event. */
  to: GeneNode;
  treeIndex: number;
  /** 0-based position of this arrival among `to`'s transfer arrivals. */
  arrivalIndex: number;
  /** Species the lineage left. */
  donorSpecies: string;
  /** Species this arrival entered. */
  recipientSpecies: string;
  /** Time slice of this arrival, when the input gives one. */
  timeSlice?: number;
  /** Confidence of this arrival, when the input gives one. */
  confidence?: number;
}
