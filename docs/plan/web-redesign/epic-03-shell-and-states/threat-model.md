# E03 App shell and page states — threat model

E03 changes the frame in the browser and adds one answer to the API (NOTES 9). No endpoint, table, permission or package is added. STRIDE over what changes:

| Threat | Where | Mitigation | ASVS 5.0 |
|---|---|---|---|
| **Information disclosure:** `SESSION_ENDED` becomes an oracle for which session ids exist | The 401 entry point (T6) | It looks only at whether the cookie was sent, never at its value: an expired, revoked or made-up id gets the same answer (`SessionEndedIT`) | V7.4 (session termination), V16.5 (errors) |
| **Information disclosure:** after a session ends, the last page stays readable on a shared screen | The signed-out surface (T6) | An opaque backdrop covers the page; "Sign in again" clears the query cache before sign-in; the next person signs in as themselves and sees only their own reads | V7.4, V14.3 (client-side data) |
| **Tampering / open redirect:** `next` on "Sign in again" sends the person elsewhere after sign-in | The signed-out surface, sign-in | `next` is the app's own path and search; the sign-in keeps its check (one leading "/", not "//") | V3.7 |
| **Information disclosure:** a no-access page tells a visitor that a feature exists | `NoAccessState` (T5) | The routes are in the bundle anyway; nothing is fetched for the page; for objects, "does not exist" and "cannot see it" read the same (`MissingState`), as the API's 404 does | V8.2 (unchanged: the server decides) |
| **Elevation of privilege:** the menu or the no-access guard is taken for authorisation | Navigation (T2), the guard (T5) | Both only choose what to show; every call is still checked on the server (deny by default, ADR-0027) | V8.1, V8.2 |
| **Information disclosure:** browser storage keeps something sensitive | The sidebar's state, the palette's recent words | `memo.sidebar` holds only `collapsed`; recent words stay for this session only, as today; the existing Web Storage test lists the allowed keys | V14.3 |
| **Information disclosure:** search words leak into URLs or logs | The palette (T3) | Words go in the fragment (`#q=…`), never the query string, as today (`AGENTS.md §3.4`) | V14.2 |
| **Denial of service:** the offline check floods the server | The offline bar (T6) | One `GET /api/v1/health` every 15 s, only while the bar shows and the page is visible | — |
| **Spoofing (context):** an operator mistakes the console for an organisation, or the reverse | The operator bar (T7) | The bar is dark in both themes and always says "Platform administration"; the console stays on its own host and cookie (ADR-0031) | — (usability) |
| **Tampering:** the new frame needs a looser CSP | The Sidebar, the palette, popovers (T1–T4) | `CSPProvider disableStyleElements` stays; React's `style` goes through the CSSOM; the CSP fixture on every e2e visit; the CSP is unchanged (ADR-0071) | V3.4 |
