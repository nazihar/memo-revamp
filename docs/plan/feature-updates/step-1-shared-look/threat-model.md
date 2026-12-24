# Step 1, shared rules and sidebar: threat model

No new data flow, endpoint or stored data. Three points were looked at:

- **The menu is not a permission.** Entries are shown from what the server says about the viewer; each page and request keeps its own check, and `PageAccessGate` still refuses pages by address (ASVS V8.2, V8.3).
- **Kept remarks (item 16).** An unsent remark can quote a confidential memo. It is held in memory only, under the signed-in person's id, so someone else who signs in in the same tab never sees it; it is gone on reload or closing the tab, which asks first; `lib/preferences.ts` stays the only writer to Web Storage (ASVS V14.3).
- **The redirect from the old Actions address** goes to a fixed route with validated parameters; search words stay in the fragment and reach neither the server nor its logs.
