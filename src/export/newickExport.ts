/**
 * Reverse export: serialize a reconciled gene tree back to NHX so it can feed
 * downstream Newick/NHX-consuming tools - and be re-read by this app without
 * losing events.
 *
 * Dialect (read back by parser/nhx.ts). This is a superset of classic NHX; a
 * reader that only understands S/D will still open the tree but will treat
 * transfers and losses as ordinary tips, so this dialect is NOT a universal
 * exchange format. recPhyloXML is the app's full-fidelity export - the export menu
 * offers it first, and the NHX item discloses what a given document would lose.
 *   S=<species>          species (`S=?` when the node has none)
 *   D=Y|N                duplication
 *   L=Y                  gene loss
 *   BO=Y / BC=Y          branching-out / bifurcation-out transfer donor
 *   TB=<donor>|<recipient>   first transfer-back arrival (TB2…TBn: further ones;
 *                        `?` marks a donor/recipient the input does not state)
 *   TS=<n> / CN=<n>      terminal-event timeSlice / confidence
 *   BL=<number>          gene-tree branch length (redundant with :length)
 * A node without any event tag falls back to leaf / speciation by structure.
 * When several event tags compete on one node (e.g. D=Y together with L=Y) the
 * winner is chosen with the SAME precedence the recPhyloXML reader uses
 * (duplication > loss > branchingOut > bifurcationOut) and a warning names the
 * conflict.
 */
import type { GeneNode, Reconciliation } from "../model/types";
import { resolveDonor } from "../model/transfers";
import { encodeNhxValue } from "../parser/newick";

