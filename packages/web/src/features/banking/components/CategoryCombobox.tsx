import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { inputClass } from "@/shared/FormFields";
import { cn } from "@/shared/format";

/**
 * Table-cell variant: same tokens as `inputClass` but sized for a dense row.
 * (Kept separate because `cn` does not merge conflicting utilities.)
 */
const compactInputClass =
  "w-full min-w-0 max-w-full min-h-10 rounded-[var(--radius-sm)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)] outline-none transition-shadow placeholder:text-[var(--color-muted)]/70 focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent)]/20 disabled:cursor-not-allowed disabled:opacity-50 md:min-h-8 md:px-2 md:py-1 md:text-xs";

const PHONE_QUERY = "(max-width: 767px)";

/**
 * Phones get an in-flow menu under the input: a fixed, portaled list fights
 * the iOS keyboard (the visual viewport shrinks, `innerHeight` does not) and
 * used to land on top of the field. Desktop keeps the portal so table
 * overflow cannot clip it.
 */
function useIsPhone(): boolean {
  const [phone, setPhone] = useState(
    () => typeof window !== "undefined" && window.matchMedia(PHONE_QUERY).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY);
    const sync = () => setPhone(mq.matches);
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return phone;
}

type Props = {
  value: string;
  options: string[];
  disabled?: boolean;
  /** Compact table cell styling */
  compact?: boolean;
  placeholder?: string;
  className?: string;
  /** Fill the parent (forms); default caps the width for table cells. */
  fluid?: boolean;
  /**
   * Called when user picks an existing category or creates a new name.
   * Parent should open apply-to-similar / persist.
   */
  onChange: (next: string, meta: { created: boolean }) => void;
  /** Optional: create custom category in store when user picks “Create …” */
  onCreate?: (name: string) => void;
};

function norm(s: string) {
  return s.trim().toLowerCase();
}

/**
 * Typeahead category picker: filter existing, click match, or create new.
 * Menu is portaled so table overflow does not clip it.
 */
