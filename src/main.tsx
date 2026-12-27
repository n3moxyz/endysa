import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import {
  Plus,
  Bookmark,
  Search,
  Check,
  Shuffle,
  Maximize2,
  Minimize2,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Shirt,
  X,
  Ellipsis,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  Camera,
} from "lucide-react";
import {
  assemble,
  blank,
  categories,
  clear,
  complete,
  groups,
  ids,
  matches,
  same,
  slot,
  visibleLook,
  wear,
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
import { Extraction, type SavePieces } from "./vision/extraction";
import { type Scene } from "./vision/labels";
import { Mirror, Portrait, type Settings } from "./vision/mirror";
import { useRender } from "./render/useRender";
import "./style.css";
import "./vision.css";

type Page = "Fitting room" | "Wardrobe" | "Saved outfits";
type Modal =
  | { kind: "edit"; item?: Item; row?: Slot; isolate?: boolean }
  | { kind: "detail"; item: Item }
  | { kind: "filters" | "options" | "expanded" | "portrait" | "scan" }
  | { kind: "unsave"; look: Look };
const pages = ["Fitting room", "Wardrobe", "Saved outfits"] as const;
const title = (s: Slot) =>
  s === "dress" ? "One-piece" : s === "top" ? "Top" : "Bottom";

function Dialog({
  close,
  title,
  children,
  wide = false,
  covered = false,
}: {
  close: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
  covered?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // Close while still attached so the browser restores the opener's focus.
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className={
        wide
          ? "expanded"
          : [
                "Add item",
                "Edit item",
                "Virtual mirror",
                "Outfit photo",
              ].includes(title)
            ? "editing"
            : ""
      }
      ref={ref}
      aria-hidden={covered || undefined}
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
  const [deleting, setDeleting] = useState(false);
  const [filter, setFilter] = useState(clear);
  const [portrait, setPortrait] = useState<Scene>();
  const [mirror, setMirror] = useState(false);
  const [fit, setFit] = useState<Settings>({});
  const [pools, setPools] = useState<Record<Slot, Filter>>({
    top: clear,
    bottom: clear,
    dress: clear,
  });
  const [chosen, choose] = useState<Look>(blank);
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
    document.title = "Endysa · " + page;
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
  const sampleOnly = items.length > 0 && items.every((i) => i.sample);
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
  const look = visibleLook(chosen, items);
  const current = (s: Slot) => find(look[s] ?? "");
  const slots: Slot[] = look.dress ? ["dress"] : ["top", "bottom"];
  const canChange = (s: Slot) => pool(s).some((i) => i.id !== look[s]);
  const accessories = (look.extras ?? []).map((id) => find(id)!);
  const rendering = useRender(
    portrait,
    current(slots[0]),
    slots.length > 1 ? current(slots[1]) : undefined,
  );
  const saved = db.looks.some((l) => same(l, look));
  function close() {
    setDeleting(false);
    setModal(null);
    setFailure("");
  }
  function reset() {
    grid.current?.scrollTo(0, 0);
    setFilter(clear);
    setPools({ top: clear, bottom: clear, dress: clear });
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
      if (s !== "extra") setPools({ ...pools, [s]: activeFilter(s) });
      if (window.matchMedia("(max-width:700px)").matches) window.scrollTo(0, 0);
    }
    choose(
      library && ids(look).includes(item.id) ? look : wear(look, item, items),
    );
    if (library) {
      navigate(pages[0]);
      if (s !== "extra") setPools((prev) => ({ ...prev, [s]: filter }));
    } else close();
  }
  function search(next: Filter) {
    setFilter(next);
    grid.current?.scrollTo(0, 0);
    if (next === clear) reset();
  }
  function move(s: Slot, step: number) {
    const id = nextId(pool(s), look[s] ?? "", step);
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
      (slot(prev.category) !== slot(item.category) ||
        (slot(item.category) === "extra" && prev.category !== item.category)) &&
      db.looks.some((l) => ids(l).includes(item.id))
    ) {
      setFailure(
        "Remove this item from saved outfits before changing its place in the outfit.",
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
        choose(wear(look, item, next.items));
        navigate(pages[0]);
      } else if (
        prev.category !== item.category &&
        ids(look).includes(item.id)
      ) {
        // Move the worn piece without toggling it off or keeping a second bag.
        const extras = look.extras?.filter((id) => id !== item.id);
        choose(wear({ ...look, extras }, item, next.items));
      }
      toast(prev ? "Changes saved" : "Added to your wardrobe");
    }
  }
  function showPortrait(scene?: Scene) {
    setPortrait(scene);
    setMirror(!!scene);
    setFit({});
    close();
  }
  const savePieces: SavePieces = async (pieces, asLook, scene, more) => {
    const selected = assemble(pieces);
    const all = [...pieces, ...db.items];
    if (
      await commit({
        ...db,
        items: all,
        looks: asLook ? [selected, ...db.looks] : db.looks,
      })
    ) {
      choose(complete(selected) ? selected : assemble(pieces, look, all));
      if (scene) {
        setPortrait(scene);
        setMirror(true);
        setFit({});
      }
      if (!more) {
        navigate(pages[0]);
        toast(
          asLook
            ? "Pieces and outfit saved"
            : pieces.length === 1
              ? "Piece added"
              : pieces.length + " pieces added",
        );
      } else setFailure("");
      return true;
    }
    return false;
  };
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
    (l) => !db.hideSamples || ids(l).every((id) => !find(id)?.sample),
  );
  const restricted = slots.some((s) => pool(s).length < bySlot(s).length);
  const hasFilter = Boolean(
    filter.q || filter.category || filter.color || filter.group !== "all",
  );
  function board(expanded = false) {
    return (
      <div className={"board" + (mirror ? " reflecting" : "")}>
        <div className="boardHead">
          <div className="viewModes">
            <button aria-pressed={!mirror} onClick={() => setMirror(false)}>
              Flat lay
            </button>
            <button
              aria-pressed={mirror}
              onClick={() =>
                portrait ? setMirror(true) : setModal({ kind: "portrait" })
              }
            >
              Virtual mirror
            </button>
          </div>
          {mirror && (
            <button
              className="circle changePhoto"
              aria-label="Mirror photo"
              onClick={() => setModal({ kind: "portrait" })}
            >
              <Camera />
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
        {restricted && (
          <button
            className="reset"
            aria-label="Reset outfit filters"
            onClick={reset}
          >
            {slots
              .map((s) => {
                const count = pool(s).length;
                return (
                  count +
                  " " +
                  (s === "dress" ? "one-piece" : s) +
                  (count === 1 ? "" : "s")
                );
              })
              .join(" · ")}{" "}
            <X />
          </button>
        )}
        {mirror && portrait ? (
          <Mirror
            scene={portrait}
            rendering={rendering}
            pieces={slots.map(current)}
            slots={slots}
            move={move}
            disabled={(s) => !canChange(s)}
            fit={fit}
            setFit={setFit}
            isolate={(item) => setModal({ kind: "edit", item, isolate: true })}
            scan={() => setModal({ kind: "scan" })}
          />
        ) : (
          <div className={"outfit" + (look.dress ? " onePiece" : "")}>
            {slots.map((s) => (
              <Piece
                key={s}
                row={s}
                item={current(s)}
                disabled={!canChange(s)}
                move={(step) => move(s, step)}
                open={() => {
                  const i = current(s);
                  if (i) details(i);
                  else setModal({ kind: "edit", row: s });
                }}
              />
            ))}
          </div>
        )}
        {accessories.length > 0 && (
          <div className="accessories">
            {accessories.map((i) => (
              <button
                key={i.id}
                aria-label={"Remove " + i.name + " from look"}
                onClick={() => choose(wear(look, i, items))}
              >
                <img alt={i.name} src={i.photo} />
                <X />
              </button>
            ))}
          </div>
        )}
        <div className="boardFoot">
          <button
            className="shuffle"
            disabled={!slots.some(canChange)}
            onClick={randomize}
          >
            <Shuffle /> Shuffle
          </button>
          <button
            className="solid save"
            disabled={!complete(look)}
            aria-pressed={saved}
            onClick={() => toggle(look)}
          >
            <Bookmark fill={saved ? "currentColor" : "none"} />
            {saved ? "Outfit saved" : "Save outfit"}
          </button>
        </div>
        <span className="sr" aria-live="polite">
          {ids(look)
            .map((id) => find(id)?.name)
            .join(", ")}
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
            Endysa
          </button>
          <nav>
            {pages.map((p) => (
              <button
                key={p}
                aria-current={page === p ? "page" : undefined}
                onClick={() => navigate(p)}
              >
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
              <h1>{library ? "Wardrobe" : "My wardrobe"}</h1>
              <span>
                {items.length} {sampleOnly ? "sample" : "item"}
                {items.length === 1 ? "" : "s"}
              </span>
              <button
                className="circle more"
                aria-label="Wardrobe settings"
                onClick={() => setModal({ kind: "options" })}
              >
                <Ellipsis />
              </button>
            </div>
            <div className="row tools">
              <div className="search">
                <Search />
                <input
                  aria-label="Search wardrobe"
                  placeholder="Search by item, color or brand"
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
              {(["all", "top", "bottom", "dress", "extra"] as const)
                .filter(
                  (g) =>
                    (g !== "dress" && g !== "extra") ||
                    items.some((i) => slot(i.category) === g),
                )
                .map((g) => (
                  <button
                    key={g}
                    aria-pressed={g === filter.group}
                    onClick={() => {
                      if (g === "all") reset();
                      search({ ...clear, group: g });
                    }}
                  >
                    {g === "all" ? "All items" : groups[g]}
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
                const selected = studio && ids(look).includes(i.id);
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
                  <h2>{hasFilter ? "No matches" : "Your wardrobe is empty"}</h2>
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
                <Bookmark />
                <h2>No outfits saved yet</h2>
                <button className="solid" onClick={() => navigate(pages[0])}>
                  Try a combination
                </button>
              </div>
            ) : (
              <div className="looks">
                {savedLooks.map((l) => (
                  <div key={ids(l).join("/")}>
                    <button
                      className={"pair" + (l.dress ? " onePiece" : "")}
                      onClick={() => {
                        choose(l);
                        navigate(pages[0]);
                      }}
                    >
                      {(l.dress ? [l.dress] : [l.top, l.bottom]).map((id) => (
                        <img
                          key={id}
                          src={find(id)!.photo}
                          alt={find(id)!.name}
                        />
                      ))}
                      {!!l.extras?.length && (
                        <span className="pairExtras">
                          {l.extras.map((id) => (
                            <img
                              key={id}
                              src={find(id)!.photo}
                              alt={find(id)!.name}
                            />
                          ))}
                        </span>
                      )}
                    </button>
                    <button
                      aria-label="Remove saved outfit"
                      className="circle unsave"
                      onClick={() => setModal({ kind: "unsave", look: l })}
                    >
                      <Bookmark fill="currentColor" />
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
          covered={deleting}
          wide={modal.kind === "expanded"}
          title={
            {
              edit: item ? "Edit item" : "Add item",
              options: "Wardrobe settings",
              filters: "Filter wardrobe",
              expanded: "Outfit preview",
              portrait: "Virtual mirror",
              scan: "Outfit photo",
              detail: "Item details",
              unsave: "Remove saved outfit?",
            }[modal.kind]
          }
          close={close}
        >
          {!deleting && alerts}
          {modal.kind === "expanded" && board(true)}
          {modal.kind === "portrait" && (
            <Portrait
              current={portrait}
              use={showPortrait}
              cancel={close}
              scan={() => setModal({ kind: "scan" })}
            />
          )}
          {modal.kind === "scan" && portrait && (
            <Extraction existing={portrait} back={close} save={savePieces} />
          )}
          {modal.kind === "edit" && (
            <Editor
              isolate={modal.isolate}
              bottom={modal.row === "bottom"}
              outfitFirst={!item && !modal.row}
              item={item}
              save={save}
              savePieces={savePieces}
              remove={() => {
                setFailure("");
                setDeleting(true);
              }}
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
                Your wardrobe is stored in this browser. Clearing site data
                deletes it. Only catalogue reconstruction sends an outfit photo
                to OpenAI, with your permission.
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
                  item.reconstructed ? "AI reconstruction" : "",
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
                  Style this piece
                </button>
              </div>
            </>
          )}
          {modal.kind === "unsave" && (
            <>
              <p>The pieces will stay in your wardrobe.</p>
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
      {deleting && item && (
        <Dialog title="Delete item?" close={() => setDeleting(false)}>
          {alerts}
          <p>This removes {item.name} and any saved outfits containing it.</p>
          <div className="actions">
            <button className="outline" onClick={() => setDeleting(false)}>
              Cancel
            </button>
            <button className="solid" onClick={() => remove(item)}>
              <Trash2 />
              Delete item
            </button>
          </div>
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
        <p>Allow site storage, then reload to open your wardrobe.</p>
      </div>,
    ),
  );
