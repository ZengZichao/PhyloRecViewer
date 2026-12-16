import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { localizeDiagnostic } from "../i18nDiagnostics";
import { countLabel, htmlLang, useT } from "../i18n";
import type { LayoutResult } from "../layout";
import {
  DEFAULT_PNG_DPI,
  exportPdf,
  exportPng,
  exportSvg,
  renderPdfBlob,
  renderPngBlob,
  PNG_DPI_CHOICES,
  sceneToInteractiveHtml,
  sceneToSvgString,
  buildDocSvg,
  estimateDocSize,
  type ExportDoc,
  type ExportLegendConfig,
} from "../export/exporters";
import { reconToRecPhyloXml, nhxExportLosses } from "../export/recPhyloXmlExport";
import {
  desktopOpenText,
  desktopOpenTextMany,
  desktopSaveBinary,
  desktopSaveText,
  isTauri,
} from "../platform/desktop";
import { themes, geneColor } from "../render/theme";
import { reconToNhx } from "../export/newickExport";
import { parseSession, serializeSession } from "../session";
import { parseSpeciesTree } from "../parser/speciesTree";
import { samples } from "../samples";
import { useStore } from "../state/store";
import { restoreSessionData, sessionDataOfStore } from "../state/autosave";
import { useGlobalShortcuts, isTextInput, useFocusTrap, usePresence } from "./hooks";
import { requestCloseTab } from "./closeRequest";
import { Icon } from "./Icon";
import { baseName } from "./export-names";
import { APP_CITATION, APP_NAME, APP_VERSION } from "../version";

/** Platform-aware modifier key label: "⌘" on macOS, "Ctrl" elsewhere. */
const modKey = (() => {
  if (typeof navigator !== "undefined") {
    const ua = navigator.userAgent.toLowerCase();
    if (ua.includes("mac") || ua.includes("iphone") || ua.includes("ipad")) return "⌘";
  }
  return "Ctrl";
})();


/** One drawing pane the menu bar can export (supplied by App, per view mode). */
export interface ExportPane {
  result: LayoutResult;
  highlight: Set<string> | null;
  /** Nodes to keep when "show only matches" is active. */
  hideOutside?: Set<string> | null;
  /** User label renames to carry into the export. */
  labelOverrides?: Record<string, string>;
  /** Per-node renames (one of several same-named labels). */
  labelOverridesById?: Record<string, string>;
  title?: string;
  /** Gene-family colours for THIS pane. Compare mode keeps its own colour map,
   *  so without this both panes (and the shared legend) used the primary map and
   *  the second pane's families were drawn in the first pane's colours. */
  geneColors?: Record<number, string>;
}

/**
 * A button that opens a small popup menu. Closes on outside click, Escape, or
 * when an item calls the `close` callback passed to the render-prop children.
 * Escape returns focus to the trigger button instead of dropping it on body.
 */
/** Top-level menus currently open, by their Dropdown uid. Shared module state:
 *  hover-switching only makes sense when one of them is already open. */
const openMenus = new Set<string>();

