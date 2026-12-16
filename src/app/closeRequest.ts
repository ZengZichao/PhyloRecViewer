/**
 * The ONE way to close a document tab.
 *
 * A tab can be closed from the tab bar's × button, its context menu, its
 * keyboard handler, `⌘/Ctrl+W`, the File menu and the document-level Delete
 * key. Earlier only the × (and the context menu) asked before dropping unsaved
 * work, so the same action silently lost edits depending on which control the
 * user reached for - and closing the LAST tab did not merely close a view, it
 * reset the whole workspace to blank.
 */
import { translations } from "../i18n";
import { isDocDirty, useStore } from "../state/store";

/**
 * Close `id` after asking the user, when that tab holds unsaved edits.
 * Returns true when the tab was closed, false when the user cancelled.
 *
 * The confirmation is asked BEFORE any state is touched: the single-tab close
 * path resets the workspace to a blank document, so a question asked afterwards
 * would be asked about work that is already gone.
 */
export function requestCloseTab(id: string): boolean {
  const s = useStore.getState();
  // The active document's live state lives in the flat fields; a background
  // tab's copy lives in `docs`.
  const doc = id === s.activeTabId ? { editSeq: s.editSeq, savedSeq: s.savedSeq } : s.docs[id];
  if (doc && isDocDirty(doc)) {
    const dict = translations[s.locale];
    if (!window.confirm(`${dict.closeConfirmTitle}\n\n${dict.closeConfirmBody}`)) return false;
  }
  s.closeTab(id);
  return true;
}
