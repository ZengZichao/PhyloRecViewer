/**
 * Geometry of the two tiers of TIP labels (species names and extant-gene
 * names), expressed as numbers the LAYOUT can reserve room for.
 *
 * Why this module exists: labels are not part of the tree geometry, so the
 * layout used to guess. It reserved a fixed `200 + chars * 6` band, scaled only
 * by its own `labelFontPx`, and never learned the label ANGLE, the user's
 * per-label OFFSET, the per-label renames, or the fact that a horizontal label
 * needs width rather than height. Raising the species label size in the
 * sidebar therefore clipped long names off the canvas, and switching labels to
 * horizontal clipped them off the right edge instead.
 *
 * The renderer and the layout both go through this module, so the tier the
 * renderer draws and the room the layout reserves cannot disagree.
 */

/** One tier of tip labels, in the numbers a layout needs. */
export interface TierExtent {
  /** Font size the label is drawn at, px. */
  size: number;
  /** Rotation in degrees; 0 = horizontal, -90 = reading upward. */
  angle: number;
  /** Distance from the tip to the label's anchor, px (glyph gap only). */
  gap: number;
  /** The user's "push the label further out" setting, px. */
  offset: number;
  /** Widest label of this tier, in px at `size`. */
  maxWidth: number;
  /** Whether this tier is drawn at all. */
  shown: boolean;
}

export interface LabelExtents {
  species: TierExtent;
  geneTip: TierExtent;
  /**
   * Widest note drawn beside a gene node, px (0 / absent = no notes). A note is
   * not a tree element, so without this the export canvas stayed as wide as the
   * tree and a long note was cropped at the right edge.
   */
  annotationWidth?: number;
  /** Line count of the tallest note (a note may span several lines). */
  annotationLines?: number;
}

/** Line height of a note, px: it is drawn at font size 11 (Scene). */
export const ANNOTATION_LINE_HEIGHT = 14;
/** Note font size, px (Scene). */
const ANNOTATION_SIZE = 11;

/** Default distance from a species tip to its label anchor, px (renderer). */
export const SPECIES_LABEL_GAP = 14;
/** Ceiling on how far the gene-tip tier may push the species tier down, px. */
const GENE_TIER_CAP = 180;

/** How far the text reaches BELOW a centred anchor at this rotation, px. */
export function labelVertical(t: TierExtent): number {
  const rad = (Math.abs(t.angle) * Math.PI) / 180;
  // The anchor is the text's midpoint (tip labels read outward), so half the
  // width sits on each side of it; only the vertical part of that half shows up
  // as downward extent.
  return t.size * 0.75 + Math.sin(rad) * (t.maxWidth / 2);
}

/** How far the text reaches SIDEWAYS from a centred anchor, px. */
export function labelHorizontal(t: TierExtent): number {
  const rad = (Math.abs(t.angle) * Math.PI) / 180;
  return t.size * 0.5 + Math.cos(rad) * (t.maxWidth / 2);
}

/** Distance from a species tip to the species label anchor, px.
 *  Species names sit on a second tier below the gene-tip labels when those are
 *  drawn, so this is the gene tier's width, not a character count. */
export function speciesLabelDy(e: LabelExtents): number {
  return e.species.gap + (e.geneTip.shown ? Math.min(GENE_TIER_CAP, e.geneTip.maxWidth) : 0);
}

/** Room a layout must reserve BELOW the deepest tip, px. */
export function labelBottomSpace(e: LabelExtents): number {
  const gene = e.geneTip.shown
    ? e.geneTip.gap + e.geneTip.offset + labelVertical(e.geneTip)
    : 0;
  const species = e.species.shown
    ? speciesLabelDy(e) + e.species.offset + labelVertical(e.species)
    : 0;
  // A multi-line note is centred on its node, so half of it hangs below.
  const note = e.annotationLines && e.annotationLines > 1
    ? ((e.annotationLines - 1) * ANNOTATION_LINE_HEIGHT) / 2 + ANNOTATION_SIZE / 2
    : 0;
  return Math.max(gene, species, 0) + note;
}

/** Extra room a layout must reserve on EACH SIDE, px, for labels that reach
 *  sideways (a horizontal label is wider than the tree is tall, and a note sits
 *  beside its node). */
export function labelSideSpace(e: LabelExtents): number {
  const widest = Math.max(
    e.species.shown ? labelHorizontal(e.species) : 0,
    e.geneTip.shown ? labelHorizontal(e.geneTip) : 0,
  );
  // The note starts one ring plus a small gap right of the node centre.
  const note = e.annotationWidth ? e.geneTip.gap + 3 + e.annotationWidth : 0;
  return Math.max(0, Math.ceil(Math.max(widest, note)));
}
