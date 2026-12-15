/**
 * Regression pins for the session / autosave defects (defect report H-2, H-3,
 * M-5, M-9, M-10, L-10). Each case drives the store the way the UI does, so a
 * fix that only patches one call site still fails here.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { useStore } from "./store";
import {
  clearAutosaveSnapshot,
  restoreSessionData,
  sessionDataOfStore,
  writeAutosave,
} from "./autosave";
import { parseSession, serializeSession, type SessionData } from "../session";

const KEY = "rpv.autosave.v1";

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

/** A leaf-only NHX gene tree: its internal node carries no S= annotation. */
const NHX_LEAF_ONLY = "(a[&&NHX:S=A:D=N],b[&&NHX:S=B:D=N])r;";
const SPECIES_TREE = "((A,B),C);";

function resetStore() {
  localStorage.clear();
  clearAutosaveSnapshot();
  useStore.setState({
    xml: null, fileName: null, idSeed: null, sourceFiles: null, recon: null,
    error: null, warnings: [],
    nested: null, nestedName: null, nestedXml: null, nestedError: null, nestedWarnings: [],
    compare: null, compareName: null, compareXml: null, compareError: null, compareWarnings: [],
    swapped: new Set(), nestedSwapped: new Set(), compareSwapped: new Set(),
    collapsed: new Set(), compareCollapsed: new Set(),
    geneColors: {}, compareGeneColors: {}, annotations: {},
    labelOverrides: {}, labelOverridesById: {},
    tabs: [{ id: "tab-1", title: "" }], activeTabId: "tab-1", docs: {}, lazyDoc: null,
    pendingRestore: null, externalSpeciesTree: null,
    onlyMatches: false, past: [], future: [], editSeq: 0, savedSeq: 0,
  });
}

/** Ids of every gene node of the active document. */
function geneIds(): string[] {
  const recon = useStore.getState().recon;
  return recon ? recon.geneTrees.flatMap((t) => t.nodes.map((n) => n.id)) : [];
}

beforeEach(resetStore);

describe("H-2: the restore prompt protects the snapshot it offers", () => {
  it("never deletes the snapshot while the prompt is unanswered", () => {
    useStore.setState({ xml: XML, fileName: "a.recphyloxml" });
    writeAutosave();
    const snapshot = localStorage.getItem(KEY);
    expect(snapshot).not.toBeNull();

    // The app starts with an empty workspace and a pending restore prompt; a
    // window switch / minimise / pagehide reaches flushAutosave in that state.
    useStore.setState({
      xml: null,
      fileName: null,
      recon: null,
      tabs: [{ id: "tab-1", title: "" }],
      activeTabId: "tab-1",
      docs: {},
      pendingRestore: { savedAt: 1 },
    });
    writeAutosave();

    expect(localStorage.getItem(KEY)).toBe(snapshot);
  });

  it("does not overwrite the offered snapshot with the blank workspace", () => {
    useStore.setState({ xml: XML, fileName: "a.recphyloxml" });
    writeAutosave();
    const snapshot = localStorage.getItem(KEY);
    // A document opened while the prompt is still up must not replace what the
    // prompt is offering either.
    useStore.setState({ xml: "<other/>", fileName: "b", pendingRestore: { savedAt: 2 } });
    writeAutosave();
    expect(localStorage.getItem(KEY)).toBe(snapshot);
  });
});

describe("H-3: renaming a tab keeps the node ids its edits are keyed by", () => {
  it("round-trips annotations through rename + session save + restore", () => {
    useStore.getState().loadXml(XML, "a.recphyloxml");
    const before = geneIds();
    expect(before.length).toBeGreaterThan(0);
    const target = before[1];
    useStore.getState().setAnnotation(target, "note", "#ff0000");
    useStore.getState().renameTab(useStore.getState().activeTabId, "My analysis");

    const data = sessionDataOfStore();
    expect(data).not.toBeNull();
    const text = serializeSession(data as SessionData);

    resetStore();
    restoreSessionData(parseSession(text));

    const after = useStore.getState();
    expect(after.fileName).toBe("My analysis"); // the display name did move
    expect(geneIds()).toContain(target);
    expect(after.annotations[target]).toEqual({ text: "note", color: "#ff0000" });
  });

  it("keeps a background tab's ids across rename + save + restore", () => {
    useStore.getState().loadXml(XML, "a.recphyloxml");
    const firstTab = useStore.getState().activeTabId;
    const ids = geneIds();
    useStore.getState().setAnnotation(ids[0], "bg note", "#00ff00");
    // Move the document into the background so it is saved as a SavedTab.
    useStore.getState().newTab();
    useStore.getState().renameTab(firstTab, "Renamed behind");
    const text = serializeSession(sessionDataOfStore() as SessionData);

    resetStore();
    restoreSessionData(parseSession(text));
    const restoredIds = useStore.getState().tabs.filter((t) => t.id !== useStore.getState().activeTabId);
    const bgTab = restoredIds.find((t) => t.title === "Renamed behind");
    expect(bgTab).toBeDefined();
    useStore.getState().switchTab(bgTab!.id);

    const after = useStore.getState();
    expect(geneIds()).toContain(ids[0]);
    expect(after.annotations[ids[0]]).toEqual({ text: "bg note", color: "#00ff00" });
  });
});

