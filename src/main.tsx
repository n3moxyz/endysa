import { useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  Plus,
  Heart,
  Search,
  Check,
  Shuffle,
  Maximize2,
  Minimize2,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Shirt,
  LayoutGrid,
  X,
  Ellipsis,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
} from "lucide-react";
import {
  categories,
  clear,
  matches,
  slot,
  nextId,
  removeItem,
  type Item,
  type Closet,
  type Look,
  type Filter,
  type Slot,
} from "./model";
import { read, write } from "./store";
import { Editor } from "./editor";
import "./style.css";

type Page = "Fitting room" | "My closet" | "Saved outfits";
type Modal =
  | { kind: "edit"; item?: Item; row?: Slot }
  | { kind: "detail" | "delete"; item: Item }
  | { kind: "filters" | "options" | "expanded" }
  | { kind: "unsave"; look: Look };
const pages = ["Fitting room", "My closet", "Saved outfits"] as const;
const slots = ["top", "bottom"] as const;
const same = (a: Look, b: Look) => a.top === b.top && a.bottom === b.bottom;

const title = (s: Slot) => (s === "top" ? "Top" : "Bottom");

function Dialog({
  close,
  title,
  children,
  wide = false,
}: {
  close: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className={wide ? "expanded" : ""}
      ref={ref}
      onCancel={close}
      aria-label={title}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="inside">
        {!wide && (
          <div className="dialogHead">
            <h2>{title}</h2>
            <button className="circle" aria-label="Close" onClick={close}>
              <X />
            </button>
          </div>
        )}
        {children}
      </div>
    </dialog>
  );
}
function Note({ side }: { side: Slot }) {
  return (
    <div className={"note " + side} aria-hidden="true">
      {title(side)}
      <svg
        viewBox="0 0 64 42"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 3Q7 34 58 31m-10-8 11 8-12 8" />
      </svg>
    </div>
  );
}
function Stars() {
  return (
    <svg
      className="stars"
      viewBox="0 0 58 64"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M23 11Q24 31 40 32Q24 33 23 53Q21 33 6 32Q22 31 23 11ZM43 2Q44 12 51 13Q44 14 43 24Q42 14 35 13Q42 12 43 2Z" />
      <path d="M45 41v13m-6-7h12" />
    </svg>
  );
}
function Piece({
  row,
  item,
  move,
  open,
  disabled,
}: {
  row: Slot;
  item?: Item;
  move: (step: number) => void;
  open: () => void;
  disabled: boolean;
}) {
  const start = useRef<[number, number] | null>(null);
  const swiped = useRef(false);
  function swipe(x: number, y: number) {
    if (!start.current) return;
    const dx = x - start.current[0],
      dy = y - start.current[1];
    start.current = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > 1.4 * Math.abs(dy)) {
      swiped.current = true;
      move(dx < 0 ? 1 : -1);
    }
  }
  return (
    <section
      aria-label={title(row)}
      className={"piece " + row}
      onTouchStart={(e) => {
        swiped.current = false;
        start.current = [e.touches[0].clientX, e.touches[0].clientY];
      }}
      onTouchEnd={(e) =>
        swipe(e.changedTouches[0].clientX, e.changedTouches[0].clientY)
      }
      onClickCapture={(e) => {
        if (swiped.current && e.detail) {
          e.stopPropagation();
          swiped.current = false;
        }
      }}
    >
      <button
        className="circle arrow"
        disabled={disabled}
        aria-label={"Previous " + row}
        onClick={() => move(-1)}
      >
        <ChevronLeft />
      </button>
      <button
        className="garment"
        aria-label={item ? "View " + item.name : "Add a " + row}
        onClick={open}
      >
        {item ? (
          <img draggable="false" src={item.photo} alt={item.name} />
        ) : (
          <span>
            <Plus /> Add a {row}
          </span>
        )}
      </button>
      <button
        className="circle arrow"
        disabled={disabled}
        aria-label={"Next " + row}
        onClick={() => move(1)}
      >
        <ChevronRight />
      </button>
      <Note side={row} />
    </section>
  );
}
function Filters({
  filter,
  items,
  apply,
}: {
  filter: Filter;
  items: Item[];
  apply: (f: Filter) => void;
}) {
  const [draft, set] = useState(filter);
  return (
    <>
      <label>
        Category
        <select
          value={draft.category}
          onChange={(e) =>
            set({
              ...draft,
              category: e.target.value,
              group: e.target.value
                ? slot(e.target.value as Item["category"])
                : "all",
            })
          }
        >
          <option value="">All categories</option>
          {categories
            .filter((cat) => items.some((i) => i.category === cat))
            .map((c) => (
              <option key={c}>{c}</option>
            ))}
        </select>
      </label>
      <label>
        Color
        <select
          value={draft.color}
          onChange={(e) => set({ ...draft, color: e.target.value })}
        >
          <option value="">All colors</option>
          {[...new Set(items.map((i) => i.color).filter(Boolean))]
            .sort()
            .map((c) => (
              <option key={c}>{c}</option>
            ))}
        </select>
      </label>
      <div className="actions">
        <button className="outline" onClick={() => apply(clear)}>
          Clear all
        </button>
        <button className="solid" onClick={() => apply(draft)}>
          Apply filters
        </button>
      </div>
    </>
  );
}
function App({ data }: { data: Closet }) {
  const [db, setDb] = useState(data);
  const [page, setPage] = useState<Page>("Fitting room");
  const [modal, setModal] = useState<Modal | null>(null);
  const [filter, setFilter] = useState(clear);
  const [pools, setPools] = useState<Record<Slot, Filter>>({
    top: clear,
    bottom: clear,
  });
  const [chosen, choose] = useState<Look>(
    () =>
      Object.fromEntries(
        slots.map((s) => [
          s,
          data.items.find(
            (i) => (!data.hideSamples || !i.sample) && slot(i.category) === s,
          )?.id ?? "",
        ]),
      ) as Look,
  );
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const busy = useRef(false);
  const grid = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<number>(0);
  function toast(message: string) {
    window.clearTimeout(toastTimer.current);
    setNotice(message);
    toastTimer.current = window.setTimeout(() => setNotice(""), 2600);
  }
  useEffect(() => {
    document.title = "Pairly · " + page;
  }, [page]);
  async function commit(next: Closet) {
    if (busy.current) return false;
    busy.current = true;
    try {
      setDb(await write(next));
      return true;
    } catch (err) {
      setFailure(
        err instanceof Error
          ? err.message
          : "Storage unavailable. Check your browser settings.",
      );
      return false;
    } finally {
      busy.current = false;
    }
  }
  const studio = page === pages[0],
    library = page === pages[1];
  const items = db.items.filter((i) => !db.hideSamples || !i.sample);
  const find = (id: string) => db.items.find((i) => i.id === id);
  const visible = items.filter((i) => matches(i, filter));
  const bySlot = (s: Slot) => items.filter((i) => slot(i.category) === s);
  const activeFilter = (s: Slot) => {
    const filtering = Boolean(
      filter.q || filter.category || filter.color || filter.group !== "all",
    );
    return filtering && visible.some((i) => slot(i.category) === s)
      ? filter
      : pools[s];
  };
  const pool = (s: Slot) => {
    const active = activeFilter(s);
    const all = bySlot(s),
      subset = all.filter((i) => matches(i, active));
    return subset.length ? subset : all;
  };
  const current = (s: Slot) =>
    bySlot(s).find((i) => i.id === chosen[s]) ?? pool(s)[0];
  const look = {
    top: current("top")?.id ?? "",
    bottom: current("bottom")?.id ?? "",
  };
  const saved = db.looks.some((l) => same(l, look));
  function close() {
    setModal(null);
    setFailure("");
  }
  function reset() {
    grid.current?.scrollTo(0, 0);
    setFilter(clear);
    setPools({ top: clear, bottom: clear });
  }
  function navigate(p: Page) {
    close();
    setPage(p);
    reset();
    window.scrollTo(0, 0);
    grid.current?.scrollTo(0, 0);
  }
  function select(item: Item) {
    const s = slot(item.category);
    if (studio) {
      setPools({ ...pools, [s]: activeFilter(s) });
      if (window.matchMedia("(max-width:700px)").matches) window.scrollTo(0, 0);
    }
    choose({ ...look, [s]: item.id });
    if (library) {
      navigate(pages[0]);
      setPools((prev) => ({ ...prev, [s]: filter }));
    } else close();
  }
  function search(next: Filter) {
    setFilter(next);
    grid.current?.scrollTo(0, 0);
    if (next === clear) reset();
  }
  function move(s: Slot, step: number) {
    const id = nextId(pool(s), look[s], step);
    setPools({ ...pools, [s]: activeFilter(s) });
    choose({ ...look, [s]: id });
  }
  function randomize() {
    const next = { ...look };
    for (const s of slots) {
      const options = pool(s).filter((i) => i.id !== look[s]);
      if (options.length)
        next[s] = options[Math.floor(Math.random() * options.length)].id;
    }
    if (same(next, look)) toast("Clear filters to try more combinations.");
    choose(next);
  }
  async function toggle(l: Look) {
    const exists = db.looks.some((pair) => same(pair, l));
    if (
      await commit({
        ...db,
        looks: exists
          ? db.looks.filter((pair) => !same(pair, l))
          : [l, ...db.looks],
      })
    ) {
      if (modal?.kind === "unsave") close();
      toast(exists ? "Outfit removed from saved" : "Outfit saved");
    }
  }
  async function save(item: Item) {
    const prev = find(item.id);
    let next = db;
    if (
      prev &&
      slot(prev.category) !== slot(item.category) &&
      db.looks.some((l) => l.top === item.id || l.bottom === item.id)
    ) {
      setFailure(
        "Remove this item from saved outfits before moving it between tops and bottoms.",
      );
      return;
    }
    if (!prev) next = { ...db, items: [item, ...db.items] };
    else
      next = {
        ...db,
        items: db.items.map((i) => (i.id === item.id ? item : i)),
      };
    if (await commit(next)) {
      close();
      reset();
      if (!prev) {
        choose({ ...look, [slot(item.category)]: item.id });
        navigate(pages[0]);
      }
      toast(prev ? "Changes saved" : "Added to your closet");
    }
  }
  async function remove(item: Item) {
    if (await commit(removeItem(db, item.id))) {
      close();
      reset();
      toast("Item deleted");
    }
  }
  const add = () => setModal({ kind: "edit" });
  const details = (item: Item) => setModal({ kind: "detail", item });
  const savedLooks = db.looks.filter(
    (l) => !db.hideSamples || (!find(l.top)?.sample && !find(l.bottom)?.sample),
  );
  const restricted = slots.some((s) => pool(s).length < bySlot(s).length);
  const hasFilter = Boolean(
    filter.q || filter.category || filter.color || filter.group !== "all",
  );
  function board(expanded = false) {
    return (
      <div className="board">
        <div className="boardHead">
          <button className="shuffle" onClick={randomize}>
            <Shuffle />
            Shuffle
          </button>
          {restricted && (
            <button
              className="reset"
              aria-label="Reset outfit filters"
              onClick={reset}
            >
              {slots
                .map((s) => {
                  const count = pool(s).length;
                  return count + " " + s + (count === 1 ? "" : "s");
                })
                .join(" · ")}{" "}
              <X />
            </button>
          )}
          <button
            className="circle expand"
            aria-label={expanded ? "Close preview" : "Expand outfit"}
            onClick={() =>
              expanded ? close() : setModal({ kind: "expanded" })
            }
          >
            {expanded ? <Minimize2 /> : <Maximize2 />}
          </button>
        </div>
        <div className="outfit">
          <Stars />
          {slots.map((s) => (
            <Piece
              key={s}
              row={s}
              item={current(s)}
              disabled={!pool(s).some((i) => i.id !== look[s])}
              move={(step) => move(s, step)}
              open={() => {
                const i = current(s);
                if (i) details(i);
                else setModal({ kind: "edit", row: s });
              }}
            />
          ))}
        </div>
        <div className="boardFoot">
          <button
            className="solid save"
            disabled={!look.top || !look.bottom}
            aria-pressed={saved}
            onClick={() => toggle(look)}
          >
            <Heart fill={saved ? "currentColor" : "none"} />
            {saved ? "Outfit saved" : "Save outfit"}
          </button>
        </div>
        <span className="sr" aria-live="polite">
          {current("top")?.name} with {current("bottom")?.name}
        </span>
        {expanded && notice && (
          <div className="toast" role="status">
            {notice}
          </div>
        )}
      </div>
    );
  }
  const alerts = failure && (
    <div role="alert" className="error">
      {failure}
      <button aria-label="Dismiss" onClick={() => setFailure("")}>
        <X />
      </button>
    </div>
  );
  const item = modal && "item" in modal ? modal.item : undefined;
  return (
    <>
      <header>
        <div className="bar">
          <button className="logo" onClick={() => navigate(pages[0])}>
            <img src="/bow.svg" alt="" />
            Pairly
          </button>
          <nav>
            {pages.map((p, i) => (
              <button
                key={p}
                aria-current={page === p ? "page" : undefined}
                onClick={() => navigate(p)}
              >
                {[<Shirt />, <LayoutGrid />, <Heart />][i]}
                {p}
              </button>
            ))}
          </nav>
          <button className="solid add" onClick={add}>
            <Plus />
            Add item
          </button>
        </div>
      </header>
      <main className={studio ? "studio" : "library"}>
        {studio && board()}
        {studio || library ? (
          <section className="closet">
            <div className="heading">
              <h1>My closet</h1>
              <span>
                {items.length} {items.length === 1 ? "item" : "items"}
              </span>
              <button
                className="circle more"
                aria-label="Closet settings"
                onClick={() => setModal({ kind: "options" })}
              >
                <Ellipsis />
              </button>
            </div>
            <div className="row tools">
              <div className="search">
                <Search />
                <input
                  aria-label="Search closet"
                  placeholder="Search by item, color, or brand"
                  value={filter.q}
                  onChange={(e) => search({ ...filter, q: e.target.value })}
                />
                {filter.q && (
                  <button
                    aria-label="Clear search"
                    onClick={() => search({ ...filter, q: "" })}
                  >
                    <X />
                  </button>
                )}
              </div>
              <button
                aria-label="Filters"
                className={
                  "filter outline " +
                  (filter.color || filter.category ? "active" : "")
                }
                onClick={() => setModal({ kind: "filters" })}
              >
                <SlidersHorizontal />
                Filters
              </button>
            </div>
            <div className="tabs">
              {(["all", "top", "bottom"] as const).map((g) => (
                <button
                  key={g}
                  aria-pressed={g === filter.group}
                  onClick={() => {
                    if (g === "all") reset();
                    search({ ...clear, group: g });
                  }}
                >
                  {g === "all" ? "All items" : title(g) + "s"}
                </button>
              ))}
              {(filter.category || filter.color) && (
                <button className="clear" onClick={() => search(clear)}>
                  {[filter.color, filter.category].filter(Boolean).join(" ")}
                  <X />
                </button>
              )}
            </div>
            <div className="grid" ref={grid}>
              {visible.map((i) => {
                const selected =
                  studio && (i.id === look.top || i.id === look.bottom);
                return (
                  <button
                    className="tile"
                    key={i.id}
                    aria-pressed={studio ? selected : undefined}
                    onClick={() => (studio ? select(i) : details(i))}
                  >
                    <span className="thumb">
                      <img draggable="false" alt="" src={i.photo} />
                      {selected && (
                        <span className="tick">
                          <Check />
                        </span>
                      )}
                    </span>
                    <span className="itemname">{i.name}</span>
                    <span className="brand">
                      {i.brand || i.color || i.category}
                      {library && i.size ? " · " + i.size : ""}
                    </span>
                  </button>
                );
              })}
              {!visible.length && (
                <div className="empty">
                  <Shirt />
                  <h2>{hasFilter ? "No matches" : "Your closet is empty"}</h2>
                  <button
                    className="outline"
                    onClick={() => (hasFilter ? search(clear) : add())}
                  >
                    {hasFilter ? "Clear filters" : "Add item"}
                  </button>
                </div>
              )}
            </div>
          </section>
        ) : (
          <section>
            <h1>Saved outfits</h1>
            {!savedLooks.length ? (
              <div className="empty">
                <Heart />
                <h2>No outfits saved yet</h2>
                <button className="solid" onClick={() => navigate(pages[0])}>
                  Try a combination
                </button>
              </div>
            ) : (
              <div className="looks">
                {savedLooks.map((l) => (
                  <div key={l.top + l.bottom}>
                    <button
                      className="pair"
                      onClick={() => {
                        choose(l);
                        navigate(pages[0]);
                      }}
                    >
                      {slots.map((s) => (
                        <img
                          key={s}
                          src={find(l[s])!.photo}
                          alt={find(l[s])!.name}
                        />
                      ))}
                    </button>
                    <button
                      aria-label="Remove saved outfit"
                      className="circle unsave"
                      onClick={() => setModal({ kind: "unsave", look: l })}
                    >
                      <Heart fill="currentColor" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>
      {notice && !modal && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
      {!modal && alerts}
      {modal && (
        <Dialog
          key={modal.kind}
          wide={modal.kind === "expanded"}
          title={
            {
              edit: item ? "Edit item" : "Add item",
              options: "Closet settings",
              filters: "Filter closet",
              expanded: "Outfit preview",
              detail: "Item details",
              delete: "Delete item?",
              unsave: "Remove saved outfit?",
            }[modal.kind]
          }
          close={close}
        >
          {alerts}
          {modal.kind === "expanded" && board(true)}
          {modal.kind === "edit" && (
            <Editor
              bottom={modal.row === "bottom"}
              item={item}
              save={save}
              remove={(i) => setModal({ kind: "delete", item: i })}
            />
          )}
          {modal.kind === "filters" && (
            <Filters
              filter={filter}
              items={items}
              apply={(f) => {
                search(f);
                close();
              }}
            />
          )}
          {modal.kind === "options" && (
            <>
              <p>
                Photos, item details and saved outfits stay in this browser.
                Clearing site data deletes them.
              </p>
              <p>
                Start with the sample pieces or hide them to see only your own
                clothes. This also hides outfits with sample pieces.
              </p>
              <button
                className="outline"
                onClick={async () => {
                  if (await commit({ ...db, hideSamples: !db.hideSamples })) {
                    reset();
                    close();
                  }
                }}
              >
                {db.hideSamples ? <Eye /> : <EyeOff />}
                {db.hideSamples ? "Show sample items" : "Hide sample items"}
              </button>
            </>
          )}
          {modal.kind === "detail" && item && (
            <>
              <div className="detail">
                <img alt={item.name} src={item.photo} />
              </div>
              <h2>{item.name}</h2>
              <p>
                {[
                  item.sample ? "Sample item" : "",
                  item.category,
                  item.color,
                  item.brand,
                  item.size && "Size " + item.size,
                  item.price &&
                    item.currency + " " + Number(item.price).toFixed(2),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <div className="actions">
                <button
                  className="outline"
                  onClick={() => setModal({ kind: "edit", item })}
                >
                  <Pencil />
                  Edit
                </button>
                <button
                  className="solid"
                  onClick={() => {
                    select(item);
                  }}
                >
                  Try on
                </button>
              </div>
            </>
          )}
          {modal.kind === "delete" && item && (
            <>
              <p>
                This removes {item.name} and any saved outfits containing it.
              </p>
              <div className="actions">
                <button className="outline" onClick={close}>
                  Cancel
                </button>
                <button className="solid" onClick={() => remove(item)}>
                  <Trash2 />
                  Delete item
                </button>
              </div>
            </>
          )}
          {modal.kind === "unsave" && (
            <>
              <p>Both pieces will stay in your closet.</p>
              <div className="actions">
                <button className="outline" onClick={close}>
                  Cancel
                </button>
                <button className="solid" onClick={() => toggle(modal.look)}>
                  Remove outfit
                </button>
              </div>
            </>
          )}
        </Dialog>
      )}
    </>
  );
}
const root = createRoot(document.getElementById("root")!);
read()
  .then((data) => root.render(<App data={data} />))
  .catch(() =>
    root.render(
      <div className="empty">
        <h2>Browser storage unavailable</h2>
        <p>Allow site storage, then reload to open your closet.</p>
      </div>,
    ),
  );
