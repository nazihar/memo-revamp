# Boards for the feature updates

Drawings for the owner's approval before building: the agenda builder (item 30), the viewer and marking (items 10 and 2) and signatures (items 11, first part, and 12). They replace the matching boards in `../canvas` where they differ. The items themselves are agreed in the feature updates list, which wins over a drawing.

Draw a set again from the repository root, after `pnpm install`:

```bash
node docs/design/web-ui/feature-updates/agenda.mjs out/agenda
node docs/design/web-ui/feature-updates/viewer.mjs out/viewer
node docs/design/web-ui/feature-updates/signatures.mjs out/signatures
```

A last argument draws one picture only, for example `4-`. `kit.mjs` holds the shared look: buttons 28, 32, 36 and 44 px, words always outlined or filled, pale badges with "Now" the only solid one, dashed borders only where files are dropped. The pink numbers are notes, not part of a screen.

## What the pictures don't show

**Agenda builder**

- A missing time is a reminder. It blocks neither asking the chair nor publishing, as today.
- The step strip replaces the status box. When the committee type doesn't ask for the chair's agreement, it has two steps.
- The Add item box: Enter adds, Escape closes, focus stays in the box after adding, and the new item is announced. With an empty title, Add does nothing. The list under it offers waiting papers first, then regular items not on the agenda yet.
- "Who can see this" is the only part with Save. Everything else saves by itself, with Undo.
- Everything the ⋯ menu of an item does today stays reachable: sub-items and "make an item again" are under More, "Move to position" is under Move to another section.
- The chair's decision on late papers keeps its own card, with the new words.

**Viewer and marking**

- "Now: Item 5" appears only in a live meeting. When the current item isn't in the reader's copy it says so and doesn't move, as in director mode today.
- The instruction floats over the page, so pages don't move when a tool is pressed.
- "Add without a mouse" is today's keyboard path for a note. Icon-only buttons have a tooltip and an accessible name.
- Print, Download and their limits follow the committee type's policy, as today. Director mode keeps its larger sizes.
- On a memo only marks with words can be sent. A highlight without words, and every drawing, stays private and isn't in the list.

**Signatures**

- Signatures are drawn on the final PDF and the view, never written into the approved document.
- Placing also needs a way without dragging: choose a step, then move the place with the arrow keys.
- In a memo written in the browser a place is attached to the text until the memo is submitted.
- The step-up check when approving is unchanged and comes after the signature is shown.
- A picture upload is scanned and size-limited like every other file.
- The digital signing of minutes and extracts (PAdES, off by default) is separate and unchanged. The record's text never changes after approval.
- Pen signatures are not drawn. They wait for the client's legal team.
