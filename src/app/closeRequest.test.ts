/**
 * H-1 regression pin: every close entry point (× button, context menu, Delete,
 * ⌘/Ctrl+W, File → Close tab) goes through `requestCloseTab`, and closing the
 * LAST tab asks before it resets the workspace to blank.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { useStore } from "../state/store";
import { requestCloseTab } from "./closeRequest";

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<recPhylo>
  <spTree><phylogeny rooted="true"><clade><name>R</name>
    <clade><name>A</name></clade>
    <clade><name>B</name></clade>
  </clade></phylogeny></spTree>
  <recGeneTree><phylogeny rooted="true"><clade><name>r</name>
    <eventsRec><speciation speciesLocation="R"/></eventsRec>
    <clade><eventsRec><leaf speciesLocation="A" geneName="g1"/></eventsRec></clade>
    <clade><eventsRec><leaf speciesLocation="B" geneName="g2"/></eventsRec></clade>
  </clade></phylogeny></recGeneTree>
</recPhylo>`;

beforeEach(() => {
  localStorage.clear();
  useStore.setState({
    xml: null, fileName: null, idSeed: null, sourceFiles: null, recon: null,
    error: null, warnings: [], annotations: {},
    collapsed: new Set(), past: [], future: [], editSeq: 0, savedSeq: 0,
    tabs: [{ id: "tab-1", title: "" }], activeTabId: "tab-1", docs: {}, lazyDoc: null,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("H-1: closing a tab asks before dropping unsaved work", () => {
  it("keeps the document when the user cancels", () => {
    useStore.getState().loadXml(XML, "a.recphyloxml");
    useStore.getState().setAnnotation("n1", "note", "#ff0000");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);

    expect(requestCloseTab(useStore.getState().activeTabId)).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(useStore.getState().xml).toBe(XML);
    expect(useStore.getState().annotations.n1).toBeDefined();
  });

  it("closes the dirty document when the user accepts", () => {
    useStore.getState().loadXml(XML, "a.recphyloxml");
    useStore.getState().setAnnotation("n1", "note", "#ff0000");
    vi.spyOn(window, "confirm").mockReturnValue(true);

    expect(requestCloseTab(useStore.getState().activeTabId)).toBe(true);
    expect(useStore.getState().xml).toBeNull();
  });

  it("does not ask for a document with no unsaved edits", () => {
    useStore.getState().loadXml(XML, "a.recphyloxml");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);

    expect(requestCloseTab(useStore.getState().activeTabId)).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("asks before a background dirty tab is closed", () => {
    useStore.getState().loadXml(XML, "a.recphyloxml");
    const firstTab = useStore.getState().activeTabId;
    useStore.getState().setAnnotation("n1", "note", "#ff0000");
    useStore.getState().newTab();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);

    expect(requestCloseTab(firstTab)).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(useStore.getState().docs[firstTab]).toBeDefined();
  });
});
