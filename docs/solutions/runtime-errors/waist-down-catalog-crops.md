# Missing waistband in a shop cutout

Endysa · 2026-12-26 · Runtime error

## Symptoms

A denim skirt with a front slit appeared as trousers. A band through the pockets disappeared from the cutout.

## Root cause

The clothing model labeled the cropped shirt above the waistband as a face.
The mirror estimated a full body from those labels. It tried to correct a seam that was already in the right place.
The slit also divided the lower garment into two parts.

## Solution

Reject incomplete head geometry in `src/vision/fit.ts` before estimating body proportions.
Keep extraction available on those photos. When an item has a known category, use it to resolve ambiguous bottom labels.
Only join a strip of similar fabric between matching garment pixels. Leave the hands and background out.

## Prevention

Run `npm test`. The synthetic shop crop checks the waistband, a hand, the slit, the color and the original labels.
For a manual check, choose a waist-down product photo. Confirm that the selected cutout retains the original shop details.
