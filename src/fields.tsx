import { categories, type Category, type Item } from "./model";
export function ItemFields({
  entry,
  setEntry,
  onCategoryChosen,
}: {
  entry: Item;
  setEntry: (i: Item) => void;
  onCategoryChosen?: () => void;
}) {
  return (
    <div className="fields">
      <label className="full">
        Item name
        <input
          maxLength={100}
          placeholder="Name this piece"
          value={entry.name}
          onChange={(e) => setEntry({ ...entry, name: e.target.value })}
        />
      </label>
      <label>
        Category
        <select
          required
          value={onCategoryChosen ? "" : entry.category}
          onChange={(e) => {
            onCategoryChosen?.();
            setEntry({ ...entry, category: e.target.value as Category });
          }}
        >
          {onCategoryChosen && (
            <option value="" disabled>
              Choose…
            </option>
          )}
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label>
        Color
        <input
          maxLength={40}
          placeholder="Optional"
          value={entry.color}
          onChange={(e) => setEntry({ ...entry, color: e.target.value })}
        />
      </label>
      <label>
        Brand
        <input
          maxLength={50}
          placeholder="Brand name"
          value={entry.brand}
          onChange={(e) => setEntry({ ...entry, brand: e.target.value })}
        />
      </label>
      <label>
        Size
        <input
          maxLength={20}
          placeholder="S, 28, UK 8…"
          value={entry.size}
          onChange={(e) => setEntry({ ...entry, size: e.target.value })}
        />
      </label>
      <label>
        Price paid
        <input
          type="number"
          step="0.01"
          min="0"
          max="99999999"
          inputMode="decimal"
          placeholder="0.00"
          value={entry.price}
          onChange={(e) => setEntry({ ...entry, price: e.target.value })}
        />
      </label>
      <label>
        Currency
        <input
          required
          maxLength={3}
          pattern="[A-Z]{3}"
          title="Three-letter currency code"
          value={entry.currency}
          onChange={(e) =>
            setEntry({
              ...entry,
              currency: e.target.value.toUpperCase(),
            })
          }
        />
      </label>
    </div>
  );
}
