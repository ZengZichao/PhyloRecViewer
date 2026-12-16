/**
 * Text measurement shared by the renderer, the export canvas estimate and the
 * layout's label reservation.
 *
 * There is no font metrics API available to a pure SVG renderer (and measuring
 * would force a DOM round-trip on every layout), so widths are estimated from
 * the characters themselves. One module for that estimate means the space the
 * layout reserves, the space the export canvas reserves and the space the menu
 * promises cannot drift apart.
 */
export function estimateTextWidth(text: string, fontSize: number): number {
  let w = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    const wide = code >= 0x2e80 && code <= 0xff60; // the CJK / full-width ranges
    w += fontSize * (wide ? 1 : 0.6);
  }
  return w;
}
