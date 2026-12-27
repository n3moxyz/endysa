# Endysa

## First Run

1. Use Node 22.13 or later.
2. Run `npm ci`.
3. To enable detailed renders, run `npm run model:mirror` once. Allow 4 GB of free disk space.
4. Run `npm run dev` on port 5298. The first run downloads both photo models.

Run `npm test`, `npm run build` and `npm run test:browser` before handoff. The browser tests use Chrome on port 5398.
Serve the built preview with `npm start` on loopback port 5299.
Use Tailscale Serve for private previews. Preserve the existing address so browser storage stays available.

## Guardrails

- Read DESIGN.md and FORET.md before UI work.
- Keep each row independent. Verify white tops with skirts on desktop and touch.
- Keep scans local by default. Only send the displayed photo or crop to OpenAI after consent for that photo.
- Use fictional samples for paid tests. Keep local credentials in the ignored .env.local file.
- On Vercel, keep OPENAI_API_KEY a production-only secret. Require Vercel Authentication on all deployments.
- Use only fictional sample data in git.
- Leave all model weights out of git. Pin each download and verify its checksum.
- Test actual file inputs. The two example buttons use stored predictions.
- Run `npm run test:mirror` on a compatible computer after renderer changes. Check the face and cancellation.
- Keep the URL checks for every redirect. Never add shop credentials.
- Check add, edit, deletion, sample visibility and saved outfits after reloading.
