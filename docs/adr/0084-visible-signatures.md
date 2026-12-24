---
status: accepted
date: 2026-12-24
deciders: Claude (agent); the owner agreed what it does (feature updates 11 and 12, 2026-12-23) and approved the boards as drawn (2026-12-24)
---

# 0084 — Visible signatures: a picture beside the recorded approval, never the proof

## Context and problem statement
People expect to see signatures on an approved memo, on the minutes, on a certified extract and on a written decision. Until now only the approval pages at the end of the record named who approved. The proof is the recorded approval: append-only, hash-chained, confirmed with a step-up where the type asks (ADR-0051). A digital signature on the PDF exists separately (ADR-0077). A visible signature must add to neither and weaken neither.

## Decision drivers
- Only the owner of a signature can add or use it; an administrator cannot.
- The approved document stays byte for byte what was approved.
- One source of truth: a signature can never say something the recorded approvals don't.
- A handwritten signature is personal data: least exposure.

## Considered options
1. **Draw the signature on what is shown and on the final PDF**, read from the recorded approvals each time.
2. **Write the signature into the Word document** when each approver approves.
3. **Store placed signatures as rows of their own**, drawn from there.

## Decision outcome
Chosen option 1.

- **A saved signature** belongs to a person (new module `autograph`): one current picture; changing or removing it retires the old row, never deletes it, so documents already signed keep theirs. It is added only by uploading it for oneself while signed in (file purpose `autograph.picture`: a scanned, encrypted PNG of at most 512 KB and 1,600 × 800, holding picture chunks only). No endpoint takes a person, and the files endpoints never serve one.
- **Signing** happens inside an approval the person gives while signed in. What is printed (signature id, hash of its picture, name, position, whom they acted for) is recorded **in the approval's own content**, so it is under the approval's hash. The client sends the id of the signature the person was shown; another one saved since, or one where they were shown none, is refused (409 `SIGNATURE_CHANGED`). The step-up is unchanged, and comes after.
- **Places** belong to a slot of the route (`route:1`, `step:credit-desk#0`), never to a person. A template marks them with `{{signature.approver1}}` to `{{signature.approver12}}`; the initiator can put them on the pages of the document while they hold the memo. A chosen place is stored with the line of text beside it, so it follows the text until the memo is submitted. After that nothing can move it. The approval keeps the place too (`place`, beside `signed`), so when a returned memo goes round again and an approval is carried over, its signature stays where its owner saw it. A signature without a place goes on a page added after the document.
- **Showing it:** the view draws over the pages, and the final record's builder draws on the PDF pages it makes. The document's file, its versions and its hash are never touched. An approval of an earlier version of the document shows the name, the date and "Approved an earlier version", with no picture.
- **The picture's hash is checked every time it is drawn.** If the picture is gone or differs, the name is printed.
- **The memo type decides** whether a saved signature is needed to approve (`signature_required`, off by default). When it isn't, the printed name stands in.
- **Minutes:** the chair's signature goes on the signing line of the built-in template, or on the tag `{{signature.chair}}` of an uploaded one, else on an added page. **Certified extracts:** the issuer's, in the certification. **Circular resolutions and written consents:** a page "Answers to …" made on demand from the ballots; a secret ballot has none and records no signature.
- **Never signed:** board books, committee papers, declarations and secret ballots.

### Consequences
- Good: a signature can't be forged, moved or kept on a changed document, because nothing but the approval and the place is stored.
- Good: the pen part (print, sign, scan) can be added later as another way to fill a slot.
- Bad: a place can be chosen only once the document's PDF is made, which needs the document server.
- Bad: every final record of a memo whose approvers have no place gains a page.
- Neutral: a picture of a signature is easy to copy from any PDF. That is why it is never the proof, and "Verify approval records" stays what auditors use.
- Memos approved before this change show nothing. In a memo that was running when it arrived, earlier approvals print the name.

### Confirmation
- `AutographIT`: no one, an administrator included, can add, read or use another person's; only plain PNGs are taken.
- `MemoSignaturesIT`: who may place, locking, a changed document, acting for another, carried approvals, corrected names, and the record's PDF (PDF/A, the document's hash unchanged).
- `MinutesSignatureIT`, `CircularVotesIT`: the chair, the issuer, the answers page, and a secret ballot without one.
- The matrix `u-signatures.yaml` and the cross-tenant probes.

## Pros and cons of the options
- **Option 1:** + the approved bytes never change; + always agrees with the records; − pages must be converted first.
- **Option 2:** + the Word file carries it too; − each approval makes a new version, so the next approver approves a different document and the hashes no longer match.
- **Option 3:** + simple reads; − a second record that can disagree with the approvals, and that someone could try to edit.
