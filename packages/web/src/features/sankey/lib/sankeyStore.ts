/**
 * Live bag only. Demo stays in memory and never writes this key.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { nextTombstones, type BagEdit } from "@/features/sync/tombstones";
import { defineBag, onBagsChange } from "@/features/sync/bagStore";
import {
  coreTemplate,
  demoViewsStore,
  householdViewsStore,
  migrateSankeyBag,
} from "@/features/sankey/lib/sankeySeed";
import {
  DEFAULT_VIEW_ID,
  SANKEY_KEY,
  SANKEY_UI_KEY,
  SANKEY_VIEWS_SCHEMA,
  bagToView,
  clampAmount,
  emptySankeyBag,
  newViewId,
  nowIso,
  viewToBag,
  type SankeyBag,
  type SankeyLine,
  type SankeyUiState,
  type SankeyView,
  type SankeyViewsStore,
} from "@/features/sankey/lib/sankeyModel";

const KINDS = new Set([
  "let-source",
  "salary",
  "lets",
  "cash",
  "cash-reduction",
  "pension",
  "tax",
  "expense",
]);

function asLine(raw: unknown): SankeyLine | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<SankeyLine>;
  if (!r.id || !r.kind || !KINDS.has(r.kind)) return null;
  if (r.owner !== "alex" && r.owner !== "sam" && r.owner !== "household") {
    return null;
  }
  const period = r.period === "monthly" ? "monthly" : "annual";
  return {
    id: String(r.id),
    owner: r.owner,
    kind: r.kind,
    label: String(r.label ?? "").trim() || "Untitled",
    amount: clampAmount(Number(r.amount)),
    period,
    channel: r.channel === "bank" || r.channel === "cash" ? r.channel : undefined,
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : nowIso(),
  };
}

function parseLegacyObj(j: unknown): SankeyBag | null {
  if (!j || typeof j !== "object") return null;
  const rec = j as Partial<SankeyBag>;
  if (rec.version !== 1 || !Array.isArray(rec.lines)) return null;
  const lines = rec.lines.map(asLine).filter((l): l is SankeyLine => l != null);
  return {
    version: 1,
    schema: typeof rec.schema === "number" ? rec.schema : 1,
    updatedAt: typeof rec.updatedAt === "string" ? rec.updatedAt : nowIso(),
    lines,
    deletedIds:
      rec.deletedIds && typeof rec.deletedIds === "object"
        ? rec.deletedIds
        : undefined,
  };
}

function asView(raw: unknown): SankeyView | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<SankeyView>;
  if (!r.id || !r.name || !Array.isArray(r.lines)) return null;
  const lines = r.lines.map(asLine).filter((l): l is SankeyLine => l != null);
  return {
    id: String(r.id),
    name: String(r.name).trim() || "Untitled",
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : nowIso(),
    lines,
    deletedIds:
      r.deletedIds && typeof r.deletedIds === "object" ? r.deletedIds : undefined,
  };
}

function parseViewsObj(j: unknown): SankeyViewsStore | null {
  if (!j || typeof j !== "object") return null;
  const rec = j as Partial<SankeyViewsStore>;
  if (rec.version !== 1 || !Array.isArray(rec.views)) return null;
  const views = rec.views.map(asView).filter((v): v is SankeyView => v != null);
  if (!views.length) return null;
  return {
    version: 1,
    schema: typeof rec.schema === "number" ? rec.schema : SANKEY_VIEWS_SCHEMA,
    updatedAt: typeof rec.updatedAt === "string" ? rec.updatedAt : nowIso(),
    views,
  };
}

export function bagFromLegacy(raw: SankeyBag): SankeyViewsStore {
  const migrated = migrateSankeyBag(raw);
  return {
    version: 1,
    schema: SANKEY_VIEWS_SCHEMA,
    updatedAt: nowIso(),
    views: [
      {
        id: DEFAULT_VIEW_ID,
        name: "Household",
        updatedAt: migrated.updatedAt,
        lines: migrated.lines,
        deletedIds: migrated.deletedIds,
      },
    ],
  };
}

function ensureCoreOnView(view: SankeyView): SankeyView {
  const bag = ensureCore(viewToBag(view));
  if (bag.lines === view.lines) return view;
  return { ...view, lines: bag.lines };
}

function ensureCore(bag: SankeyBag): SankeyBag {
  const have = new Set(bag.lines.map((l) => l.id));
  const deleted = bag.deletedIds ?? {};
  const extra = coreTemplate().filter((row) => !have.has(row.id) && !deleted[row.id]);
  if (!extra.length) return bag;
  return { ...bag, lines: [...bag.lines, ...extra] };
}

function ensureCoreOnStore(store: SankeyViewsStore): SankeyViewsStore {
  const views = store.views.map(ensureCoreOnView);
  const changed = views.some((v, i) => v !== store.views[i]);
  if (!changed) return store;
  return { ...store, views, updatedAt: nowIso() };
}

const sankeyBag = defineBag<SankeyViewsStore>({
  key: SANKEY_KEY,
  empty: () => ensureCoreOnStore(householdViewsStore()),
  read: (p) => {
    const views = parseViewsObj(p);
    if (views) return ensureCoreOnStore(views);
    const legacy = parseLegacyObj(p);
    return legacy ? ensureCoreOnStore(bagFromLegacy(legacy)) : null;
  },
  write: (store) => ({
    schema: SANKEY_VIEWS_SCHEMA,
    views: store.views.map((v) => ({
      id: v.id,
      name: v.name,
      updatedAt: v.updatedAt,
      lines: v.lines,
      deletedIds: v.deletedIds,
    })),
  }),
});

export function loadSankeyViewsStore(): SankeyViewsStore {
  return sankeyBag.load();
}

function loadUiState(store: SankeyViewsStore): SankeyUiState {
  try {
    const raw = localStorage.getItem(SANKEY_UI_KEY);
    if (raw) {
      const j = JSON.parse(raw) as Partial<SankeyUiState>;
      if (j.activeViewId && store.views.some((v) => v.id === j.activeViewId)) {
        return { activeViewId: j.activeViewId };
      }
    }
  } catch {
    /* ignore */
  }
  return { activeViewId: store.views[0]?.id ?? DEFAULT_VIEW_ID };
}

