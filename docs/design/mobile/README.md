# Boards for the mobile apps (Phase 6a)

Drawings for the owner's approval before building. Draw them again from the repository root, after `pnpm install`:

```bash
node docs/design/mobile/boards.mjs out/mobile
```

A last argument draws one picture only, for example `4-`. The look comes from `../web-ui/feature-updates/kit.mjs`.

What the pictures don't show:
- Fonts and controls are each platform's own; the pictures use the web's font for both.
- Recommend and Approve follow the memo type's step-up rule (ADR-0036). Return and Reject ask for no confirmation, as on the web.
- Every action the server offers for a task and that has no button of its own is under ⋯.
- Dark mode, large text and the mirrored Arabic layout follow the same boards.