export function CategoryCombobox({
  value,
  options,
  disabled,
  compact = true,
  placeholder = "Type a category…",
  className,
  fluid = false,
  onChange,
  onCreate,
}: Props) {
  const listId = useId();
  const phone = useIsPhone();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(value);
  const [highlight, setHighlight] = useState(0);
  const [menuBox, setMenuBox] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
  } | null>(null);

  useEffect(() => {
    if (!open) setQuery(value);
  }, [value, open]);

  const filtered = useMemo(() => {
    const q = norm(query);
    if (!q) return options.slice(0, 40);
    const starts: string[] = [];
    const contains: string[] = [];
    for (const opt of options) {
      const n = norm(opt);
      if (n === q) starts.unshift(opt);
      else if (n.startsWith(q)) starts.push(opt);
      else if (n.includes(q)) contains.push(opt);
    }
    return [...starts, ...contains].slice(0, 40);
  }, [options, query]);

  const exactMatch = useMemo(
    () => options.find((o) => norm(o) === norm(query)),
    [options, query],
  );

  const canCreate =
    query.trim().length > 0 &&
    !exactMatch &&
    !options.some((o) => norm(o) === norm(query));

  const items = useMemo(() => {
    const list: Array<
      | { type: "option"; name: string }
      | { type: "create"; name: string }
    > = filtered.map((name) => ({ type: "option" as const, name }));
    if (canCreate) {
      list.push({ type: "create", name: query.trim() });
    }
    return list;
  }, [filtered, canCreate, query]);

  useEffect(() => {
    setHighlight(0);
  }, [query, open]);

  const updateMenuPosition = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const width = Math.max(r.width, compact ? 160 : 220);
    let left = r.left;
    if (left + width > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - width - 8);
    }
    // Prefer below; when flipped above, anchor the menu's *bottom* to the
    // input so it grows upward instead of covering the field.
    const below = r.bottom + 4;
    const viewportH = window.visualViewport?.height ?? window.innerHeight;
    const spaceBelow = viewportH - below;
    const flip = spaceBelow < 160 && r.top > 180;
    setMenuBox(
      flip
        ? { bottom: window.innerHeight - r.top + 4, left, width }
        : { top: below, left, width },
    );
  }, [compact]);

  useLayoutEffect(() => {
    if (!open || phone) {
      setMenuBox(null);
      return;
    }
    updateMenuPosition();
    const onScroll = () => updateMenuPosition();
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [open, phone, updateMenuPosition, query]);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      const t = e.target as Node;
      if (rootRef.current?.contains(t)) return;
      if (menuRef.current?.contains(t)) return;
      setOpen(false);
      setQuery(value);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open, value]);

  const onBlur = useCallback(() => {
    window.setTimeout(() => {
      const active = document.activeElement;
      if (rootRef.current?.contains(active)) return;
      if (menuRef.current?.contains(active)) return;
      setOpen(false);
      setQuery(value);
    }, 120);
  }, [value]);

  const pick = useCallback(
    (name: string, created: boolean) => {
      const clean = name.trim();
      if (!clean) return;
      if (created && onCreate) onCreate(clean);
      if (norm(clean) === norm(value) && !created) {
        setOpen(false);
        setQuery(value);
        return;
      }
      onChange(clean, { created });
      setQuery(clean);
      setOpen(false);
      // Release focus so the phone keyboard drops before the Apply sheet opens.
      inputRef.current?.blur();
    },
    [onChange, onCreate, value],
  );

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!open && (e.key === "ArrowDown" || e.key === "Enter")) {
      setOpen(true);
      e.preventDefault();
      return;
    }
    if (!open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      setQuery(value);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((h) => Math.min(Math.max(items.length - 1, 0), h + 1));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => Math.max(0, h - 1));
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const item = items[highlight];
      if (!item) {
        if (canCreate) pick(query.trim(), true);
        return;
      }
      if (item.type === "create") pick(item.name, true);
      else pick(item.name, false);
    }
  }

  const optionId = (i: number) => `${listId}-opt-${i}`;
  const dense = compact && !phone;
  const optionBase = cn(
    "flex w-full cursor-pointer items-center gap-1 text-left text-[var(--color-ink-secondary)]",
    dense ? "px-2.5 py-1.5 text-xs" : "min-h-10 px-3 py-2 text-sm md:min-h-0",
  );

  const listClass =
    "overflow-auto rounded-[var(--radius-md)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] py-1 shadow-[var(--shadow-card)]";

  const listBody =
    items.length === 0 ? (
              <li
                role="presentation"
                className={cn(
                  "text-[var(--color-muted)]",
                  dense ? "px-2.5 py-2 text-xs" : "px-3 py-2 text-sm",
                )}
              >
                Type a name to create a category
              </li>
            ) : (
              items.map((item, i) => {
                const active = i === highlight;
                if (item.type === "create") {
                  return (
                    <li
                      key={`create-${item.name}`}
                      id={optionId(i)}
                      role="option"
                      aria-selected={active}
                      className={cn(
                        optionBase,
                        active
                          ? "bg-[var(--color-surface-muted)] text-[var(--color-ink)]"
                          : "hover:bg-[var(--color-surface-muted)]",
                      )}
                      onMouseEnter={() => setHighlight(i)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        pick(item.name, true);
                      }}
                    >
                      <span className="font-semibold text-[var(--color-accent)]">
                        Create
                      </span>
                      <span className="min-w-0 truncate">“{item.name}”</span>
                    </li>
                  );
                }
                const isCurrent = norm(item.name) === norm(value);
                return (
                  <li
                    key={item.name}
                    id={optionId(i)}
                    role="option"
                    aria-selected={active}
                    className={cn(
                      optionBase,
                      active
                        ? "bg-[var(--color-surface-muted)] font-medium text-[var(--color-ink)]"
                        : "hover:bg-[var(--color-surface-muted)]",
                      isCurrent && "font-medium text-[var(--color-accent)]",
                    )}
                    onMouseEnter={() => setHighlight(i)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pick(item.name, false);
                    }}
                  >
                    <span className="min-w-0 truncate">{item.name}</span>
                  </li>
                );
              })
            );

  const showMenu = open && !disabled;
  const menu = !showMenu ? null : phone ? (
    <ul
      ref={menuRef}
      id={listId}
      role="listbox"
      aria-label="Categories"
      className={cn(listClass, "mt-1 max-h-56")}
    >
      {listBody}
    </ul>
  ) : menuBox ? (
    createPortal(
      <ul
        ref={menuRef}
        id={listId}
        role="listbox"
        aria-label="Categories"
        style={{
          position: "fixed",
          top: menuBox.top,
          bottom: menuBox.bottom,
          left: menuBox.left,
          width: menuBox.width,
          maxHeight: 208,
        }}
        className={cn(listClass, "z-[80]")}
      >
        {listBody}
      </ul>,
      document.body,
    )
  ) : null;

  return (
    <div
      ref={rootRef}
      className={cn(
        "relative",
        fluid ? "w-full" : "min-w-[7.5rem] max-w-full md:max-w-[14rem]",
        className,
      )}
    >
      <input
        ref={inputRef}
        type="text"
        disabled={disabled}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={
          open && items.length > 0 ? optionId(highlight) : undefined
        }
        aria-label="Category"
        autoComplete="off"
        value={open ? query : value}
        placeholder={placeholder}
        onFocus={() => {
          setOpen(true);
          setQuery(value);
          requestAnimationFrame(() => inputRef.current?.select());
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          if (!open) setOpen(true);
        }}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        className={compact ? compactInputClass : inputClass}
      />
      {menu}
    </div>
  );
}
