/**
 * Single source of truth for the application version shown in the About
 * dialog, exported metadata, CSV provenance lines and diagnostics.
 * Keep in sync with package.json / CITATION.cff (the release step bumps all).
 */
export const APP_VERSION = "0.3.1";

/** The app name, for titles and provenance strings. */
export const APP_NAME = "PhyloRecViewer";

/** The current release. The working tree may be ahead of it. */
export const ARCHIVED_RELEASE = "v0.3.1";
/**
 * The immutable version DOI of the archived release named above. v0.3.1 is
 * deposited right after the tag; until its own DOI exists this points at the
 * previous version's, and the deposit step replaces it. The concept DOI
 * 10.5281/zenodo.23053317 resolves to the newest deposit either way.
 */
export const ARCHIVED_DOI = "10.5281/zenodo.25008969";
export const APP_CITATION =
  `Zeng, Z., & Wang, Y. (2026). ${APP_NAME} (${ARCHIVED_RELEASE}) [Computer software]. ` +
  `Zenodo. https://doi.org/${ARCHIVED_DOI}`;
