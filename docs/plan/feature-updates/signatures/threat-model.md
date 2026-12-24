# Visible signatures: threat model

What is protected: that a signature on a document means its owner approved it, the approved document itself, and the pictures
of people's signatures (personal data that can be misused elsewhere). Assumed as already in place: sessions, MFA and step-up,
tenant isolation (RLS), upload scanning, encrypted files, hash-chained approvals and audit.

| Threat | What stops it | Test |
|---|---|---|
| **Someone signs as another** (S). An administrator or a colleague adds, picks or uses another person's signature. | Upload only with the owner equal to the signed-in person, checked again when the row is written. Signing reads the signed-in actor and takes no person. A request names a signature only to say which one was shown; anyone else's id is refused. The system actor has none. | `AutographIT` |
| **Someone acting for another signs with that person's picture** (S) | The actor's own is used, printed "Acting for …". | `MemoSignaturesIT` |
| **A stolen session signs** (S) | A signature needs an approval, with that approval's own step-up. Adding one has no step-up of its own: it proves nothing without an approval, the change is audited, and the owner sees it on My security. | step-up tests unchanged |
| **The document is changed after signing** (T) | Nothing is written into the document. A signature shows only while the document's hash is the one approved; otherwise "Approved an earlier version" without a picture. | `MemoSignaturesIT` |
| **A place is moved to mislead**, for example under other words (T) | Only the initiator, only before submitting or when returned. Locked while in review and after. Every change is audited with its coordinates. Approvers read the document before approving, with the places on it. The place is kept in the approval, under its hash, so moving it while a memo is returned never moves a signature already given. | `MemoSignaturesIT` |
| **An approval carried into a new round shows the wrong signature** (S, T): a workflow may not ask again when nothing changed (`skip-unchanged`), or may go on at the step that returned the memo (`resume`). | A carried approval is traced to the action that gave it, so its own signer (a delegate, "Acting for …"), picture and place are shown. | `MemoSignaturesIT` |
| **A typed mark (`[[sign:N]]`) in a document** (T) | It only gives a place to a signature the route already asks for, in a document its author writes anyway. Only a mark in the 2-point letters a template writes counts, so typing one gives no place. In minutes, typed copies are taken out as well. | `SignatureArtTest`, `MinutesTemplateDataTest` |
| **The stored picture is swapped** (T) | Its hash is recorded in the approval and compared at every drawing; if it differs, or is not the approver's own, the name is printed and a warning logged. "Verify approval records" reports it. | `MemoSignaturesIT` |
| **"I never signed that"** (R) | The recorded approval is the proof: who, when, which document hash, what was printed. `autograph.added`, `changed`, `removed` and `used` are audited. What the person was shown is what is placed: another signature since, or one where they saw none, is refused. | `MemoSignaturesIT`, audit assertions |
| **Collecting signature pictures** (I) | The files endpoints never serve them. The owner sees their own; others only those on a document they may read now, by approval, never by person. No list exists. Pictures are never cached and never in logs or audit. A copy from a PDF remains possible, as on paper. | `AutographIT`, matrix, cross-tenant probes |
| **A photo leaks more than the signature** (I) | The browser sends only the ink, cropped, without metadata. The server refuses any PNG with other chunks (text, EXIF, profile, animation) or trailing bytes. | `AutographIT`, `ink.test` |
| **A secret ballot shown through a signature** (I) | A secret ballot records no signature and has no written decision (404 or refusal, the same as one that doesn't exist). | `CircularVotesIT` |
| **A picture that attacks the parser** (D, E) | PNG only, size and sides checked before pixels are read, decoded in full at upload, malware scan, served as an inert image under its own strict policy. | `AutographIT` |
| **A memo that can't be approved** because its type asks for a signature (D) | The dialog adds one on the spot, by drawing or by a picture. | `memo-signatures.spec` |

**Left as it is:** a picture can be copied out of any PDF, so it must never be taken for the proof. The final record keeps the
approval pages, and where digital signing is on (ADR-0077) the PDF's own signature. An operator with the database and the
encryption keys could read pictures, as with every file.

## Accepted
- A carried approval keeps its signature when the document is the same, even if the memo's details or attachments changed: the
  workflow's own rule for carrying an approval over compares the document.
- The page of written answers prints when each member answered and who recorded a ballot, which the vote's page shows to officers
  only. The owner's update 12 asks for it, as minutes of a decision in writing would say it.

## Reviews (24 December 2026)
1. **A review in the building thread**, with fresh eyes on the whole change: nothing high, two medium, both only in workflows that carry
   approvals over. A place could be moved after an approval, and a delegate's carried approval showed the wrong signature.
2. **A review by the viewer and marking group's builder**: nothing high, one medium, six low. A mark nested in another got past the
   minutes' cleaning. Also: memory for reading long documents, the size of a list of places, places moved with the route
   without an audit entry, a changed picture that no check reported, a picture's owner compared, and two saves at once.

All are fixed, with tests. Neither found a way across organisations, into a secret ballot or to another person's signature.
