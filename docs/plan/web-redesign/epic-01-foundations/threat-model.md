# E01 Foundations — threat model

E01 adds no data flow, endpoint or table. It changes the browser code's primitive library, the tokens and the fonts. STRIDE over what changes:

| Threat | Where | Mitigation | ASVS 5.0 |
|---|---|---|---|
| **Tampering / Elevation:** a weakened CSP lets injected styles or scripts run (style injection is a known data-exfiltration path) | Adopting a library that needs `'unsafe-inline'` or a nonce | The CSP is unchanged (ADR-0071). `CSPProvider disableStyleElements` keeps Base UI from rendering `<style>`. The e2e CSP fixture fails on any violation on the Primitives page | V3.4 (security headers: CSP) |
| **Tampering:** a compromised or abandoned package in the build | `@base-ui/react`, `@base-ui/utils`, the fonts, whatever the shadcn CLI adds | Exact versions pinned in `package.json` and `pnpm-lock.yaml`; the licence check (`ci/license-check.mjs`), SBOM (`ci/web-sbom.mjs`) and Renovate as for every dependency. Each new package gets a row in `docs/dependencies.md`. The shadcn CLI runs once on the dev machine and its output is reviewed as code; it is not a build step | V15.2 (dependencies) |
| **Information disclosure:** fonts or assets fetched from a third party reveal users' IPs | Font loading | Fonts are bundled and served from the app's origin (`font-src 'self'`); the gallery run checks there are no third-party requests | V3.4, V15.1 |
| **Spoofing:** a tenant brand colour makes the primary button unreadable, or impersonates a warning colour | Branding | The brand colour replaces `--primary` only at 4.5:1 against its text (ADR-0072). Danger and status colours are never brandable | — (usability; WCAG 1.4.3) |
| **Denial of service** (accessibility): a modal leaves the page unusable for keyboard or screen-reader users | Base UI modals | axe with every surface open (`aria-hidden-focus` included), and component tests of focus in, Escape and focus back. The fallback is the `<dialog>` surface (ADR-0021) | V3 (UI integrity), WCAG 2.1.2 |

Rows for `docs/security/asvs-checklist.md` are added at T5 for V3.4 (the CSP proof on the Primitives page) and V15.2 (the new packages).
