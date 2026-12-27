export const categories = [
  "Blouse",
  "T-shirt",
  "Tank",
  "Shirt",
  "Knit",
  "Vest",
  "Other top",
  "Skirt",
  "Shorts",
  "Jeans",
  "Pants",
  "Other bottom",
  "Dress",
  "Jumpsuit",
  "Bag",
  "Shoes",
  "Belt",
  "Scarf",
  "Hat",
] as const;
export type Category = (typeof categories)[number];
export type Slot = "top" | "bottom" | "dress";
export type Group = Slot | "extra";
export const groups = {
  top: "Tops",
  bottom: "Bottoms",
  dress: "One-pieces",
  extra: "Accessories",
} as const;
export type Item = {
  id: string;
  name: string;
  category: Category;
  color: string;
  brand: string;
  size: string;
  price: string;
  currency: string;
  photo: string;
  sample?: boolean;
  cutout?: boolean;
  reconstructed?: boolean;
};
export type Look = {
  top: string;
  bottom: string;
  dress?: string;
  extras?: string[];
};
export type Closet = {
  items: Item[];
  looks: Look[];
  hideSamples: boolean;
  revision: number;
};
export function slot(category: Category): Group {
  switch (category) {
    case "Skirt":
    case "Shorts":
    case "Jeans":
    case "Pants":
    case "Other bottom":
      return "bottom";
    case "Dress":
    case "Jumpsuit":
      return "dress";
    case "Bag":
    case "Shoes":
    case "Belt":
    case "Scarf":
    case "Hat":
      return "extra";
    default:
      return "top";
  }
}
export const blank: Look = { top: "", bottom: "" };
export const complete = (l: Look) => Boolean(l.dress || (l.top && l.bottom));
export const ids = (l: Look) => [
  ...(l.dress ? [l.dress] : [l.top, l.bottom].filter(Boolean)),
  ...(l.extras ?? []),
];
export function same(a: Look, b: Look) {
  return (
    a.top === b.top &&
    a.bottom === b.bottom &&
    (a.dress || "") === (b.dress || "") &&
    (a.extras?.length ?? 0) === (b.extras?.length ?? 0) &&
    (a.extras ?? []).every((id) => b.extras?.includes(id))
  );
}
export function wear(look: Look, item: Item, items: Item[]): Look {
  const group = slot(item.category);
  if (group === "dress")
    return { ...blank, dress: item.id, extras: look.extras };
  if (group !== "extra") return { ...look, dress: undefined, [group]: item.id };
  const extras = (look.extras ?? []).filter((id) =>
    items.some((i) => i.id === id && i.category !== item.category),
  );
  if (!look.extras?.includes(item.id)) extras.push(item.id);
  return { ...look, extras };
}
export function assemble(items: Item[], base = blank, wardrobe = items) {
  return items.reduce((l, i) => wear(l, i, wardrobe), base);
}
export function visibleLook(look: Look, items: Item[]): Look {
  const available = (s: Slot) =>
    items.find((i) => slot(i.category) === s && i.id === look[s]);
  const first = (s: Slot) =>
    items.find((i) => slot(i.category) === s)?.id ?? "";
  const top = available("top")?.id || first("top");
  const bottom = available("bottom")?.id || first("bottom");
  const dress =
    available("dress")?.id || (!top && !bottom ? first("dress") : "");
  const extras = look.extras?.filter((id) =>
    items.some((i) => i.id === id && slot(i.category) === "extra"),
  );
  return dress ? { ...blank, dress, extras } : { top, bottom, extras };
}
const catalog: [string, Category, string, string, string][] = [
  ["Linen waistcoat", "Vest", "Ivory", "Atelier Noa", "215"],
  ["Ribbed knit top", "Knit", "Brown", "Forma", "135"],
  ["Cotton poplin shirt", "Shirt", "Blue", "Maison Lune", "195"],
  ["Draped silk blouse", "Blouse", "White", "Vela", "260"],
  ["Bias-cut silk skirt", "Skirt", "Brown", "Vela", "320"],
  ["Pleated trousers", "Pants", "Sand", "Atelier Noa", "250"],
  ["Straight-leg jeans", "Jeans", "Indigo", "Studio Rue", "195"],
  ["Column skirt", "Skirt", "Black", "Forma", "225"],
  ["Cowl neck blouse", "Blouse", "Burgundy", "Maison Lune", "175"],
  ["Cashmere cardigan", "Knit", "Camel", "Studio Rue", "350"],
  ["Cotton shirt", "Shirt", "White", "Forma", "140"],
  ["Square neck tank", "Tank", "Black", "Atelier Noa", "110"],
  ["Wool trousers", "Pants", "Charcoal", "Forma", "270"],
  ["Linen midi skirt", "Skirt", "White", "Vela", "190"],
  ["Pencil skirt", "Skirt", "Taupe", "Maison Lune", "240"],
  ["Silk wrap skirt", "Skirt", "Olive", "Studio Rue", "285"],
];
export const initial: Closet = {
  items: [0, 2, 11, 5, 4, 6, 8, 9, 3, 7, 13, 12, 1, 10, 14, 15].map((i) => {
    const [name, category, color, brand, price] = catalog[i];
    return {
      id: "studio-" + i,
      name,
      category,
      color,
      brand,
      price,
      currency: "SGD",
      photo: "/pieces/studio-" + i + ".webp",
      size: category === "Jeans" ? "27" : "S",
      sample: true,
    };
  }),
  looks: [],
  hideSamples: false,
  revision: 0,
};
export type Filter = {
  q: string;
  group: "all" | Group;
  category: string;
  color: string;
};
export const clear: Filter = { q: "", group: "all", category: "", color: "" };
export function matches(item: Item, f: Filter) {
  const group = slot(item.category);
  if (
    (f.group !== "all" && f.group !== group) ||
    (f.category && f.category !== item.category) ||
    (f.color && f.color !== item.color)
  )
    return false;
  const terms = [
    item.name,
    item.category,
    item.category + "s",
    item.brand,
    item.color,
    item.size,
    group,
    group + "s",
    groups[group],
    item.category === "Dress" ? "dresses" : "",
    item.category === "Jeans" ? "denim pants" : "",
    item.category === "Tank" ? "cami" : "",
  ]
    .join(" ")
    .toLowerCase();
  return f.q
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => terms.includes(word));
}
export function nextId(pool: Item[], id: string, step: number) {
  if (!pool.length) return id;
  const index = pool.findIndex((i) => i.id === id);
  return pool[
    index < 0
      ? step > 0
        ? 0
        : pool.length - 1
      : (index + step + pool.length) % pool.length
  ].id;
}
export function removeItem(data: Closet, id: string): Closet {
  return {
    ...data,
    items: data.items.filter((i) => i.id !== id),
    looks: data.looks.filter((l) => !ids(l).includes(id)),
  };
}
export function guessCategory(name: string): Category {
  const lower = name.toLowerCase();
  if (/\bdress(es)?\b|sundress|gown/.test(lower)) return "Dress";
  if (
    /\b(heels?|loafers?|shoes?|sandals?|sneakers?|boots?|flats?)\b/.test(lower)
  )
    return "Shoes";
  if (/\b(tote|clutch|handbag|bag)\b/.test(lower)) return "Bag";
  return (
    categories.find((c) =>
      new RegExp("\\b" + c.toLowerCase() + "s?\\b").test(lower),
    ) ??
    (/waistcoat/.test(lower)
      ? "Vest"
      : /trouser/.test(lower)
        ? "Pants"
        : /cami/.test(lower)
          ? "Tank"
          : "Other top")
  );
}