function Dropdown({
  label,
  title,
  ariaLabel,
  disabled,
  id,
  children,
}: {
  label: ReactNode;
  title?: string;
  ariaLabel: string;
  disabled?: boolean;
  id?: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const uid = useId();
  const hoverOpened = useRef(false);
  // Standard menu-bar behaviour: once a menu is open, moving the pointer to
  // another top-level item switches to it. Hovering does nothing while NO menu
  // is open, so the trigger's click still opens it (a hover-then-click would
  // otherwise toggle it straight back shut).
  useEffect(() => {
    if (open) openMenus.add(uid);
    else openMenus.delete(uid);
    return () => {
      openMenus.delete(uid);
    };
  }, [open, uid]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onEnter = () => {
      if (openMenus.size > 0 && !openMenus.has(uid)) {
        document.dispatchEvent(new CustomEvent("rpv:menu-hover", { detail: uid }));
      }
    };
    el.addEventListener("pointerenter", onEnter);
    return () => el.removeEventListener("pointerenter", onEnter);
  }, [uid]);
  useEffect(() => {
    const onHover = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail === uid) {
        // Remember that hover (not a click) opened this menu, so the click
        // that follows the pointer does not immediately toggle it shut.
        hoverOpened.current = true;
        setOpen(true);
      } else {
        setOpen(false);
      }
    };
    document.addEventListener("rpv:menu-hover", onHover);
    return () => document.removeEventListener("rpv:menu-hover", onHover);
  }, [uid]);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        // Focus must go back to the trigger: it used to fall to <body>, so a
        // keyboard user lost their place in the menu bar.
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const menuRef = useRef<HTMLDivElement>(null);
  // A role="menu" full of bare buttons needs arrow navigation to be readable
  // for assistive tech and usable from the keyboard: label the items,
  // move between them with the arrow keys / Home / End, and start on the first
  // item when the menu opens.
  useEffect(() => {
    if (!open) return;
    const root = menuRef.current;
    if (!root) return;
    for (const b of root.querySelectorAll("button")) b.setAttribute("role", "menuitem");
    const items = () =>
      Array.from(root.querySelectorAll<HTMLElement>("button, input, select"));
    items()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      const list = items();
      if (list.length === 0) return;
      const i = list.indexOf(e.target as HTMLElement);
      const at = i < 0 ? 0 : i;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        list[(at + step + list.length) % list.length]?.focus();
      } else if (e.key === "Home") {
        e.preventDefault();
        list[0]?.focus();
      } else if (e.key === "End") {
        e.preventDefault();
        list[list.length - 1]?.focus();
      }
    };
    root.addEventListener("keydown", onKey);
    return () => root.removeEventListener("keydown", onKey);
  }, [open]);
  const presence = usePresence(open);
  return (
    <div className="dropdown" id={id} ref={ref}>
      <button
        ref={triggerRef}
        className={`menu-bar-item${open ? " active" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
        title={title}
        disabled={disabled}
        onClick={() => {
          if (hoverOpened.current) {
            hoverOpened.current = false;
            setOpen(true);
            return;
          }
          setOpen((o) => !o);
        }}
        data-tauri-drag-region="false"
      >
        {label}
        <span className="menu-caret" aria-hidden="true">
          <Icon name="chevronDown" size={10} />
        </span>
      </button>
      {presence.mounted && (
        <div
          ref={menuRef}
          className="dropdown-menu"
          data-state={presence.phase}
          role="menu"
          data-tauri-drag-region="false"
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/** A checkmark prefix for the currently-active menu item. */
function Check({ on }: { on: boolean }) {
  return (
    <span className="menu-check" aria-hidden="true">
      {on && <Icon name="check" size={12} />}
    </span>
  );
}

/** A checked menu entry with radio semantics for screen readers. */
function RadioItem({
  on,
  label,
  onClick,
}: {
  on: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button className="menu-item" role="menuitemradio" aria-checked={on} onClick={onClick}>
      <Check on={on} /> {label}
    </button>
  );
}

/** Which dialog to draw: the live one while open, the last one during exit. */
function shownDialogKind(
  live: "nhx" | "about" | null,
  last: { kind: "nhx" | "about" } | null,
): "nhx" | "about" | null {
  return live ?? last?.kind ?? null;
}

export function MenuBar({
  panes,
  onOpenSettings,
}: {
  panes: ExportPane[];
  onOpenSettings: () => void;
}) {
  const t = useT();
  const fileInput = useRef<HTMLInputElement>(null);
  const nestedInput = useRef<HTMLInputElement>(null);
  const compareInput = useRef<HTMLInputElement>(null);
  const speciesInput = useRef<HTMLInputElement>(null);
  const fileName = useStore((s) => s.fileName);
  const recon = useStore((s) => s.recon);
  const themeId = useStore((s) => s.themeId);
  const resolvedThemeId = useStore((s) => s.resolvedThemeId);
  const locale = useStore((s) => s.locale);
  const setLocale = useStore((s) => s.setLocale);
  const renderOptions = useStore((s) => s.renderOptions);
  const loadXml = useStore((s) => s.loadXml);
  const openInNewTab = useStore((s) => s.openInNewTab);
  const openFiles = useStore((s) => s.openFiles);
  const runHeavy = useStore((s) => s.runHeavy);
  const setHelpOpen = useStore((s) => s.setHelpOpen);
  const loadNestedXml = useStore((s) => s.loadNestedXml);
  const clearNested = useStore((s) => s.clearNested);
  const nestedName = useStore((s) => s.nestedName);
  const compareName = useStore((s) => s.compareName);
  const loadCompareXml = useStore((s) => s.loadCompareXml);
  const clearCompare = useStore((s) => s.clearCompare);
  const setSampleId = useStore((s) => s.setSampleId);
  const setTheme = useStore((s) => s.setTheme);
  const warnings = useStore((s) => s.warnings);
  const nestedWarnings = useStore((s) => s.nestedWarnings);
  const compareWarnings = useStore((s) => s.compareWarnings);
  const openPanel = useStore((s) => s.openPanel);
  const geneColors = useStore((s) => s.geneColors);
  const annotations = useStore((s) => s.annotations);
  const showLegend = useStore((s) => s.showLegend);
  const pngDpi = useStore((s) => s.pngDpi);
  const setPngDpi = useStore((s) => s.setPngDpi);
  const showToast = useStore((s) => s.showToast);
  const newDocument = useStore((s) => s.newDocument);
  const docs = useStore((s) => s.docs);
  const activeTabId = useStore((s) => s.activeTabId);
  // "Save session" writes the whole workspace, so it is enabled whenever ANY
  // tab holds a document - not only when the front tab does (a blank front tab
  // with work behind it used to grey the item out and drop the shortcut).
  const hasAnyDocument = !!recon || Object.values(docs).some((d) => !!d.xml);
  const externalSpeciesTree = useStore((s) => s.externalSpeciesTree);
  const setExternalSpeciesTree = useStore((s) => s.setExternalSpeciesTree);
  const sessionInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dialogKind, setDialogKind] = useState<"nhx" | "about" | null>(null);
  const [nhxLosses, setNhxLosses] = useState<string[]>([]);
  // The closing dialog keeps rendering its last content for one exit
  // transition; a null `dialogKind` alone would blank the card mid-fade.
  const lastDialog = useRef<{ kind: "nhx" | "about"; losses: string[] } | null>(null);
  if (dialogKind) lastDialog.current = { kind: dialogKind, losses: nhxLosses };
  const dialogPresence = usePresence(dialogKind !== null);
  const shownDialog = shownDialogKind(dialogKind, lastDialog.current);
  const shownLosses = dialogKind ? nhxLosses : (lastDialog.current?.losses ?? []);
  const [customDpi, setCustomDpi] = useState<number | null>(null);
  const [background, setBackground] = useState<"theme" | "white" | "transparent">("theme");
  const dlgRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogKind !== null, dlgRef);
  // Escape closes either dialog, and so does a click on the backdrop: a modal
  // that can only be left through one small button reads as a dead end (the
  // About card in particular was blocked on Esc and on outside clicks).
  useEffect(() => {
    if (dialogKind === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setDialogKind(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [dialogKind]);

  const loadSampleById = (id: string) => {
    const s = samples.find((x) => x.id === id);
    if (!s) return;
    void runHeavy(() => {
      loadXml(s.xml, t[s.labelKey]);
      if (s.nestedXml)
        loadNestedXml(s.nestedXml, s.nestedLabelKey ? t[s.nestedLabelKey] : t.paneSymbiontHost);
      if (s.compareXml)
        loadCompareXml(s.compareXml, s.compareLabelKey ? t[s.compareLabelKey] : t.paneComparison);
      setSampleId(s.id);
      useStore.getState().markDocClean();
    });
  };

  const onOpenClick = async () => {
    if (isTauri()) {
      try {
        const many = await desktopOpenTextMany();
        if (many.length > 0) openInNewTab(many);
        // The batch does not reject when one file is unreadable, so the names
        // that did fail have to be said out loud or the loss is invisible.
        if (many.failed.length > 0) {
          showToast(
            t.openFailedToast.replace("{names}", many.failed.join(", ")),
            "error",
          );
        }
        return;
      } catch {
        // fall through to the browser file picker
      }
    }
    fileInput.current?.click();
  };

  const onNestedClick = async () => {
    if (isTauri()) {
      try {
        const r = await desktopOpenText();
        if (r) {
          await runHeavy(() => loadNestedXml(r.text, r.name));
        }
        return;
      } catch {
        // fall through to the browser file picker
      }
    }
    nestedInput.current?.click();
  };

  const onCompareClick = async () => {
    if (isTauri()) {
      try {
        const r = await desktopOpenText();
        if (r) {
          await runHeavy(() => loadCompareXml(r.text, r.name));
        }
        return;
      } catch {
        // fall through to the browser file picker
      }
    }
    compareInput.current?.click();
  };

  const saveSession = async () => {
    // One builder for every session writer, shared with crash recovery.
    const data = sessionDataOfStore();
    if (!data) {
      // Nothing to save is said out loud: a saved-looking no-op is how a user
      // concludes their workspace was preserved when it was not.
      showToast(t.sessionNothingToSave, "info");
      return;
    }
    const text = serializeSession(data);
    const name = `${baseName(data.fileName, t.exportDefaultStem)}.rpvsession.json`;
    if (isTauri()) {
      try {
        const ok = await desktopSaveText(name, text, "json");
        if (ok) {
          showToast(`${t.savedToast}: ${name}`, "success");
          // Saving IS the clean baseline: the dirty dot and the close
          // confirmation must not keep firing after a successful save.
          useStore.getState().markWorkspaceClean();
        }
        return;
      } catch {
        // fall through to browser download
      }
    }
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a); // required: an unattached anchor does not
    a.click(); // download in Firefox / Safari
    a.remove();
    useStore.getState().markWorkspaceClean();
    showToast(`${t.savedToast}: ${name}`, "success");
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const applySessionText = (text: string) => {
    const data = parseSession(text);
    const st = useStore.getState();
    const disposable = (!st.recon && !st.error) || st.sampleId !== null;
    if (!disposable) st.newTab();
    void runHeavy(() => {
      // ONE restore path, shared with the startup crash recovery: a menu load
      // that only read `xml` used to silently drop every merged family, the
      // search/filter criteria and the saved tab order.
      restoreSessionData(data);
    });
  };

  /** Legend config for ONE pane, derived from that pane's own reconciliation:
   *  in nested/compare splits the panes describe different reconciliations, so
   *  a single shared legend would mislabel the second pane's families. */
  const legendFor = (result: LayoutResult, colors: Record<number, string>): ExportLegendConfig | null =>
    showLegend
      ? {
          // Only the group titles and the family chips are passed: the event
          // rows come from the shared LEGEND_ROWS table, which is what keeps the
          // exported key word-for-word equal to the on-screen legend (STYLE §6).
          eventsTitle: t.events,
          familiesTitle: t.geneFamilies,
          families: result.reconciliation.geneTrees.map((gt) => ({
            name: gt.name || `${t.geneTree} ${gt.index + 1}`,
            color: colors[gt.index] ?? geneColor(themes[resolvedThemeId], gt.index),
          })),
        }
      : null;

  const buildDoc = (): ExportDoc => {
    return {
      theme: themes[resolvedThemeId],
      eventLabels: t.event,
      legend: null,
      background:
        background === "transparent" ? null : background === "white" ? "#ffffff" : undefined,
      provenance: {
        application: `${APP_NAME} ${APP_VERSION}`,
        generated_at: new Date().toISOString(),
        source_file: fileName ?? t.unsavedSource,
        families: String(recon?.geneTrees.length ?? 0),
        warnings: String(warnings.length),
      },
      panes: panes.map((p) => ({
        result: p.result,
        options: renderOptions,
        geneColors: p.geneColors ?? geneColors,
        annotations,
        highlight: p.highlight,
        hideOutside: p.hideOutside ?? null,
        labelOverrides: p.labelOverrides,
        labelOverridesById: p.labelOverridesById,
        title: p.title,
        legend: legendFor(p.result, p.geneColors ?? geneColors),
      })),
    };
  };

  /** PNG rasterization clamps to the platform canvas limit; if the requested
   *  DPI could not be honored, say so instead of silently degrading quality. */
  const warnIfPngScaled = (scale: number, requestedDpi = pngDpi): void => {
    const effectiveDpi = Math.round(scale * 96);
    if (effectiveDpi < requestedDpi - 1) {
      showToast(t.pngScaledToast.replace("{dpi}", String(effectiveDpi)), "info");
    }
  };

  /** PDF export is vector unless the converter threw; when it did, the user has
   *  to know the file is a raster, and at what DPI it actually came out. */
  const warnIfPdfRasterized = (rasterized: boolean, scale: number | null): void => {
    if (!rasterized) return;
    showToast(t.pdfRasterToast, "info");
    if (scale !== null) warnIfPngScaled(scale, DEFAULT_PNG_DPI);
  };

  const doExport = async (kind: "svg" | "png" | "pdf") => {
    if (panes.length === 0) return;
    const doc = buildDoc();
    const base = baseName(fileName, t.exportDefaultStem);
    try {
      setBusy(kind);
      let ok = true;
      if (isTauri()) {
        if (kind === "svg") {
          ok = await desktopSaveText(`${base}.svg`, sceneToSvgString(doc), "svg");
        } else if (kind === "png") {
          const { blob, scale } = await renderPngBlob(doc, pngDpi);
          ok = await desktopSaveBinary(
            `${base}.png`,
            new Uint8Array(await blob.arrayBuffer()),
            "png",
          );
          if (ok) warnIfPngScaled(scale);
        } else {
          const { blob, rasterized, scale } = await renderPdfBlob(doc);
          ok = await desktopSaveBinary(
            `${base}.pdf`,
            new Uint8Array(await blob.arrayBuffer()),
            "pdf",
          );
          if (ok) warnIfPdfRasterized(rasterized, scale);
        }
      } else if (kind === "svg") {
        exportSvg(doc, `${base}.svg`);
      } else if (kind === "png") {
        const { scale } = await exportPng(doc, `${base}.png`, pngDpi);
        warnIfPngScaled(scale);
      } else {
        const { rasterized, scale } = await exportPdf(doc, `${base}.pdf`);
        warnIfPdfRasterized(rasterized, scale);
      }
      if (ok) showToast(`${t.exportedToast}: ${base}.${kind}`, "success");
    } catch (e) {
      showToast(`${t.exportFailed}: ${localizeDiagnostic((e as Error).message, locale)}`, "error");
    } finally {
      setBusy(null);
    }
  };

  const exportHtml = async () => {
    if (panes.length === 0) return;
    const doc = buildDoc();
    const base = baseName(fileName, t.exportDefaultStem);
    try {
      setBusy("html");
      const html = sceneToInteractiveHtml(doc, base, {
        lang: htmlLang[locale],
        zoomIn: t.zoomIn,
        zoomOut: t.zoomOut,
        fit: t.fit,
      });
      let ok = true;
      if (isTauri()) {
        ok = await desktopSaveText(`${base}.html`, html, "html");
      } else {
        const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = `${base}.html`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      if (ok) showToast(`${t.exportedToast}: ${base}.html`, "success");
    } catch (e) {
      showToast(`${t.exportFailed}: ${localizeDiagnostic((e as Error).message, locale)}`, "error");
    } finally {
      setBusy(null);
    }
  };

  const downloadText = async (name: string, text: string, ext: string, mime: string) => {
    if (isTauri()) {
      try {
        const ok = await desktopSaveText(name, text, ext);
        if (ok) showToast(`${t.exportedToast}: ${name}`, "success");
        return;
      } catch {
        // fall through to browser download
      }
    }
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast(`${t.exportedToast}: ${name}`, "success");
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  /** Copy the current figure (SVG source or a rasterized PNG) to the clipboard
   *  - the "paste into the deck/paper draft" path that used to require a
   *  full export round-trip. Browsers only; the Tauri shell has no clipboard
   *  plugin, so it falls back to the regular export menu. */
  const copyToClipboard = async (kind: "svg" | "png") => {
    if (panes.length === 0) return;
    if (typeof ClipboardItem === "undefined") {
      showToast(t.copyFailed, "error");
      return;
    }
    const doc = buildDoc();
    try {
      if (kind === "svg") {
        const { svg } = buildDocSvg(doc);
        const text = new Blob([svg], { type: "text/plain" });
        const markup = new Blob([svg], { type: "image/svg+xml" });
        // Offer the vector form as an image too, so a vector editor pastes
        // artwork rather than source text. Some browsers refuse the SVG MIME
        // type on the clipboard; the plain-text copy is the fallback.
        try {
          await navigator.clipboard.write([new ClipboardItem({ "text/plain": text, "image/svg+xml": markup })]);
        } catch {
          await navigator.clipboard.write([new ClipboardItem({ "text/plain": text })]);
        }
      } else {
        const { blob } = await renderPngBlob(doc, Math.min(pngDpi, 300));
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      }
      showToast(t.copyOk, "success");
    } catch {
      showToast(t.copyFailed, "error");
    }
  };

  const exportNhxConfirmed = async () => {
    if (!recon) return;
    let text: string;
    try {
      text = reconToNhx(recon);
    } catch (e) {
      // A document without a gene tree has nothing NHX can express; the menu
      // item is disabled for it, and this keeps any other path (a stale menu, a
      // keyboard route) from writing an empty file or failing silently.
      showToast(e instanceof Error ? e.message : String(e), "error");
      return;
    }
    const name = `${baseName(fileName, t.exportDefaultStem)}.nhx`;
    await downloadText(name, text, "nhx", "text/plain");
  };

  const exportRecPhylo = async () => {
    if (!recon) return;
    const text = reconToRecPhyloXml(recon);
    const name = `${baseName(fileName, t.exportDefaultStem)}.recphyloxml`;
    await downloadText(name, text, "recphyloxml", "application/xml");
  };

  // Global shortcuts for file/export actions. A ref keeps the handler stable
  // while always seeing the latest callbacks; text inputs are left untouched.
  const actionsRef = useRef({
    onOpenClick,
    saveSession,
    doExport,
    canExport: panes.length > 0,
    closeActive: () => requestCloseTab(activeTabId),
  });
  actionsRef.current = {
    onOpenClick,
    saveSession,
    doExport,
    canExport: panes.length > 0,
    closeActive: () => requestCloseTab(activeTabId),
  };
  useGlobalShortcuts((e) => {
    if (isTextInput(e)) return;
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
    const a = actionsRef.current;
    const k = e.key.toLowerCase();
    if (k === "o") {
      e.preventDefault();
      void a.onOpenClick();
    } else if (k === "s") {
      e.preventDefault();
      void a.saveSession();
    } else if (k === "e" && a.canExport) {
      e.preventDefault();
      void a.doExport("png");
    } else if (k === "w") {
      e.preventDefault();
      a.closeActive();
    }
  });

  const themeOptions: { id: "light" | "dark" | "system"; label: string }[] = [
    { id: "light", label: t.lightTheme },
    { id: "dark", label: t.darkTheme },
    { id: "system", label: t.systemTheme },
  ];

  // Pixel-size estimate for the current PNG DPI, so "600" stops being an
  // abstract multiplier: the user sees the output dimensions before exporting.
  // It must describe the DOCUMENT that will be written - every pane, every
  // legend, every title - not the first pane plus a fixed margin.
  const pixelEstimate = (() => {
    if (panes.length === 0) return null;
    const { width, height } = estimateDocSize(buildDoc());
    const scale = pngDpi / 96;
    return `${Math.ceil(width * scale)}×${Math.ceil(height * scale)}`;
  })();

  const pasteTree = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) {
        showToast(t.pasteTreeEmpty, "error");
        return;
      }
      openInNewTab([{ name: `${t.pastedTreeName}.nhx`, text }]);
      showToast(t.pasteTreeOk, "success");
    } catch {
      showToast(t.pasteTreeEmpty, "error");
    }
  };

  const totalWarnings = warnings.length + nestedWarnings.length + compareWarnings.length;

  return (
    <>
      <header className="menu-bar" data-tauri-drag-region="deep">
        {/* ---- File menu ---- */}
        <Dropdown label={t.menuFile} ariaLabel={t.menuFile} id="menu-file">
          {(close) => (
            <>
              <button className="menu-item" onClick={() => { close(); newDocument(); }}>
                {t.menuNew}
              </button>
              <button className="menu-item" onClick={() => { close(); void onOpenClick(); }}>
                {t.openFile}
                <span className="menu-shortcut">{modKey}+O</span>
              </button>
              <button className="menu-item" onClick={() => { close(); void pasteTree(); }}>
                {t.pasteTree}
              </button>
              <div className="menu-divider" />
              <div className="menu-label">{t.samplesHeading}</div>
              {samples.map((s) => (
                <button
                  key={s.id}
                  className="menu-item"
                  onClick={() => { close(); loadSampleById(s.id); }}
                >
                  {t[s.labelKey]}
                </button>
              ))}
              <div className="menu-divider" />
              <button
                className="menu-item"
                disabled={!hasAnyDocument}
                onClick={() => { close(); void saveSession(); }}
              >
                {t.saveSessionAs}
                <span className="menu-shortcut">{modKey}+S</span>
              </button>
              <button className="menu-item" onClick={() => { close(); sessionInput.current?.click(); }}>
                {t.openSession}
              </button>
              <button
                className="menu-item"
                onClick={() => { close(); requestCloseTab(activeTabId); }}
              >
                {t.closeTabMenu}
                <span className="menu-shortcut">{modKey}+W</span>
              </button>
              <div className="menu-divider" />
              {externalSpeciesTree ? (
                <>
                  <div className="menu-label">
                    {t.loadSpeciesTree.replace(/…$/, "")}: {externalSpeciesTree.name}
                  </div>
                  <button
                    className="menu-item"
                    onClick={() => { close(); setExternalSpeciesTree(null); showToast(t.speciesTreeCleared, "info"); }}
                  >
                    {t.removeSpeciesTree}
                    <Icon name="close" size={12} />
                  </button>
                </>
              ) : (
                <button
                  className="menu-item"
                  title={t.loadSpeciesTree}
                  onClick={() => { close(); speciesInput.current?.click(); }}
                >
                  {t.loadSpeciesTree}
                </button>
              )}
              <div className="menu-divider" />
              {nestedName ? (
                <button
                  className="menu-item"
                  title={t.nestedRemoveTitle.replace("{name}", nestedName)}
                  onClick={() => { close(); clearNested(); }}
                >
                  {t.nestedPrefix.replace(
                    "{name}",
                    nestedName.length > 20 ? nestedName.slice(0, 18) + "…" : nestedName,
                  )}
                  <Icon name="close" size={12} />
                </button>
              ) : (
                <button className="menu-item" title={t.nestedTitle} onClick={() => { close(); void onNestedClick(); }}>
                  {t.nestedLevel}
                </button>
              )}
              {compareName ? (
                <button
                  className="menu-item"
                  title={t.compareRemoveTitle.replace("{name}", compareName)}
                  onClick={() => { close(); clearCompare(); }}
                >
                  {t.comparePrefix.replace(
                    "{name}",
                    compareName.length > 20 ? compareName.slice(0, 18) + "…" : compareName,
                  )}
                  <Icon name="close" size={12} />
                </button>
              ) : (
                <button className="menu-item" title={t.compareTitle} onClick={() => { close(); void onCompareClick(); }}>
                  {t.compareLevel}
                </button>
              )}
            </>
          )}
        </Dropdown>

        {/* ---- Export menu ---- */}
        <Dropdown
          label={busy ? `${t.exportLabel}…` : t.exportLabel}
          ariaLabel={t.exportLabel}
          title={`${modKey}E`}
          disabled={!(panes.length > 0) || !!busy}
          id="menu-export"
        >
          {(close) => (
            <>
              <div className="menu-label">{t.exportImage}</div>
              <div className="menu-scale">
                <button className="menu-scale-btn" onClick={() => { close(); void doExport("png"); }}>
                  {t.exportAction} PNG
                </button>
                <button className="menu-scale-btn" onClick={() => { close(); void doExport("svg"); }}>
                  {t.exportAction} SVG
                </button>
                <button className="menu-scale-btn" onClick={() => { close(); void doExport("pdf"); }}>
                  {t.exportAction} PDF
                </button>
                <button className="menu-scale-btn" onClick={() => { close(); void exportHtml(); }}>
                  {t.exportAction} HTML
                </button>
              </div>
              <div className="menu-scale">
                <button className="menu-scale-btn" onClick={() => { close(); void copyToClipboard("svg"); }}>
                  {t.copySvg}
                </button>
                <button className="menu-scale-btn" onClick={() => { close(); void copyToClipboard("png"); }}>
                  {t.copyPng}
                </button>
              </div>
              <div className="menu-divider" />
              <div className="menu-label">{t.pngResolution}</div>
              <div className="menu-scale">
                <RadioItem on={pngDpi === 192} label={t.pngScreen} onClick={() => setPngDpi(192)} />
                {PNG_DPI_CHOICES.filter((dpi) => dpi !== 192).map((dpi) => (
                  <RadioItem key={dpi} on={pngDpi === dpi} label={`${dpi} DPI`} onClick={() => setPngDpi(dpi)} />
                ))}
                {customDpi != null && (
                  <RadioItem
                    on={pngDpi === customDpi}
                    label={`${customDpi} DPI`}
                    onClick={() => setPngDpi(customDpi)}
                  />
                )}
              </div>
              <div className="menu-dpi-row">
                <input
                  type="number"
                  min={72}
                  max={4800}
                  step={50}
                  aria-label={t.dpiCustomLabel}
                  value={pngDpi}
                  style={{ width: 90 }}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 72) {
                      const dpi = Math.min(4800, Math.round(v));
                      setCustomDpi(dpi);
                      setPngDpi(dpi);
                    }
                  }}
                />
                {pixelEstimate && (
                  <span className="menu-estimate">
                    {t.pixelEstimate
                      .replace("{w}", pixelEstimate.split("×")[0])
                      .replace("{h}", pixelEstimate.split("×")[1])}
                  </span>
                )}
              </div>
              <div className="menu-divider" />
              <div className="menu-label">{t.background}</div>
              <div className="menu-scale">
                <RadioItem on={background === "theme"} label={t.themeBg} onClick={() => setBackground("theme")} />
                <RadioItem on={background === "white"} label={t.whiteBg} onClick={() => setBackground("white")} />
                <RadioItem on={background === "transparent"} label={t.transparentBg} onClick={() => setBackground("transparent")} />
              </div>
              <div className="menu-divider" />
              <div className="menu-label">{t.exportData}</div>
              <button
                className="menu-item"
                disabled={!recon}
                onClick={() => { close(); void runHeavy(() => void exportRecPhylo()); }}
              >
                {t.exportRecPhylo}
              </button>
              <button
                className="menu-item"
                disabled={!recon || recon.geneTrees.length === 0}
                onClick={() => {
                  close();
                  if (!recon) return;
                  const losses = nhxExportLosses(recon);
                  if (losses.length > 0) {
                    setNhxLosses(losses);
                    setDialogKind("nhx");
                  } else {
                    void exportNhxConfirmed();
                  }
                }}
                title={t.exportNhxExt}
              >
                {t.exportNhxExt}
              </button>
            </>
          )}
        </Dropdown>

        {/* ---- View menu ---- */}
        <Dropdown label={t.menuView} ariaLabel={t.menuView} id="menu-view">
          {(close) => (
            <>
              <div className="menu-label">{t.menuLanguage}</div>
              <RadioItem on={locale === "zh"} label={t.langNameZh} onClick={() => { close(); setLocale("zh"); }} />
              <RadioItem on={locale === "en"} label={t.langNameEn} onClick={() => { close(); setLocale("en"); }} />
              <div className="menu-divider" />
              <div className="menu-label">{t.theme}</div>
              {themeOptions.map((o) => (
                <RadioItem
                  key={o.id}
                  on={themeId === o.id}
                  label={o.label}
                  onClick={() => { close(); setTheme(o.id); }}
                />
              ))}
              <div className="menu-divider" />
              <button className="menu-item" onClick={() => { close(); onOpenSettings(); }}>
                {t.morePreferences}
              </button>
            </>
          )}
        </Dropdown>

        {/* Settings sits in the menu bar beside View rather than hidden inside
            it: it is a destination, not one option among many. */}
        <button
          className="menu-bar-item"
          aria-label={t.prefsTitle}
          aria-haspopup="dialog"
          title={t.prefsTitle}
          onClick={onOpenSettings}
          data-tauri-drag-region="false"
        >
          {t.prefsTitle}
        </button>

        {/* ---- Help menu ---- */}
        <Dropdown label={t.helpButton} ariaLabel={t.helpButton} id="menu-help">
          {(close) => (
            <>
              <button className="menu-item" onClick={() => { close(); setHelpOpen(true); }}>
                {t.viewShortcuts}
                <span className="menu-shortcut">?</span>
              </button>
              <button className="menu-item" onClick={() => {
                close();
                setTimeout(() => document.dispatchEvent(new CustomEvent("rpv:replay-tour")), 0);
              }}>
                {t.viewTour}
              </button>
              <div className="menu-divider" />
              <button className="menu-item" onClick={() => { close(); setDialogKind("about"); }}>
                {t.aboutTitle}
              </button>
            </>
          )}
        </Dropdown>

        {totalWarnings > 0 && (
          // A real button, not a hover-only span: the warnings used to be
          // reachable ONLY through a title tooltip, which excluded touch,
          // keyboard and screenshots entirely.
          <button
            className="warn-badge"
            onClick={() => openPanel("check")}
            title={t.dataHealth}
            aria-label={`${t.dataHealth}: ${countLabel(totalWarnings, t.warnings)}`}
          >
            <Icon name="flag" size={13} />
            {countLabel(totalWarnings, t.warnings)}
          </button>
        )}

        <div className="menu-bar-spacer" data-tauri-drag-region="deep" />

        {/* Hidden file inputs */}
        <input
          ref={fileInput}
          name="open-files"
          aria-hidden="true"
          type="file"
          multiple
          accept=".xml,.recphyloxml,.recphylo,.nhx,.nwk,.newick"
          hidden
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length > 0) void openFiles(files);
            e.target.value = "";
          }}
        />
        <input
          ref={nestedInput}
          name="nested-file"
          aria-hidden="true"
          type="file"
          accept=".xml,.recphyloxml,.recphylo,.nhx,.nwk,.newick"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void f.text().then((tx) => void runHeavy(() => loadNestedXml(tx, f.name)));
            e.target.value = "";
          }}
        />
        <input
          ref={compareInput}
          name="compare-file"
          aria-hidden="true"
          type="file"
          accept=".xml,.recphyloxml,.recphylo,.nhx,.nwk,.newick"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void f.text().then((tx) => void runHeavy(() => loadCompareXml(tx, f.name)));
            e.target.value = "";
          }}
        />
        <input
          ref={speciesInput}
          name="species-tree-file"
          aria-hidden="true"
          type="file"
          accept=".nwk,.newick,.nhx,.txt"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              void f.text().then((tx) => {
                // Validate now rather than at the next gene-tree open: the menu
                // item otherwise reports success for a file it cannot parse, and
                // the failure surfaces later under a misleading message.
                try {
                  parseSpeciesTree(tx);
                } catch (err) {
                  showToast(
                    `${t.loadFailed}: ${localizeDiagnostic((err as Error).message, locale)}`,
                    "error",
                  );
                  return;
                }
                setExternalSpeciesTree({ name: f.name, text: tx });
                showToast(t.speciesTreeLoaded.replace("{name}", f.name), "success");
              });
            }
            e.target.value = "";
          }}
        />
        <input
          ref={sessionInput}
          name="session-file"
          aria-hidden="true"
          type="file"
          accept=".json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f)
              void f.text().then((t2) => {
                try {
                  applySessionText(t2);
                } catch (err) {
                  // Localised the way the export handlers above do it, and
                  // deliberately NOT through `friendlyParseError`: that helper
                  // appends its "Supported formats: recPhyloXML, NHX, Newick"
                  // hint, which is wrong advice for a .rpvsession.json file - it
                  // tells the user their session failed because it is not a tree
                  // format.
                  showToast(
                    `${t.loadFailed}: ${localizeDiagnostic((err as Error).message, locale)}`,
                    "error",
                  );
                }
              });
            e.target.value = "";
          }}
        />
      </header>

      {/* NHX export disclosure: the dialect drops real data; the user gets the
          list and a one-click recPhyloXML alternative instead of a silent loss. */}
      {dialogPresence.mounted && shownDialog === "nhx" && (
        <div
          className="multi-open"
          data-state={dialogPresence.phase}
          role="dialog"
          aria-modal="true"
          aria-label={t.nhxDialectTitle}
          onClick={() => setDialogKind(null)}
        >
          <div className="multi-open-card" data-state={dialogPresence.phase} ref={dlgRef} onClick={(e) => e.stopPropagation()}>
            <h3>{t.nhxDialectTitle}</h3>
            <p>{t.nhxLossList}</p>
            <ul className="multi-open-files">
              {shownLosses.map((l) => (
                <li key={l}>{localizeDiagnostic(l, locale)}</li>
              ))}
            </ul>
            <div className="multi-open-actions">
              <button
                className="btn ghost"
                onClick={() => { setDialogKind(null); void runHeavy(() => void exportRecPhylo()); }}
              >
                {t.nhxUseRecPhylo}
              </button>
              <button
                className="btn"
                onClick={() => { setDialogKind(null); void exportNhxConfirmed(); }}
              >
                {t.nhxExportAnyway}
              </button>
              <button className="btn ghost" onClick={() => setDialogKind(null)}>
                {t.annoCancel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* About: version + citation + diagnostics, reachable without the repo. */}
      {dialogPresence.mounted && shownDialog === "about" && (
        <div
          className="multi-open"
          data-state={dialogPresence.phase}
          role="dialog"
          aria-modal="true"
          aria-label={t.aboutTitle}
          onClick={() => setDialogKind(null)}
        >
          <div className="multi-open-card" data-state={dialogPresence.phase} ref={dlgRef} onClick={(e) => e.stopPropagation()}>
            <h3>{t.aboutTitle}</h3>
            <p>
              <strong>{APP_NAME}</strong> {t.aboutVersion} {APP_VERSION}
            </p>
            <p className="muted">{t.aboutLicense}</p>
            <p>
              <strong>{t.aboutCitation}:</strong>
              <br />
              {APP_CITATION}
            </p>
            <div className="multi-open-actions">
              <button
                className="btn ghost"
                onClick={() => {
                  const diag = [
                    `${APP_NAME} ${APP_VERSION}`,
                    `Language: ${locale}`,
                    `Document: ${fileName ?? t.unsavedSource}`,
                    `Parser warnings: ${warnings.length}`,
                    `User agent: ${navigator.userAgent}`,
                  ].join("\n");
                  void navigator.clipboard?.writeText(diag).then(
                    () => showToast(t.copyOk, "success"),
                    () => showToast(t.copyFailed, "error"),
                  );
                }}
              >
                {t.copyDiagnostics}
              </button>
              <button className="btn" onClick={() => setDialogKind(null)}>
                {t.close}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