describe("M-5: the autosave trigger and the signature cover the same fields", () => {
  it("rewrites the snapshot when only 'show only matches' changes", () => {
    useStore.setState({ xml: XML, fileName: "a" });
    writeAutosave();
    const first = localStorage.getItem(KEY);

    useStore.setState({ onlyMatches: true });
    writeAutosave();

    expect(localStorage.getItem(KEY)).not.toEqual(first);
  });

  it("rewrites the snapshot when only the event filter changes", () => {
    useStore.setState({ xml: XML, fileName: "a" });
    writeAutosave();
    const first = localStorage.getItem(KEY);

    useStore.getState().toggleEventFilter("transfer");
    writeAutosave();

    expect(localStorage.getItem(KEY)).not.toEqual(first);
  });

  it("rewrites the snapshot when a background tab's style options change", () => {
    useStore.getState().loadXml(XML, "a.recphyloxml");
    useStore.getState().newTab();
    writeAutosave();
    const first = localStorage.getItem(KEY);

    // "Apply to all tabs" writes the front tab's options into the stashed
    // documents; the workspace signature must see that.
    useStore.getState().setLayout({ geneGap: 42 });
    useStore.getState().applyOptionsToAllTabs();
    writeAutosave();

    expect(localStorage.getItem(KEY)).not.toEqual(first);
  });
});

describe("M-9: an externally provided species tree survives a session", () => {
  it("restores a leaf-only NHX document that needs the species tree", () => {
    useStore.getState().setExternalSpeciesTree({ name: "species.nwk", text: SPECIES_TREE });
    useStore.getState().loadXml(NHX_LEAF_ONLY, "genes.nhx");
    expect(useStore.getState().recon).not.toBeNull();

    const data = sessionDataOfStore();
    expect(data?.externalSpeciesTree).toEqual({ name: "species.nwk", text: SPECIES_TREE });
    const text = serializeSession(data as SessionData);

    resetStore();
    // Without the restored species tree the parse would land in the error panel.
    restoreSessionData(parseSession(text));
    const after = useStore.getState();
    expect(after.externalSpeciesTree?.name).toBe("species.nwk");
    expect(after.error).toBeNull();
    expect(after.recon).not.toBeNull();
  });

  it("uses the provided species tree for the compare layer too", () => {
    useStore.getState().setExternalSpeciesTree({ name: "species.nwk", text: SPECIES_TREE });
    useStore.getState().loadXml(XML, "a.recphyloxml");
    useStore.getState().loadCompareXml(NHX_LEAF_ONLY, "other.nhx");
    const after = useStore.getState();
    expect(after.compareError).toBeNull();
    expect(after.compare).not.toBeNull();
  });
});

describe("M-10: 'Save session' works when the front tab is blank", () => {
  it("serializes the background documents too", () => {
    useStore.getState().loadXml(XML, "a.recphyloxml");
    useStore.getState().newTab(); // blank front tab, document behind

    const data = sessionDataOfStore();
    expect(data).not.toBeNull();
    expect(data?.xml).toBe("");
    expect(data?.tabs?.length).toBe(1);

    resetStore();
    restoreSessionData(parseSession(serializeSession(data as SessionData)));
    expect(useStore.getState().tabs.length).toBe(2);
    expect(useStore.getState().recon).toBeNull(); // the blank front tab
    expect(Object.values(useStore.getState().docs).some((d) => !!d.xml)).toBe(true);
  });
});

describe("L-10: saving a session clears every tab's dirty marker", () => {
  it("marks background tabs clean as well as the active one", () => {
    useStore.getState().loadXml(XML, "a.recphyloxml");
    useStore.getState().toggleCollapse(geneIds()[0]);
    useStore.getState().newTab();
    const dirtyBefore = Object.values(useStore.getState().docs).some(
      (d) => d.editSeq !== d.savedSeq,
    );
    expect(dirtyBefore).toBe(true);

    useStore.getState().markWorkspaceClean();

    expect(useStore.getState().editSeq).toBe(useStore.getState().savedSeq);
    for (const d of Object.values(useStore.getState().docs)) {
      expect(d.editSeq).toBe(d.savedSeq);
    }
  });
});

describe("H-2 guard does not block a normal write", () => {
  it("writes once the prompt has been answered", () => {
    useStore.setState({ xml: XML, fileName: "a", pendingRestore: null });
    writeAutosave();
    expect(localStorage.getItem(KEY)).not.toBeNull();
    vi.restoreAllMocks();
  });
});
