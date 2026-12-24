# Feature updates, Signatures group: plan

Items 11 (first part: signatures in the app) and 12 of the owner's list. Branch `updates/step-3-signatures`, from
`updates/step-2-memos`. The pen, print and scan part of item 11 and the signed attendance sheet are not in it. The decision
is in ADR-0084, the boards in `docs/design/web-ui/feature-updates/`, the threats in `threat-model.md`. No new dependency.

## Design

| Part | API | Rules |
|---|---|---|
| Saved signature (`autograph`) | Upload with purpose `autograph.picture` for oneself; `GET`/`DELETE /me/signature`, `GET /me/signature/picture` | One current per person. Changing retires the old one. The browser lifts the ink from a photo and sends only that; the photo never leaves the device. |
| Places | `GET /memos/{id}/signatures`, `PUT /memos/{id}/signature-places` | Initiator only, while the memo is a draft or returned. Replaces all places. Refused when the document changed (409 `DOCUMENT_CHANGED`) or its pages aren't made (409 `NO_PDF`). |
| Approving | `GET /memos/{id}/signing-preview`; `signatureId` on approve | What is shown is what is placed: 409 `SIGNATURE_CHANGED`. Type needs one and none saved: 409 `SIGNATURE_REQUIRED`. |
| The memo as it stands | `GET /memos/{id}/signatures/{approvalId}/picture`; the document page in view mode | Readers of the memo. States: planned, waiting, signed, earlier version. |
| Final record | builder draws on the converted pages, plus the part `SIGNATURES` | PDF/A-2b kept. The document part's source hash is unchanged. |
| Memo type | `signatureRequired` on the version | Off by default, reviewed and published like every other setting. |
| Minutes | `signatureId` on confirm; `confirmerRole` on the minutes | The chair, or the vice-chair when the chair declared an interest. Corrections are not signed again. |
| Extracts | `signatureId` on issue | The issuer's, with the certification. |
| Written decisions | `GET /votes/{id}/written-decision` | Closed circular resolutions and written consents, not secret. Made on demand, audited, not stored. A ballot recorded for someone prints "By phone, recorded by …". |

**Slots.** `route:<n>` for an entry of the initiator's route, `step:<node>[:<doa group>]` for a step the workflow names, with
`#<seat>` when several must approve. When the route changes, places move with their entry (`SigningSlots.moved`).

**The block** is 170 × 80 points: picture or name in italics on the line, name, position (or "Acting for …" instead of it),
time. Times in PDFs are UTC and say so; on screen they are the reader's.

## Data
- `autograph/V1__autographs.sql`: `autograph`, row-level security, one current per person; the app role may insert and retire,
  not delete or change.
- `memo/V27__signature_places.sql`: `memo_signature_place`; `memo_type_version.signature_required`. V28 is the viewer group's.
- `minutes/V10__signed_confirmation.sql`, `voting/V2__signed_ballots.sql`: what a confirmation and a ballot printed.
Expand only.

## Where it differs from the boards
- The warning about a missing place is also in the Submit dialog.
- Reading a memo that has signatures shows its PDF pages, not the editor's reading mode.
- The ballot dialog doesn't name the voter's seat.

## Tests
Server: `AutographIT`, `MemoSignaturesIT`, `MinutesSignatureIT`, additions to `CircularVotesIT`, `FinalRenditionIT` and the
template tests; units for slots, drawing and anchors; `u-signatures.yaml` in the authorization matrix. Web: `ink`, `places`,
`SignatureSection`, the approve dialogs, the places page, the memo's signatures. Browser: `e2e/smoke/signatures/`
(`saved-signature`, `memo-signatures`), `minutes-approval`, and `board-cycle` for the extract, with the accessibility checks.
