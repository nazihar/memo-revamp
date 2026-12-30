# E01 Phone sign-in and devices — research (2026-12-30)

Read in Spring Security 7.1.3's source (the version in use).

| Finding | Consequence |
|---|---|
| `OAuth2RefreshTokenGenerator` gives a public client no refresh token; the code provider issues one if a generator returns one | A generator of our own, only with a valid DPoP proof |
| `PublicClientAuthenticationConverter` accepts a public client only on a PKCE code request | A small converter and provider for renewal; the DPoP proof is the credential |
| `OAuth2RefreshTokenAuthenticationProvider` checks a public client's proof key against the access token's `cnf.jkt`, but only when a proof is present | The converter refuses a renewal without a proof |
| `DPoPProofJwtDecoderFactory` verifies `htm`, `htu`, `iat`, `jkt`, `ath` and `jti` (30 s of clock skew, in-memory replay cache) and accepts RSA and EC | Reused for API calls; we also require ES256 |
| The library's authorization page sends the browser on with a 302 after a form post, which `form-action 'self'` blocks for a custom scheme | The authorization page is our own (`/connect-app` with a JSON call); the library does the token address |

Standards: RFC 8252 (native apps; §8.6 on asking the person), RFC 9449 (DPoP; §10 on binding the code), RFC 9700 (rotation or sender-constraining for public clients: we do both).
