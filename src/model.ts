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
] as const;
export type Category = (typeof categories)[number];
export type Slot = "top" | "bottom";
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
};
export type Look = { top: string; bottom: string };
export type Closet = {
  items: Item[];
  looks: Look[];
  hideSamples: boolean;
  revision: number;
};
export const slot = (category: Category): Slot =>
  categories.indexOf(category) < 7 ? "top" : "bottom";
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
  group: "all" | Slot;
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
    looks: data.looks.filter((l) => l.top !== id && l.bottom !== id),
  };
}
export function guessCategory(name: string): Category {
  const lower = name.toLowerCase();
  return (
    categories.find((c) => lower.includes(c.toLowerCase())) ??
    (/waistcoat/.test(lower)
      ? "Vest"
      : /trouser/.test(lower)
        ? "Pants"
        : /cami/.test(lower)
          ? "Tank"
          : "Other top")
  );
}