function saveUiState(ui: SankeyUiState): void {
  localStorage.setItem(SANKEY_UI_KEY, JSON.stringify(ui));
}

function liveStoreMissing(): boolean {
  try {
    return localStorage.getItem(SANKEY_KEY) == null;
  } catch {
    return false;
  }
}

function persistedSchema(): number {
  try {
    const raw = localStorage.getItem(SANKEY_KEY);
    if (!raw) return 0;
    const j = JSON.parse(raw) as { schema?: number; views?: unknown[] };
    if (Array.isArray(j.views)) return j.schema ?? SANKEY_VIEWS_SCHEMA;
    return typeof j.schema === "number" ? j.schema : 1;
  } catch {
    return 0;
  }
}

export function saveSankeyViewsStore(store: SankeyViewsStore): void {
  sankeyBag.save(store);
}

function saveViewToStore(
  store: SankeyViewsStore,
  viewId: string,
  bag: SankeyBag,
  edit?: BagEdit,
): SankeyViewsStore {
  const stamp = nowIso();
  const views = store.views.map((v) => {
    if (v.id !== viewId) return v;
    return {
      ...v,
      updatedAt: stamp,
      lines: bag.lines,
      deletedIds: nextTombstones(JSON.stringify({ deletedIds: v.deletedIds }), edit),
    };
  });
  const next: SankeyViewsStore = {
    ...store,
    schema: SANKEY_VIEWS_SCHEMA,
    updatedAt: stamp,
    views,
  };
  sankeyBag.save(next);
  return next;
}

export type SankeyViewsApi = {
  store: SankeyViewsStore;
  activeViewId: string;
  activeView: SankeyView;
  bag: SankeyBag;
  dirty: boolean;
  setBag: (next: SankeyBag, edit?: BagEdit) => void;
  switchView: (id: string) => boolean;
  saveView: () => void;
  saveViewAs: (name: string) => string | null;
  createView: (name: string) => string | null;
  renameView: (id: string, name: string) => void;
  deleteView: (id: string) => boolean;
  duplicateView: (name: string) => string | null;
  discardChanges: () => void;
};

