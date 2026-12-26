# How Endysa works

## Product choices

The main cost of a digital closet is entering clothes. Start with a purchase photo, a shop link or an outfit the owner wore.
Users can compare clothes before they enter a size or price. The flat lay works without a personal portrait.

## Code map

- React and TypeScript render the fitting room, closet and saved outfits in src/main.tsx. Vite builds the client.
- src/model.ts defines the categories, searchable fields, sample data and row navigation.
- Each row keeps the filter used to select a garment. Changing the search updates only rows with matches.
- src/editor.tsx coordinates photo and product input. src/crop.tsx sets the crop rectangle.
- src/shop.ts loads two product photos at a time. It skips failed images and exact duplicates while preserving shop order.
- src/photos.ts limits item photos to 1,000 pixels and temporary outfit photos to 1,280 pixels on the long side. It loads the HEIC decoder only when needed.
- src/store.ts writes a single versioned IndexedDB record. A revision check protects against overwriting a newer tab.
- import.mjs reads JSON-LD, Open Graph and product microdata with htmlparser2. It checks addresses with ipaddr.js before each HTTPS request.
- server.mjs serves built files, the import endpoint and optional model files. Vite shares the import and model handlers.

## Outfit photos

The scanner in `src/vision` reads one photo at a time. A worker runs SCHP with ONNX Runtime WebAssembly.
For single garments, the same worker runs the smaller U²-Net model to separate the item from its background.
The item editor also tries this model when the clothing scanner finds no pieces.
The worker releases both models after 45 idle seconds. Canceling terminates the worker.
The two bundled example paths use run-length encoded predictions. User files always go through the model.

The scanner projects the predicted regions back onto the source photo and refines the edges by color.
The editor suggests a category and a median color. The owner checks the cutouts, corrects details or uses a brush to fix a mask.
When a shop already identifies a skirt, the extractor uses that category to help distinguish the front slit from trouser legs.
The editor removes hidden pixel data before it saves cutouts. It commits selected pieces and the optional outfit in one revision.

The optional `dress` field takes the place of both rows. The optional `extras` list holds one accessory per category.
Existing top and bottom records remain readable. No new database or version upgrade is needed.

## Mirror

The mirror uses the same masks to estimate shoulders, waist and ankles. The quick preview aligns pieces with these points on a canvas.
Sliders adjust each piece. A photo used for both extraction and the mirror can reuse each cutout's source position.
For short gaps along a skirt edge, `silhouette.ts` can borrow fabric from the opposite side for the mirror only.
For dresses, it can bridge a narrow gap where a belt interrupts similar fabric. Item names such as “midi dress” guide hem placement.
The saved cutout and original photo retain the visible outline.
The portrait and positions live in React state. A reload removes them. Saving an outfit records item IDs only.
The two labeled, pre-rendered examples require the original demo portrait and the exact sample garments.

The optional renderer in `src/render` runs FASHN VTON in a dedicated browser worker.
It packs the photo, estimated pose and garment cutouts into tiles. It uses a 480 by 720 frame and 14 sampling steps.
For skirts and dresses, the fitted outline helps the renderer follow the hem. It still uses the original pose.
The renderer aligns the center of a blouse with the waistband. Longer sleeves can otherwise leave a white gap between two cutouts.
The renderer limits the aspect ratio of wide flat lays when a name specifies the length.
The browser checks each weight file before sending it to WebGPU. Terminating the worker cancels the operation.
The compositor restores the original head and blends the garment area at the resolution of the prepared photo.
This cannot guarantee garment details or predict fit. Phone users can adjust the quick preview without the large model.

The model scripts download pinned versions and verify SHA-256 checksums. `npm run model:mirror` converts BF16 tensors to FP16 and transposes selected matrices.
The production and development servers stream only the index and numbered shards. Neither accepts a portrait for processing.

## Constraints

A large closet makes each write more expensive because photos share the record. Process photos in sequence and watch browser storage limits.
The closet has no cloud sync or recovery. Do not clear site data or change the private preview origin during upgrades.
Sample visibility affects saved pairs too. Deleting a piece removes its pairs after confirmation.
The white background tool can remove white fabric. Check the preview before saving.
A hand, bag or second layer can hide part of a garment. Use a different angle to recover the missing fabric.
Do not estimate proportions from a cropped waist-down shop photo. See [the cutout regression](docs/solutions/runtime-errors/waist-down-catalog-crops.md).
Use a fresh browser profile for testing so the owner's wardrobe stays intact.

## Sample collections

Only new wardrobes start with the tailored collection. The original image paths remain available because stored items and outfits reference them.

## Endysa previews

Keep the original IndexedDB name on the private preview. Browser storage belongs to each origin.
The Vercel build prepares the scanner and mirror from pinned sources. Only converted mirror shards and the index enter dist.
The Vercel function in api/import.mjs shares the local URL checks. Its request body can arrive as parsed JSON.
Vercel builds the private GitHub repository on each push to main. The production address hosts the private preview.
Require Vercel Authentication for all deployments. The app has no accounts of its own.
