# E01 Phone sign-in and devices — threat model

> STRIDE over design §1 to §4. References are ASVS 5.0 sections.

| # | Threat | Mitigation | ASVS |
|---|---|---|---|
| S1 | Another app on the phone claims the same redirect scheme and takes the code | PKCE, and the code is bound to the device key (`dpop_jkt`), so the code alone is useless. The page always asks before connecting | V10.4 |
| S2 | A malicious app starts its own connection with its own key | It cannot be told apart from ours by the server (a public client has no secret). The person must press Connect on a page naming the device, with a fresh step-up; an email tells them a phone was connected | V10.4 |
| S3 | Someone at an unlocked computer connects their own phone | Connecting needs a fresh step-up; the email; the list on My security | V6.3 |
| S4 | A stolen access or refresh token is used elsewhere | Bound to a key that cannot leave the phone; opaque and looked up on every request | V10.3, V10.4 |
| S5 | A copied proof is replayed | Bound to method, address, token and time, with a `jti` cache per node. Residual: once more on another node within the clock window, only for someone who already reads TLS traffic | V10.3 |
| S6 | Someone who knows the phone's passcode adds their own face | The key is dropped when the enrolled set changes; adding a new one needs the six-digit code | V6.5 |
| S7 | A challenge is replayed or used for another device | One use, 2 minutes, device id in the signed text | V6.5 |
| T1 | CSRF through the relaxed check for app calls | Skipped only when `Authorization: DPoP` is present, which another site cannot send without CORS; such a request never reads the session, and one with both is refused | V3.5 |
| R1 | A person denies a decision made on a phone | The evidence records factors, times and the device id | V16.2 |
| I1 | Tokens in logs or the database | Hashes only; the code travels in a redirect once and lives 60 seconds | V14.2, V16.2 |
| D1 | Flooding the token address or challenges | Rate limits per address and per device | V2.4 |
| E1 | An app token reaches administration | `AppReach` allows by list and refuses the rest, before any handler | V8.2 |
| E2 | A phone outlives the person's rights | Every "sign out everywhere" ends phones; renewal checks that the account may sign in and still meets the two-step rule | V7.4 |
| E3 | Another organisation's token | RLS: a token is looked up inside the host's organisation only | V8.4 |

**Accepted:** a phone that is offline when removed keeps its saved memos until its next contact or 7 days (E04).
