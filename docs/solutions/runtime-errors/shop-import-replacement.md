# Changing a shop link could mix purchases

## Symptoms

Import a shirt, select a size, then import a different link in the same editor.
A failed request left the shirt available to save. A direct image kept the shirt details.
A second product could inherit the shirt size.

## Cause and fix

The editor cleared the gallery but kept the selected photo and its fields.
It also applied product details before it knew whether any image could load.

The editor now tracks the link that supplied the photo.
Changing that link restores the starting draft and cancels outstanding requests.
A successful product import applies its details with the first usable image.
The editor blocks saving from a pending or failed link. A direct image can require a category.

## Verification

Run `npm run test:browser`. The replacement test uses a simulated store and checks the saved item after a reload.
The gallery test covers a deliberate photo selection and a cutout from the same purchase.
