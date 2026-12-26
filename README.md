# Pairly

Pairly helps you answer “Which skirt goes with this top?” using clothes you already own.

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
Only the name, photo and category are essential. The starting currency is SGD.

## Privacy and limits

This preview stores the closet and saved outfits in this browser's IndexedDB for this exact web address.
Other browsers and devices have separate closets. Clearing site data or leaving private browsing can erase your work.
Use sample items for testing. This version has no backup or account sync.

Camera and uploaded photos stay in the browser. Only product-link imports contact the preview server for shop data.
The server fetches the page and up to ten gallery photos without shop cookies. Only the chosen photo enters the wardrobe. Use public product pages. Avoid private or signed links.
Some stores block requests or only show models. Cropping cannot reconstruct hidden fabric.
The fitting room compares flat lays. It cannot predict fit, scale, or drape on a person.

## Run

Use Node 22.13 or newer. Run `npm ci`, then `npm run dev` for development.
Run `npm test` and `npm run build` to verify. Use `npm start` to serve the build on loopback port 5299.
Keep the preview private. It has no application login.
