import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import type { SankeyViewsApi } from "@/features/sankey/lib/sankeyStore";
import { Field, inputClass, selectClass } from "@/shared/FormFields";
import { IconMoreVertical } from "@/shared/icons";
import { Button, Card, Chip } from "@/shared/ui";

type PendingSwitch = {
  viewId: string;
  viewName: string;
};

export function SankeyViewsMenu({
  api,
  isDemo,
}: {
  api: SankeyViewsApi;
  isDemo: boolean;
}) {
  const {
    store,
    activeView,
    activeViewId,
    dirty,
    switchView,
    saveView,
    saveViewAs,
    createView,
    renameView,
    deleteView,
    duplicateView,
    discardChanges,
  } = api;

  const [open, setOpen] = useState(false);
  const [pickId, setPickId] = useState(activeViewId);
  const [renameText, setRenameText] = useState(activeView.name);
  const [newName, setNewName] = useState("");
  const [saveAsName, setSaveAsName] = useState("");
  const [pendingSwitch, setPendingSwitch] = useState<PendingSwitch | null>(null);
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    setPickId(activeViewId);
    setRenameText(activeView.name);
  }, [open, activeViewId, activeView.name]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (!open && !pendingSwitch) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open, pendingSwitch]);

  function close() {
    setOpen(false);
    setPendingSwitch(null);
  }

  function trySwitch(viewId: string) {
    if (viewId === activeViewId) return;
    const target = store.views.find((v) => v.id === viewId);
    if (!target) return;
    if (dirty) {
      setPendingSwitch({ viewId, viewName: target.name });
      return;
    }
    switchView(viewId);
    setPickId(viewId);
  }

  function confirmSwitch(saveFirst: boolean) {
    if (!pendingSwitch) return;
    if (saveFirst) saveView();
    else discardChanges();
    switchView(pendingSwitch.viewId);
    setPickId(pendingSwitch.viewId);
    setPendingSwitch(null);
  }

  return (
    <>
      <button
        type="button"
        data-sankey-views-menu
        aria-label="Saved views"
        aria-haspopup="dialog"
        aria-expanded={open}
        className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-ink)] transition-colors hover:bg-black/[0.04] md:h-9 md:w-9 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]/35"
        onClick={() => setOpen(true)}
      >
        <IconMoreVertical size={18} />
      </button>

      {open
        ? createPortal(
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--color-ink)]/40 p-3 pt-[max(12px,env(safe-area-inset-top))] pb-[max(12px,env(safe-area-inset-bottom))]"
              onClick={close}
              role="presentation"
            >
              <div
                className="w-full max-w-md max-h-[min(90vh,calc(100dvh-1.5rem))] overflow-y-auto overscroll-contain"
                onClick={(e) => e.stopPropagation()}
                role="presentation"
              >
                <Card className="hover:!translate-y-0 hover:!shadow-[var(--shadow-card)]">
                  <div role="dialog" aria-modal="true" aria-labelledby={titleId}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2
                      id={titleId}
                      className="text-[16px] font-semibold tracking-tight text-[var(--color-ink)]"
                    >
                      Saved views
                    </h2>
                    <p className="mt-0.5 text-[12px] text-[var(--color-muted)]">
                      Named snapshots of the table and diagram.
                    </p>
                  </div>
                  {dirty ? (
                    <Chip tone="warn" data-sankey-dirty="1">
                      Unsaved
                    </Chip>
                  ) : null}
                </div>

                <div className="mt-4 grid gap-3">
                  <Field label="View">
                    <select
                      className={selectClass}
                      data-sankey-view-select
                      value={pickId}
                      onChange={(e) => trySwitch(e.target.value)}
                    >
                      {store.views.map((v) => (
                        <option key={v.id} value={v.id} data-sankey-view-option={v.id}>
                          {v.name}
                          {v.id === activeViewId && dirty ? " *" : ""}
                        </option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Rename view">
                    <div className="flex gap-2">
                      <input
                        className={inputClass}
                        data-sankey-rename-input
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        data-sankey-rename-btn
                        disabled={!renameText.trim() || renameText.trim() === activeView.name}
                        onClick={() => {
                          renameView(activeViewId, renameText);
                        }}
                      >
                        Rename
                      </Button>
                    </div>
                  </Field>

                  <Field label="New view">
                    <div className="flex gap-2">
                      <input
                        className={inputClass}
                        data-sankey-new-input
                        placeholder="e.g. Stress test"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        data-sankey-new-btn
                        disabled={!newName.trim()}
                        onClick={() => {
                          const id = createView(newName);
                          if (id) {
                            setNewName("");
                            setPickId(id);
                          }
                        }}
                      >
                        Create
                      </Button>
                    </div>
                  </Field>

                  <div className="flex flex-wrap gap-2 border-t border-[var(--color-line)] pt-3">
                    <Button
                      data-sankey-save-btn
                      disabled={!dirty}
                      onClick={() => {
                        saveView();
                      }}
                    >
                      Save
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      data-sankey-discard-btn
                      disabled={!dirty}
                      onClick={discardChanges}
                    >
                      Discard
                    </Button>
                  </div>

                  <Field label="Save as">
                    <div className="flex gap-2">
                      <input
                        className={inputClass}
                        data-sankey-saveas-input
                        placeholder="Copy under a new name"
                        value={saveAsName}
                        onChange={(e) => setSaveAsName(e.target.value)}
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        data-sankey-saveas-btn
                        disabled={!saveAsName.trim()}
                        onClick={() => {
                          const id = saveViewAs(saveAsName);
                          if (id) {
                            setSaveAsName("");
                            setPickId(id);
                          }
                        }}
                      >
                        Save as
                      </Button>
                    </div>
                  </Field>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      data-sankey-duplicate-btn
                      onClick={() => {
                        const suggested = `${activeView.name} copy`;
                        const id = duplicateView(suggested);
                        if (id) setPickId(id);
                      }}
                    >
                      Duplicate
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      data-sankey-delete-btn
                      disabled={store.views.length <= 1}
                      onClick={() => {
                        if (store.views.length <= 1) return;
                        if (
                          !window.confirm(
                            `Delete “${activeView.name}”? This cannot be undone.`,
                          )
                        ) {
                          return;
                        }
                        deleteView(activeViewId);
                        close();
                      }}
                    >
                      Delete view
                    </Button>
                  </div>
                </div>

                {isDemo ? (
                  <p className="mt-3 text-[12px] text-[var(--color-muted)]">
                    Demo — views stay in memory until you switch to Live.
                  </p>
                ) : null}

                <div className="mt-4">
                  <Button variant="secondary" onClick={close}>
                    Close
                  </Button>
                </div>
                  </div>
                </Card>
              </div>
            </div>,
            document.body,
          )
        : null}

      {pendingSwitch
        ? createPortal(
            <div
              className="fixed inset-0 z-[60] flex items-center justify-center bg-[var(--color-ink)]/50 p-3 pt-[max(12px,env(safe-area-inset-top))] pb-[max(12px,env(safe-area-inset-bottom))]"
              onClick={() => setPendingSwitch(null)}
              role="presentation"
            >
              <div
                className="w-full max-w-sm max-h-[min(90vh,calc(100dvh-1.5rem))] overflow-y-auto overscroll-contain"
                onClick={(e) => e.stopPropagation()}
                role="presentation"
              >
                <Card className="hover:!translate-y-0 hover:!shadow-[var(--shadow-card)]">
                  <div role="alertdialog" aria-labelledby={`${titleId}-dirty`}>
                <h3
                  id={`${titleId}-dirty`}
                  className="text-[15px] font-semibold text-[var(--color-ink)]"
                >
                  Unsaved changes
                </h3>
                <p className="mt-1 text-sm text-[var(--color-muted)]">
                  Save changes to “{activeView.name}” before opening “
                  {pendingSwitch.viewName}”?
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button data-sankey-dirty-save onClick={() => confirmSwitch(true)}>
                    Save & switch
                  </Button>
                  <Button
                    variant="secondary"
                    data-sankey-dirty-discard
                    onClick={() => confirmSwitch(false)}
                  >
                    Discard & switch
                  </Button>
                  <Button variant="ghost" onClick={() => setPendingSwitch(null)}>
                    Stay
                  </Button>
                </div>
                  </div>
                </Card>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
