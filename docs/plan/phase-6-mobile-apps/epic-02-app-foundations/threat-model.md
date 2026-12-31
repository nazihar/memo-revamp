# E02 App foundations — threat model

> STRIDE for what the phone holds and does. The server's side is E01's. References are MASVS 2 groups; E05 checks them one by one.

| # | Threat | Mitigation | Test | MASVS |
|---|---|---|---|---|
| S1 | A copied phone storage or backup is used elsewhere | Tokens and the store key are sealed under a key in secure hardware; no backup; tokens need the device key | Restored phone without its key is signed out | STORAGE, CRYPTO |
| S2 | Another app answers the redirect | The answer must carry this question's `state`; the code needs the PKCE secret and the device key | Another question's answer is ignored | PLATFORM |
| S3 | Someone picks up the unlocked phone | App lock after a minute; a face, fingerprint or code for each approval | Screen tests | AUTH |
| T1 | A saved file is changed, cut or swapped | AES-256-GCM per segment, number and end in the nonce, name in the key's context | Vault tests for each | CRYPTO |
| T2 | A server or a false address sends the person elsewhere | HTTPS only; same-origin paths; own scheme; redirects off | Connection test | NETWORK |
| T3 | Setting the clock back to keep a memo | The latest time seen is remembered; more than a day earlier shows nothing | Clock test | STORAGE |
| R1 | "I pressed it twice" or "it was lost" | One key per decision through every retry and restart | Lost answer test | — |
| I1 | Memo text on disk, in logs or in the recent apps list | Everything saved is sealed; the core logs nothing; the screen is hidden when the app is left | Files hold no plain text | STORAGE, PLATFORM |
| I2 | Saved memos outlive the person's right to read them | Erased on refusal, sign-out, removal, and after the organisation's days | One test each | STORAGE |
| I3 | An answer that arrives after sign-out is saved again | The store refuses writes once signed out; the request is refused if the sign-in changed on its way | `DocumentsTest` | STORAGE |
| I4 | A phone without a screen lock leaves the keys open | The app does not connect it | Screen test; Keystore test on an emulator | AUTH |
| I5 | A lost phone lies locked, with memos on it | The key to the saved memos works only while the phone is unlocked. The device key and the sign-in work while it is locked, so that the server's "see whether you still belong" can erase it (E04) | A real PIN and a locked screen, on an emulator; core tests of a locked phone | STORAGE, CRYPTO |
| D1 | Endless renewals or repeats | One renewal at a time, one repeat per call | Eight calls, one renewal | — |
| E1 | An old app offers what is no longer allowed | The server decides; the app shows only its answer | Unknown actions are not offered | — |

**Accepted:** someone who breaks into a locked phone's system could use its sign-in until it is removed on My security; a decision still needs the face, the fingerprint or the code. a phone that someone controls fully (root, jailbreak) can show what its owner can see. A document being read is in memory in plain form.
