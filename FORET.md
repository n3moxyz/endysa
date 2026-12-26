# How Pairly works

## Product choices

The main cost of a digital closet is entering clothes. The editor starts from a photo or shop link.
Users can compare clothes before they enter a size or price. Flat lays avoid requiring a portrait.

## Code map

- React and TypeScript render the fitting room, closet and saved outfits in src/main.tsx. Vite builds the client.
- src/model.ts defines the categories, searchable fields, sample data and row navigation.
- Each row keeps the filter used to select a garment. Changing the search updates only rows with matches.
- src/editor.tsx coordinates photo and product input. src/crop.tsx sets the crop rectangle.
- src/shop.ts loads two product photos at a time. It skips failed images and exact duplicates while preserving shop order.
- src/photos.ts scales the image to 1,000 pixels on its long side. It can erase light areas connected to the edges.
- src/store.ts writes a single versioned IndexedDB record. A revision check protects against overwriting a newer tab.
- import.mjs reads public product metadata with htmlparser2. It checks addresses with ipaddr.js before each HTTPS request.
- server.mjs serves only built files and the import endpoint. The Vite development server reuses the same import code.

## Constraints

A large closet makes each write more expensive because photos share the record. Split them out before adding bulk import.
Sample visibility affects saved pairs too. Deleting a piece removes its pairs after confirmation.
The white background tool can remove white fabric. Check the preview before saving.
A photo of someone wearing a garment can include hands and other clothes even after a crop.

## Sample collections

Only new wardrobes start with the tailored collection. The original image paths remain available because stored items and outfits reference them.