export function useSankeyViews(isDemo: boolean): SankeyViewsApi {
  const [store, setStore] = useState<SankeyViewsStore>(() =>
    isDemo ? demoViewsStore() : loadSankeyViewsStore(),
  );
  const [ui, setUi] = useState<SankeyUiState>(() =>
    isDemo
      ? { activeViewId: demoViewsStore().views[0]!.id }
      : loadUiState(loadSankeyViewsStore()),
  );
  const [workingBag, setWorkingBag] = useState<SankeyBag | null>(null);
  const [dirty, setDirty] = useState(false);
  const pendingEdit = useRef<BagEdit | undefined>(undefined);
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;

  const activeView = useMemo(() => {
    const found = store.views.find((v) => v.id === ui.activeViewId);
    return found ?? store.views[0]!;
  }, [store.views, ui.activeViewId]);

  const savedBag = useMemo(() => viewToBag(activeView), [activeView]);
  const bag = workingBag ?? savedBag;

  useEffect(() => {
    if (isDemo) {
      const demo = demoViewsStore();
      setStore(demo);
      setUi({ activeViewId: demo.views[0]!.id });
      setWorkingBag(null);
      setDirty(false);
      return;
    }
    const next = loadSankeyViewsStore();
    const nextUi = loadUiState(next);
    setStore(next);
    setUi(nextUi);
    setWorkingBag(null);
    setDirty(false);
    if (liveStoreMissing() || persistedSchema() < SANKEY_VIEWS_SCHEMA) {
      saveSankeyViewsStore(next);
      saveUiState(nextUi);
    }
    return onBagsChange([SANKEY_KEY], () => {
      if (dirtyRef.current) return;
      const remote = loadSankeyViewsStore();
      const remoteUi = loadUiState(remote);
      setStore(remote);
      setUi(remoteUi);
      setWorkingBag(null);
      setDirty(false);
    });
  }, [isDemo]);

  const setBag = useCallback((next: SankeyBag, edit?: BagEdit) => {
    setWorkingBag(next);
    pendingEdit.current = edit;
    setDirty(true);
  }, []);

  const saveView = useCallback(() => {
    if (!dirty || !workingBag) return;
    const nextStore = isDemo
      ? {
          ...store,
          views: store.views.map((v) =>
            v.id === activeView.id ? bagToView(workingBag, v) : v,
          ),
          updatedAt: nowIso(),
        }
      : saveViewToStore(store, activeView.id, workingBag, pendingEdit.current);
    setStore(nextStore);
    setWorkingBag(null);
    pendingEdit.current = undefined;
    setDirty(false);
  }, [activeView.id, dirty, isDemo, store, workingBag]);

  const applySwitch = useCallback(
    (id: string) => {
      setUi(() => {
        const next = { activeViewId: id };
        if (!isDemo) saveUiState(next);
        return next;
      });
      setWorkingBag(null);
      pendingEdit.current = undefined;
      setDirty(false);
    },
    [isDemo],
  );

  const switchView = useCallback(
    (id: string): boolean => {
      if (id === ui.activeViewId) return true;
      if (!store.views.some((v) => v.id === id)) return false;
      applySwitch(id);
      return true;
    },
    [applySwitch, store.views, ui.activeViewId],
  );

  const discardChanges = useCallback(() => {
    setWorkingBag(null);
    pendingEdit.current = undefined;
    setDirty(false);
  }, []);

  const createView = useCallback(
    (name: string): string | null => {
      const trimmed = name.trim();
      if (!trimmed) return null;
      const id = newViewId();
      const coreBag = ensureCore(emptySankeyBag());
      const view: SankeyView = {
        id,
        name: trimmed,
        updatedAt: nowIso(),
        lines: coreBag.lines,
      };
      const next: SankeyViewsStore = {
        ...store,
        updatedAt: nowIso(),
        views: [...store.views, view],
      };
      setStore(next);
      if (!isDemo) saveSankeyViewsStore(next);
      applySwitch(id);
      return id;
    },
    [applySwitch, isDemo, store],
  );

  const saveViewAs = useCallback(
    (name: string): string | null => {
      const trimmed = name.trim();
      if (!trimmed) return null;
      const id = newViewId();
      const view: SankeyView = {
        id,
        name: trimmed,
        updatedAt: nowIso(),
        lines: bag.lines.map((l) => ({ ...l })),
        deletedIds: bag.deletedIds ? { ...bag.deletedIds } : undefined,
      };
      const next: SankeyViewsStore = {
        ...store,
        updatedAt: nowIso(),
        views: [...store.views, view],
      };
      setStore(next);
      if (!isDemo) saveSankeyViewsStore(next);
      applySwitch(id);
      setWorkingBag(null);
      pendingEdit.current = undefined;
      setDirty(false);
      return id;
    },
    [applySwitch, bag, isDemo, store],
  );

  const renameView = useCallback(
    (id: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const next: SankeyViewsStore = {
        ...store,
        updatedAt: nowIso(),
        views: store.views.map((v) =>
          v.id === id ? { ...v, name: trimmed, updatedAt: nowIso() } : v,
        ),
      };
      setStore(next);
      if (!isDemo) saveSankeyViewsStore(next);
    },
    [isDemo, store],
  );

  const deleteView = useCallback(
    (id: string): boolean => {
      if (store.views.length <= 1) return false;
      const idx = store.views.findIndex((v) => v.id === id);
      if (idx < 0) return false;
      const nextViews = store.views.filter((v) => v.id !== id);
      const next: SankeyViewsStore = {
        ...store,
        updatedAt: nowIso(),
        views: nextViews,
      };
      setStore(next);
      if (!isDemo) saveSankeyViewsStore(next);
      if (ui.activeViewId === id) {
        applySwitch(nextViews[Math.max(0, idx - 1)]!.id);
      }
      return true;
    },
    [applySwitch, isDemo, store, ui.activeViewId],
  );

  const duplicateView = useCallback(
    (name: string): string | null => {
      const trimmed = name.trim();
      if (!trimmed) return null;
      const id = newViewId();
      const view: SankeyView = {
        id,
        name: trimmed,
        updatedAt: nowIso(),
        lines: bag.lines.map((l) => ({ ...l })),
        deletedIds: bag.deletedIds ? { ...bag.deletedIds } : undefined,
      };
      const next: SankeyViewsStore = {
        ...store,
        updatedAt: nowIso(),
        views: [...store.views, view],
      };
      setStore(next);
      if (!isDemo) saveSankeyViewsStore(next);
      applySwitch(id);
      setWorkingBag(null);
      pendingEdit.current = undefined;
      setDirty(false);
      return id;
    },
    [applySwitch, bag, isDemo, store],
  );

  return {
    store,
    activeViewId: ui.activeViewId,
    activeView,
    bag,
    dirty,
    setBag,
    switchView,
    saveView,
    saveViewAs,
    createView,
    renameView,
    deleteView,
    duplicateView,
    discardChanges,
  };
}

