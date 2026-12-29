# Simple view

Phase 5 E08 (ADR-0082). Called director mode until 2026-12-29; the API, the audit action and the code keep that name. For support staff and tenant administrators.

## What it is
Simple view is a simpler way of showing memo, at a larger size, with five places: Home, Board books, Votes and signatures, My actions and My account. It is the same app: the same pages, the same API and the same permissions. **It is never an access rule.** A person in Simple view can open any page they could open in the full view. Pages that have no director version show the full view's frame with the band "This page is part of the full view." and Back to simple view.

## Who gets it
Each person has a choice, kept on the server, so it follows them to every device:
- **Let memo choose** (`AUTO`, the default). Simple view is on when the person holds at least one committee seat in office as chair, vice-chair, member or alternate, and also holds no secretary seat, no org position today, and no permission from any role. Memos waiting for the person show on its Home too, the five due first; a memo opens in the full view. In practice: non-executive and independent directors are in Simple view; staff, executives, secretaries and administrators are not.
- **Simple view** (`ON`) or **Full view** (`OFF`), chosen by the person.

Anyone with a seat in office can switch: "Use simple view" in the account menu of the full view, and "Use full view" in the bar at the top (on phones at the end of every page). My account → How memo looks for you shows the choice, and offers Let memo choose only where memo would choose Simple view.

A person with no seat in office cannot turn it on (`422 NOT_AVAILABLE`). If their last seat ends, Simple view turns off by itself, whatever they chose.

## Common questions
| Question | Answer |
|---|---|
| A director sees the full view | They hold a position or a role, or a secretary seat, so memo does not choose Simple view for them. They choose Use simple view in the account menu. |
| A director wants the full view back | Use full view in the bar at the top. It is kept until they change it. |
| A director cannot find a page | Open in full view (on the meeting page, for a chair) or Use full view. Everything they may see is there. |
| Text is still small on a phone | Below 640 px wide the size is the phone's usual size (44 px buttons); the larger scale applies from 640 px. |
| Can an administrator set it for someone? | No. The person chooses, and the default covers new directors. |
| The book moves by itself during a meeting | That is the book following the meeting: it goes to the item in progress. Any page turn, bookmark or search of the reader's own pauses it; "Go to it" resumes. It works in the full view too. |

## Audit
`user.director_mode.changed` with `from` and `to` (`AUTO`, `ON`, `OFF`), once per change; choosing the same again writes nothing. No other event: opening a page in Simple view is audited as the page is in the full view.

## Data
One row per person who has chosen (`forum_director_mode`, RLS forced; no row means `AUTO`). Nothing is deleted when a seat ends; the rule reads the seats at every request.
