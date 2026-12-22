# Director mode

Phase 5 E08 (ADR-0082). For support staff and tenant administrators.

## What it is
Director mode is a simpler way of showing memo, at a larger size, with five places: Home, Board books, Votes and signatures, My actions and My account. It is the same app: the same pages, the same API and the same permissions. **It is never an access rule.** A person in director mode can open any page they could open in the full app. Pages that have no director version show the full app's frame with the band "This page is part of the full app." and Back to director mode.

## Who gets it
Each person has a choice, kept on the server, so it follows them to every device:
- **Let memo choose** (`AUTO`, the default). Director mode is on when the person holds at least one committee seat in office as chair, vice-chair, member or alternate, and also holds no secretary seat, no org position today, and no permission from any role. In practice: non-executive and independent directors are in director mode; staff, executives, secretaries and administrators are not.
- **Director mode** (`ON`) or **The full app** (`OFF`), chosen by the person.

Anyone with a seat in office can switch: "Use director mode" in the account menu of the full app, and "Use the full app" in the director bar (on phones at the end of every page). My account → How memo looks for you shows the choice, and offers Let memo choose only where memo would choose director mode.

A person with no seat in office cannot turn it on (`422 NOT_AVAILABLE`). If their last seat ends, director mode turns off by itself, whatever they chose.

## Common questions
| Question | Answer |
|---|---|
| A director sees the full app | They hold a position or a role, or a secretary seat, so memo does not choose director mode for them. They choose Use director mode in the account menu. |
| A director wants the full app back | Use the full app in the director bar. It is kept until they change it. |
| A director cannot find a page | Open in the full app (on the meeting page, for a chair) or Use the full app. Everything they may see is there. |
| Text is still small on a phone | Below 640 px wide the size is the phone's usual size (44 px buttons); the larger scale applies from 640 px. |
| Can an administrator set it for someone? | No. The person chooses, and the default covers new directors. |
| The book moves by itself during a meeting | That is the book following the meeting: it goes to the item in progress. Any page turn, bookmark or search of the reader's own pauses it; "Go to it" resumes. It works in the full app too. |

## Audit
`user.director_mode.changed` with `from` and `to` (`AUTO`, `ON`, `OFF`), once per change; choosing the same again writes nothing. No other event: opening a page in director mode is audited as the page is in the full app.

## Data
One row per person who has chosen (`forum_director_mode`, RLS forced; no row means `AUTO`). Nothing is deleted when a seat ends; the rule reads the seats at every request.
