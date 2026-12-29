# Item 33: cropping an uploaded signature

Second feedback round, item 33 (the owner's ask of 2026-12-28, agreed the same day). Web only: no API, data or dependency change.

## What was built
- **Better automatic crop** (`web/src/features/autograph/find-ink.ts`). The lightness of the paper is measured block by block, so a
  shadow is taken for paper. Dark points that touch form a part; the heaviest part is the signature, and separate letters, an
  underline and dots beside it come along. Left out: specks, the table or a dark corner along the picture's edge, soft shadow edges,
  printed words further away.
- **Crop by hand** (`CropFrame.tsx`, `crop.ts`). A frame is set around the signature. Its sides and corners are dragged by mouse, pen
  or finger; each side is also a slider for the arrow keys. Reset brings the automatic crop back. A frame with no ink in it is not
  saved, and says so. It is the same on My security and when approving.
- The part of the photo around the frame is shown, and more of it when the frame reaches the edge, so a signature that is small in a
  large photo can still be framed on a phone.
- Photos are read at up to 2,400 points instead of 1,600, so a close crop stays sharp.

## Unchanged
Drawn signatures. The photo never leaves the device: only the ink inside the frame is sent, so changing the crop of a saved signature
means choosing the picture again.

## Limits
Ruled lines as dark as the ink, or print touching the signature, still widen the automatic crop; the frame is for those.

## Tests
`ink.test.ts` (each thing left out, what is kept, dust alone), `crop.test.ts` (sides, limits, the view), `crop-signature.spec.ts`
(mouse, keyboard, touch, Reset, an empty frame, accessibility), `saved-signature.spec.ts` (the saved picture is close to the ink with a
table corner and dust in the photo).
