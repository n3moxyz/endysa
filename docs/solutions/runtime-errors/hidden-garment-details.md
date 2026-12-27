# A bag left a hole in the skirt

## Symptoms

A handbag hid part of a pleated skirt. The local cutout had a square gap.
On a group photo, the local scanner also labelled a dark teal dress black.

## Causes

Segmentation identifies visible fabric. Even an accurate mask cannot show fabric behind a bag.
Resizing a group photo before cropping also discards detail.
An absolute threshold for dark colours treated saturated fabric in shade as neutral black.

## Changes

Crop the original file before resizing. Check relative saturation before assigning black.
Keep the local cutouts available throughout review. Reconstruct each main garment separately only after the user confirms the current photo.
Mark these images as estimates. A reconstructed hem, fabric pattern or fastening may differ from the original.

## Verification

Use fictional photos through the file input. Compare the source, local cutout and reconstructed piece side by side.
Check the neckline, sleeve length, fabric colour, pattern, hem and areas obscured by hands or bags.
Check same-colour separates and a single dress. Reject images containing a person, other garments or a solid background.
Verify each selected piece after reloading. Mocked browser tests cover consent and saving. They cannot verify image quality.
