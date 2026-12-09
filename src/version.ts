/**
 * Single source of truth for the application version shown in the About
 * dialog, exported metadata, CSV provenance lines and diagnostics.
 * Keep in sync with package.json / CITATION.cff (the release step bumps all).
 */
export const APP_VERSION = "0.3.0";

/** The app name, for titles and provenance strings. */
export const APP_NAME = "PhyloRecViewer";

/** The current release. The working tree may be ahead of it. */
export const ARCHIVED_RELEASE = "v0.3.0";
/**
 * Concept DOI: it always resolves to the newest deposit, so it stays correct
 * for v0.3.0 once that deposit exists. The per-version DOI of v0.3.0 is issued
 * with the deposit and is quoted in the manuscript and CITATION.cff.
 */
export const ARCHIVED_DOI = "10.5281/zenodo.23053317";
export const APP_CITATION =
  `Zeng, Z., & Wang, Y. (2026). ${APP_NAME} (${ARCHIVED_RELEASE}) [Computer software]. ` +
  `Zenodo. https://doi.org/${ARCHIVED_DOI}`;
