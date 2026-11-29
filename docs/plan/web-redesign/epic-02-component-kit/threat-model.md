# E02 The component kit and the sweep — threat model

E02 changes controls in the browser. It adds no data flow, endpoint or table, and the packages it uses were added and checked in E01 (ADR-0071).

| Threat | Where | Mitigation | ASVS 5.0 |
|---|---|---|---|
| **Tampering:** a component injects styles or scripts the CSP blocks, or a fix tempts someone to loosen the CSP | Every new kit component | `CSPProvider disableStyleElements`; each component on the Primitives page under the CSP fixture; the CSP unchanged (ADR-0071) | V3.4 |
| **Information disclosure:** the directory picker leaks people or units the viewer may not see | `PeoplePicker` → Combobox | It calls the same directory endpoints with the same server-side filtering; no client-side cache across users; requests cancelled on change | V8.2 (data-level access, unchanged) |
| **Repudiation / integrity:** a form that used to be validated by the browser now submits bad values | The TanStack Form move, `noValidate` | The server validates every value as today (it is the authority); the client checks are for messages only | V2.2 (input validation on the server) |
| **Denial of service** (accessibility): a dialog becoming a bottom sheet on phones traps or loses focus | Drawer below 640 px | Component tests and axe at 390 px; Escape and the close button on every sheet | WCAG 2.1.2, 2.4.3 |
| **Spoofing:** a decision dialog's primary button moves (bottom sheet, primary first) and someone confirms the wrong action | Phone dialogs | Destructive actions keep their own confirm dialog with the action named on the button ("Reject", "Discard the draft"); Cancel is never the primary | — (usability) |
