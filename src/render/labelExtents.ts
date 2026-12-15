/**
 * The exact text the renderer draws for a tip label, and the extents the layout
 * reserves for it.
 *
 * One function builds the string for BOTH the renderer and the layout, so the
 * reserved room is computed from precisely what is painted - including user
 * renames, the 48-character truncation and the "full labels" setting. The
 * layout used to size its band from raw node names, which meant a rename to a
 * long name (or a CJK name, twice as wide per glyph) could still overflow.
 */
import type { GeneNode, Reconciliation } from "../model/types";
import {
  SPECIES_LABEL_GAP,
  type LabelExtents,
  type TierExtent,
} from "../layout/labels";
import type { RenderOptions } from "./options";
import { estimateTextWidth } from "./textMetrics";

/** Characters drawn before a label is truncated (see `geneLabelText`). */
export const LABEL_MAX_CHARS = 48;

/** The empty mark GLOSSARY row 36 fixes for both locales (never translated). */
const EMPTY_MARK = "—";

/** Text of a species tip label: the user's rename, else the taxon name. An
 *  unnamed clade shows the empty mark instead of the parser's internal key. */
export function speciesLabelText(
  node: { name: string; synthetic?: boolean },
  labelOverrides?: Record<string, string>,
): string {
  if (node.synthetic) return EMPTY_MARK;
  return labelOverrides?.[node.name] ?? node.name;
}

/**
 * Text of a gene label (tip or collapsed clade).
 *
 * Rename resolution: a NODE-ID rename (renaming ONE of several same-named
 * labels) wins over the text-keyed override. Long identifiers are truncated to
 * `LABEL_MAX_CHARS` unless `fullLabels` is on; the glyph's tooltip and
 * aria-label carry the whole string, so nothing is lost to a hover.
 */
export function geneLabelText(
  g: GeneNode,
  options: Pick<RenderOptions, "fullLabels">,
  labelOverrides?: Record<string, string>,
  labelOverridesById?: Record<string, string>,
  collapsed?: { count: number; fallback: string },
): string {
  const isLeaf = g.endEvent.type === "leaf";
  const key = isLeaf ? g.endEvent.geneName || g.name : g.name;
  const idOverride = labelOverridesById?.[g.id];
  let name: string;
  if (collapsed) {
    // An unnamed collapsed clade is still a clade, so the drawn text names it
    // with the dictionary's collapsed-clade word rather than a bare ` (2)`.
    const base = key ? (idOverride ?? labelOverrides?.[key] ?? key) : collapsed.fallback;
    name = `${base} ${collapsed.count}`;
  } else {
    name = key ? (idOverride ?? labelOverrides?.[key] ?? key) : "";
  }
  if (!name) return "";
  if (!options.fullLabels && name.length > LABEL_MAX_CHARS) {
    return name.slice(0, LABEL_MAX_CHARS - 1) + "\u2026";
  }
  return name;
}

/** Widest drawn species-tip label, px. */
function speciesMaxWidth(
  recon: Reconciliation,
  options: RenderOptions,
  labelOverrides?: Record<string, string>,
): number {
  let w = 0;
  for (const node of recon.species.nodes) {
    if (node.children.length > 0) continue;
    w = Math.max(w, estimateTextWidth(speciesLabelText(node, labelOverrides), options.speciesLabelStyle.size));
  }
  return w;
}

/** Widest drawn extant-gene tip label, px. */
function geneTipMaxWidth(
  recon: Reconciliation,
  options: RenderOptions,
  labelOverrides?: Record<string, string>,
  labelOverridesById?: Record<string, string>,
): number {
  let w = 0;
  for (const tree of recon.geneTrees) {
    for (const g of tree.nodes) {
      if (g.endEvent.type !== "leaf") continue;
      const text = geneLabelText(g, options, labelOverrides, labelOverridesById);
      if (!text) continue;
      w = Math.max(w, estimateTextWidth(text, options.geneTipLabelStyle.size));
    }
  }
  return w;
}

/**
 * Everything the layout needs to reserve room for the tip labels.
 *
 * `shown` follows the render options only: on-screen zoom may drop labels at a
 * low detail level, but an export always draws them, and a canvas that shrinks
 * while zoomed out would make panning feel like the drawing drifted.
 */
export function labelExtentsFor(
  recon: Reconciliation,
  options: RenderOptions,
  labelOverrides?: Record<string, string>,
  labelOverridesById?: Record<string, string>,
  annotations?: Record<string, { text: string }>,
): LabelExtents {
  const species: TierExtent = {
    size: options.speciesLabelStyle.size,
    angle: options.speciesLabelStyle.angle,
    gap: SPECIES_LABEL_GAP,
    offset: options.speciesLabelStyle.offset,
    maxWidth: speciesMaxWidth(recon, options, labelOverrides),
    shown: options.showSpeciesLabels,
  };
  const geneTip: TierExtent = {
    size: options.geneTipLabelStyle.size,
    angle: options.geneTipLabelStyle.angle,
    // The gene tip label starts just outside the glyph itself.
    gap: options.symbolSize + 6,
    offset: options.geneTipLabelStyle.offset,
    maxWidth: geneTipMaxWidth(recon, options, labelOverrides, labelOverridesById),
    shown: options.showGeneLabels,
  };
  return { species, geneTip, ...annotationExtent(annotations) };
}

/** Width and line count of the widest note, so the canvas can hold it. */
function annotationExtent(annotations?: Record<string, { text: string }>): {
  annotationWidth?: number;
  annotationLines?: number;
} {
  if (!annotations) return {};
  let width = 0;
  let lines = 0;
  for (const note of Object.values(annotations)) {
    const parts = note.text ? note.text.split(/\r?\n/) : [];
    lines = Math.max(lines, parts.length);
    for (const line of parts) width = Math.max(width, estimateTextWidth(line, 11));
  }
  return width > 0 ? { annotationWidth: width, annotationLines: lines } : {};
}
