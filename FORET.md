# How Endysa works

## Product choices

The main cost of a digital closet is entering clothes. Start with a purchase photo, a shop link or an outfit the owner wore.
Users can compare clothes before they enter a size or price. The flat lay works without a personal portrait.

## Code map

- React and TypeScript render the fitting room, closet and saved outfits in src/main.tsx. Vite builds the client.
- src/model.ts defines the categories, searchable fields, sample data and row navigation.
- Each row keeps the filter used to select a garment. Changing the search updates only rows with matches.
- src/editor.tsx opens outfit photos first. Single item and Product link remain available. Adding to an empty row opens the single item form.
- src/crop.tsx handles touch, mouse and keyboard input. src/crop-geometry.ts maps the selection to source pixels.
- src/shop.ts loads two product photos at a time. It skips failed images and exact duplicates while preserving shop order.
- src/photos.ts limits item photos to 1,000 pixels and temporary outfit photos to 1,280 pixels on the long side. It loads the HEIC decoder only when needed.
- src/store.ts writes a single versioned IndexedDB record. A revision check protects against overwriting a newer tab.
- import.mjs reads JSON-LD, Open Graph and product microdata with htmlparser2. It checks addresses with ipaddr.js before each HTTPS request.
- server.mjs serves built files, the import endpoint and optional model files. Vite shares the import and model handlers.

## Outfit photos

Choosing a file starts a scan. When the model detects several faces, the crop tool opens automatically.
Group detection can miss people. Crop photo also works during analysis and review.
Drag an edge or corner to frame the person. The frame expands on release. Pinch to zoom and drag the photo to reposition it.
Applying a crop starts a new scan. The original stays in memory for reframing until the user leaves that photo.
In Review pieces, the name and thumbnail open a larger view. Only the selection controls change which pieces the wardrobe receives.

For uploads, the crop frame maps back to the full file before resizing. This retains detail in group photos.
The browser holds that file only while reviewing the current photo.

### Optional catalogue reconstruction

The private Node server and the protected Vercel production function load the catalogue key. The browser checks availability without sending an image.
After consent, src/vision/catalogue.tsx encodes the current view as a fresh JPEG without the source metadata.
catalogue.mjs asks GPT-5.4 mini to distinguish separates from a one-piece. Ambiguous groups stop before image editing.
GPT-Image-2.5 Sunburst recreates each main garment separately on a transparent background. Hidden fabric is an estimate.
Each server instance accepts one photo at a time and four attempts per ten minutes. This rate limit does not cap costs.
A failure leaves local cutouts available. Switching versions reuses completed images. Each photo needs its own consent.
The brush uses the generated pixels. Their coordinates cannot serve as mirror anchors in the original scene.
Only saved items carry the optional reconstructed flag. Browser tests mock paid results and cannot measure visual fidelity.
The [garment quality checks](docs/solutions/runtime-errors/hidden-garment-details.md) cover obscured fabric and dark colours.

### Local scans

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
The function in api/catalogue.mjs only enables paid edits on endysa.vercel.app in production.
It accepts a JPEG of up to 3 MB. Transparent WebP limits the combined response size for two garments.
Keep the production secret out of preview environments. A domain change also requires updating the catalogue host check.
Vercel builds the GitHub repository on each push to main. The production address hosts the private preview.
Require Vercel Authentication for all deployments. The app has no accounts of its own.

## Editing and recovery

- A new shop link starts a separate purchase. [Import recovery](docs/solutions/runtime-errors/shop-import-replacement.md) covers failed links and direct images.
- Keep the item editor mounted under the delete confirmation. Cancel and Escape return to the draft.
- Keep the original piece and its mask until the user accepts a cutout edit. Cancel restores both.
- When a worn piece changes category, apply the same replacement rule as the fitting room. A look can have only one accessory per category.
- Shuffle needs an alternative in at least one active row. A closet with one possible outfit has none.

## Continuous integration

GitHub runs the Checks job on standard hosted Linux for pull requests to main and pushes to main.
It installs the locked dependencies and runs the unit tests, production build and Chrome touch journeys.
The build verifies the two photo models. The browser suite uses a local catalogue stub with no API key.
The optional mirror renderer still needs its separate test on compatible hardware.
The workflow has read-only repository access. It never publishes a site.