/** Characters that must not appear bare in a Newick label. */
const LABEL_UNSAFE = /[\s(),:;[\]'"@&]/;

/** Quote a label per the Newick convention (wrap in '...', double inner ''). */
function safeLabel(name: string): string {
  if (!name) return "";
  if (LABEL_UNSAFE.test(name)) return "'" + name.replace(/'/g, "''") + "'";
  return name;
}

/**
 * Resolve the species an NHX `S=` tag is written from.
 *
 * NHX re-import requires EVERY internal node to carry `S=` (that is how the
 * species tree is reconstructed), so an INTERNAL node whose model species is
 * empty falls back to its parent's species - the vertical-inheritance reading.
 *
 * A LEAF is different: its species is data, and inheriting it would invent a
 * placement the input never stated. An exported `x[&&NHX:S=R]` reads back as
 * "x sits in R", silently turning an unplaced tip into a real placement. Leaves
 * therefore keep "no species", which the dialect writes as the `?` placeholder.
 */
function speciesTagFor(node: GeneNode): string | null {
  if (node.speciesId) return node.speciesId;
  if (node.children.length === 0) return null;
  let p = node.parent;
  while (p) {
    if (p.speciesId) return p.speciesId;
    p = p.parent;
  }
  return null;
}

/**
 * Escape the inside of a quoted NHX value: the BACKSLASH first, then each quote
 * type. Escaping quotes without escaping backslashes leaves the closing quote
 * ambiguous for any reader that unescapes while it scans: a name ending in `\`
 * (e.g. `"A\`) is written `"\"A\"`, which reads back as an unterminated string,
 * and a literal `\"` inside a name is indistinguishable from an escaped quote.
 * Writing `\` as `\\` removes both ambiguities; `parser/nhx.ts` undoes the same
 * three escapes in one pass, so the value still round-trips here.
 */
function escapeQuoted(v: string): string {
  return v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/'/g, "\\'");
}

/**
 * Encode a species value for `S=`.
 *
 * `parser/nhx.ts` strips ONE pair of wrapping quotes from a species value, which
 * is what lets third-party writers spell `S="E. coli"`. A species literally
 * named `"A"` - quotes and all - must therefore be written quoted AND escaped,
 * or the reader's unquoting turns it into `A`.
 */
function speciesValue(v: string): string {
  const encoded = encodeNhxValue(v);
  if (!/^["']/.test(encoded) && !/["']$/.test(encoded)) return encoded;
  return `"${escapeQuoted(encoded)}"`;
}

/** The `?` placeholder `parser/nhx.ts` reads back as "absent" (GLOSSARY row 36:
 *  never a visible empty mark, only a machine-readable one inside a file). */
const ABSENT = "?";

function nodeToNhx(node: GeneNode): string {
  const children = node.children.length
    ? "(" + node.children.map(nodeToNhx).join(",") + ")"
    : "";
  const label = safeLabel(node.endEvent.geneName || node.name || "");
  const tags: string[] = [];
  const species = speciesTagFor(node);
  // An unknown species is written as the `?` placeholder rather than guessed:
  // the reader maps it back to "no species", so the node stays unplaced instead
  // of being silently moved into an ancestor's species.
  tags.push(`S=${species ? speciesValue(species) : ABSENT}`);
  const type = node.endEvent.type;
  tags.push(`D=${type === "duplication" ? "Y" : "N"}`);
  if (type === "loss") tags.push("L=Y");
  if (type === "branchingOut") tags.push("BO=Y");
  if (type === "bifurcationOut") tags.push("BC=Y");
  // Every arrival gets its own tag: TB= carries the first, TB2, TB3, … the rest,
  // so a node with multiple transfer arrivals round-trips one-for-one. Donor
  // and recipient are encoded SEPARATELY and joined with a bare `|`, so a
  // species value containing a pipe cannot corrupt the donor/recipient split.
  const arrivals = node.events.filter((e) => e.type === "transferBack");
  // The donor lineage is the `branchingOut` above the arrival (see
  // model/transfers.ts, the single donor rule): recPhyloXML files name it on the
  // departure node, not on the arrival event, so reading only the event's own
  // speciesLocation dropped every donor a recPhyloXML document actually states.
  const resolvedDonor = arrivals.some((a) => !a.speciesLocation) ? resolveDonor(node) : null;
  arrivals.forEach((transferBack, i) => {
    // A donor the input never states stays unknown: writing the parent's species
    // defined a donor the file did not have, and the re-import then showed a
    // transfer that did not exist.
    const structuralDonor = resolvedDonor
      ? resolvedDonor.speciesId || resolvedDonor.endEvent.speciesLocation || ""
      : "";
    const donor = transferBack.speciesLocation ?? (structuralDonor || ABSENT);
    const recipient = transferBack.destinationSpecies ?? node.speciesId ?? ABSENT;
    tags.push(
      `${i === 0 ? "TB" : `TB${i + 1}`}=${encodeNhxValue(donor)}|${encodeNhxValue(recipient)}`,
    );
  });
  if (node.endEvent.timeSlice != null) tags.push(`TS=${node.endEvent.timeSlice}`);
  if (node.endEvent.confidence != null) tags.push(`CN=${node.endEvent.confidence}`);
  if (node.support) tags.push(`B=${node.support.value}`);
  // The branch length is written in the STANDARD Newick `:length` position AND
  // as the redundant BL= tag, so both standard readers and this app's dialect
  // see the same value.
  const hasLength = node.branchLength != null && Number.isFinite(node.branchLength);
  const lengthSuffix = hasLength ? `:${node.branchLength}` : "";
  if (hasLength) tags.push(`BL=${node.branchLength}`);
  return `${children}${label}[&&NHX:${tags.join(":")}]${lengthSuffix}`;
}

/** Serialize every gene tree of a reconciliation to one NHX line each.
 *
 *  Throws when the document holds no gene tree at all: the old code emitted a
 *  bare newline, which "saved" an empty file that could not be opened again.
 *  A document without a gene tree has nothing NHX can express. */
export function reconToNhx(recon: Reconciliation): string {
  if (recon.geneTrees.length === 0) {
    throw new Error(
      "This document contains no gene tree, so there is nothing to write as NHX. Open a document with a reconciled gene tree, or export the species tree separately.",
    );
  }
  return (
    recon.geneTrees.map((t) => `${nodeToNhx(t.root)};`).join("\n") + "\n"
  );
}
