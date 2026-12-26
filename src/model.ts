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
  ["Puff sleeve blouse", "Blouse", "White", "Sunday Club", "49"],
  ["Tailored vest", "Vest", "Yellow", "Mallow", "59"],
  ["Boat neck tank", "Tank", "Black", "Linea", "29"],
  ["Striped tee", "T-shirt", "Red & white", "Studio Rue", "32"],
  ["Cropped shirt", "Shirt", "Blue", "Sunday Club", "54"],
  ["Ribbed tank", "Tank", "White", "Linea", "25"],
  ["Knit cardigan", "Knit", "Pink", "Mallow", "65"],
  ["Square neck cami", "Tank", "Red", "Studio Rue", "35"],
  ["Denim mini skirt", "Skirt", "Blue", "Studio Rue", "55"],
  ["Tiered maxi skirt", "Skirt", "Ivory", "Sunday Club", "72"],
  ["Pleated mini skirt", "Skirt", "Black", "Linea", "49"],
  ["Tailored shorts", "Shorts", "Beige", "Mallow", "45"],
  ["Wide leg jeans", "Jeans", "Blue", "Studio Rue", "85"],
  ["Satin midi skirt", "Skirt", "Red", "Mallow", "62"],
  ["Wide leg pants", "Pants", "Grey", "Linea", "79"],
  ["Gingham skirt", "Skirt", "Blue & white", "Sunday Club", "49"],
];
export const initial: Closet = {
  items: [0, 4, 2, 8, 9, 11, 6, 3, 1, 12, 10, 13, 5, 7, 14, 15].map((i) => {
    const [name, category, color, brand, price] = catalog[i];
    return {
      id: "sample-" + i,
      name,
      category,
      color,
      brand,
      price,
      currency: "SGD",
      photo: "/pieces/" + i + ".webp",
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
    (/trouser/.test(lower)
      ? "Pants"
      : /cami/.test(lower)
        ? "Tank"
        : "Other top")
  );
}
