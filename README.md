# Endysa

Endysa helps you answer “Which skirt goes with this top?” using clothes you already own.

## Try the fitting room

1. Search for **white tops** and tap one to try it.
2. Replace the search with **skirts** and tap a skirt.
3. Swipe either piece or use its arrows. Each row remembers its selection of clothes.
4. Tap **Save outfit**. Reopen it from **Saved outfits**.
5. Tap **All items** to reset both rows.

A new wardrobe starts with 16 sample garments. Open the three dots beside **My wardrobe** to hide them.
Tap a garment in the fitting room to see its details or edit it.

## Add clothes

Choose **Add item**. Use **Photo** for clothes you have with you. On a phone, take a photo or choose one from your library.
For online purchases, choose **Product link**. Paste the public HTTPS link to load the gallery. If you type the link, select **Import**.
Choose a photo and check the price, currency, size and color. A shop may omit details or show a different variant.
Drag to crop the photo. Use the white background option for plain catalog shots. Turn it off if it cuts into the fabric.
For a single piece on a colored background, choose **Remove background**. Review the edges before you tap **Use cutout**.
The first background removal downloads about 19 MB, or about 5 MB if the clothing scanner has already loaded.
Only the name, photo and category are essential. The starting currency is SGD.

## Use photos of outfits you wore

1. Choose **Add item → Outfit photo**. Take a photo or select one or more existing photos.
2. Use a photo of one person. Crop group shots around yourself.
3. Check the suggested pieces and colors. Deselect anything you do not own.
4. Tap the pencil to add details or refine a cutout. Use the brush to erase or restore visible fabric.
5. Save the pieces together. For a complete look, leave **Also save this outfit** checked.

The first personal scan downloads about 84 MB of software and model data. Use Wi-Fi for the first scan.
If the scan misses a piece, choose **Cut out another piece**. You can also cut out a piece by hand if the scan fails.
When a shop photo shows someone wearing your purchase, use **Find pieces** and pick the garment.
Endysa keeps the shop details when you apply the cutout.

### Recreate hidden fabric

On a configured private preview, tap **Create catalogue pieces with AI** after the local scan.
Check the photo first. Crop out other people before you tap **Send crop** or **Send photo**.
OpenAI receives the image you see, including visible faces. Each photo requires a separate decision. API charges apply.
Choose **Keep local** to continue without sending anything.

Compare the catalogue pieces with the local cutouts. Check the shape, colour and details before saving.
OpenAI estimates hidden fabric and may change visible details. Accessories still use local cutouts.
You can switch between versions without paying again during review. Saved reconstructions carry an AI label.

## Try the virtual mirror

1. Choose **Virtual mirror**. Select a full-length photo facing the camera, with your arms slightly apart.
2. Wear fitted clothes in your base photo. The quick preview layers the selected garments over them.
3. Swipe each piece or use the arrows. Use **Adjust** to change its position and proportions.
4. Choose **Compare** to see the original. The download button saves the displayed look as a PNG.
5. Use **Mirror photo** to change or remove the photo, or find clothes in it.

The example portrait includes two pre-rendered outfits. Try the linen waistcoat with pleated trousers, or the blue poplin shirt with the silk skirt.
The label **Rendered example** only appears for those combinations on that portrait.
If a hand or bag hides one edge of a skirt, the mirror may estimate that edge from the other side.
It can also fill a small gap where a belt hid a dress.
The wardrobe keeps your original cutout.

On a compatible computer, choose **Render** to preview how the fabric might drape.
The first detailed render downloads a 1.94 GB model after confirmation. Allow several minutes and keep the tab open.
Changing the garment or portrait cancels the render. Sliders adjust the quick preview only.
The detailed render uses your cutouts and can use the automatic placement to estimate the hem.
It can change details such as buttons, colors or sleeve length. The mirror shows accessories separately.
Neither preview predicts size or fit.

## Privacy and limits

This preview stores the closet and saved outfits in this browser's IndexedDB for this exact web address.
Other browsers and devices have separate closets. Clearing site data or leaving private browsing can erase your work.
Use sample items for testing. This version has no backup or account sync.

Local scans and mirror previews run in this browser. Endysa keeps a mirror photo in this tab until you remove it or reload.
Only catalogue reconstruction sends a photo through the private server to OpenAI. The server keeps no copy on disk.
Saving an outfit saves the item choices. It does not save a mirror portrait or a rendered photo.
The outfit scanner saves only selected cutouts. Check their edges before saving.
The regular **Photo** editor saves the image you approve, including its background unless you remove it.

Product-link imports send the public URL to the preview server.
The server fetches the page and up to ten gallery photos without shop cookies. Only the chosen photo enters the wardrobe. Use public product pages. Avoid private or signed links.
Some stores block requests or only show models. Cropping cannot reconstruct hidden fabric.

## Run

Use Node 22.13 or newer. Run `npm ci`, then `npm run dev` for development.
Development and production builds check two pinned models, about 74 MB total. They fetch missing or corrupt files.
To enable detailed renders, run `npm run model:mirror` once. Allow about 4 GB of disk space for the checkpoint and converted files.
The browser needs WebGPU with shader-f16 support and enough free graphics memory. Chrome on an Apple silicon Mac is the tested setup.
Phones support the quick mirror and the two rendered examples.

Run `npm test`, `npm run build` and `npm run test:browser` to verify. The browser tests use installed Chrome.
After preparing the detailed model, use `npm run test:mirror` on a compatible computer for a full GPU test with fictional photos.
Use `npm start` to serve the build on loopback port 5299.
Keep the preview private. It has no application login.
For optional catalogue reconstruction, configure `OPENAI_API_KEY` in the ignored `.env.local` and restart `npm start`.
Vite and branch previews use local scanning only.
See [third-party notices](THIRD_PARTY.md) for the model sources and licenses.

## Hosted preview

Open [Endysa](https://endysa.vercel.app) with your authorized Vercel account.
Vercel deploys updates from the main branch. Keep Vercel Authentication on for every deployment, including the production address.
Store `OPENAI_API_KEY` as a Vercel production secret. The catalogue function accepts requests only on `endysa.vercel.app`.
Local scans and wardrobe storage stay in the browser. Only confirmed catalogue requests send the displayed image through Vercel to OpenAI.
Use the same preview URL each time. A new hostname has a separate wardrobe, even on the same device.

## License

Copyright 2026 n3moxyz. Licensed under the [Apache License 2.0](LICENSE).
Third-party code and models keep their own terms. See [the notices](THIRD_PARTY.md).
