# E01 Phone sign-in and devices — design

> Decisions: ADR-0089 (tokens and device binding), ADR-0090 (biometric step-up). This file is the contract the two apps build against. Paths are under the organisation's own address, for example `https://memo.example.org`.

## 1. Connecting a phone

1. **Address.** The app asks for the organisation's address, typed or scanned. The code on the web holds only `https://<host>`.
2. **`GET /api/v1/app/server`** (public) answers `{product, organisation, clientId, redirectUri, authorizationPath, tokenPath, minimumAppVersion}`. The app goes on only when `product` is `memo` and the address is HTTPS. Android emulators and iOS simulators may use HTTP to a local host in debug builds.
3. **Keys.** The app makes a P-256 key in the Secure Enclave or Android Keystore, not exportable: the **device key**.
4. **Browser.** The app opens `authorizationPath` in `ASWebAuthenticationSession` or a Custom Tab with these query parameters:

| Parameter | Value |
|---|---|
| `response_type` | `code` |
| `client_id`, `redirect_uri` | as `/app/server` gave them |
| `code_challenge`, `code_challenge_method` | PKCE, `S256` only |
| `state` | random, 16 to 128 characters of base64url |
| `dpop_jkt` | the device key's RFC 7638 SHA-256 thumbprint, base64url |
| `device_name` | up to 60 characters: what the system tells the app. iOS gives only "iPhone" or "iPad" |
| `platform` | `IOS` or `ANDROID` |

5. The person signs in as on the web (password, two-step code), sees "Connect this phone?" with the device's name ("iPhone" and "iPad" become "Farhana's iPhone", with the person's first name; nothing to type), and presses **Connect**. The page always asks, also when the browser is already signed in, and asks for a fresh step-up when the last one is older than the short window.
6. The browser goes to `redirect_uri?code=…&state=…`, or `redirect_uri?error=access_denied&state=…`. The app checks `state`.
7. **`POST tokenPath`**, form-encoded, with a `DPoP` proof: `grant_type=authorization_code`, `client_id`, `code`, `redirect_uri`, `code_verifier`. The code lives 60 seconds, works once, and only with the key named in `dpop_jkt`.

Answer: `{access_token, token_type: "DPoP", expires_in, refresh_token, scope}`. Both tokens are opaque.

## 2. Calling the API

- Every call carries `Authorization: DPoP <access token>` and a fresh `DPoP` proof (RFC 9449): header `typ: dpop+jwt`, `alg: ES256`, `jwk`; claims `jti`, `htm`, `htu` (the address without query or fragment), `iat`, `ath`. The phone's clock may be off by 30 seconds; the app corrects it from the `Date` header.
- The server compares `htu` with the address as the edge saw it: whatever ends TLS in front of the web container must send `X-Forwarded-Proto: https` (Caddy and the usual ingresses do), and serve the standard port.
- No cookies and no CSRF token. A request with both a session cookie and an app token is refused.
- **Renewal:** `grant_type=refresh_token`, `client_id`, `refresh_token`, with a proof from the same key. Each answer brings a new refresh token; keep only the newest. One renewal at a time. After a lost answer the previous token works for 60 seconds more.

| Answer | Meaning | The app |
|---|---|---|
| 401 `urn:memo:problem:app-token-invalid` | Access token ended or proof refused | Renews once, then repeats the call |
| 400 `invalid_grant` from the token address | The sign-in ended: removed, unused for 30 days, 90 days old, or a used token came back | Erases its keys and saved memos, shows "This phone was signed out" |
| 400 `invalid_dpop_proof` | Clock or key trouble | Corrects the clock, tries once more; erases nothing |
| 401 `urn:memo:problem:step-up-required` | Fresh confirmation needed | §3, then repeats the call with the same idempotency key |
| 403 `urn:memo:problem:not-in-app` | This address is not for apps | A bug in the app |
| 403 `urn:memo:problem:tenant-suspended` | Organisation suspended | Says so, erases nothing |

**What an app token reaches in 6a:** memos and what they need. The list is `AppReach`; everything else answers 403 until 6b adds it. Never: administration, operator pages, passwords, recovery codes, connecting another phone.

## 3. Confirming with Face ID or a fingerprint

1. **Turning it on:** the app makes a second P-256 key that the platform releases only after a biometric check and drops when the enrolled faces or fingers change (`biometryCurrentSet`; `setInvalidatedByBiometricEnrollment`).
   - `POST /api/v1/app/challenges` answers `{challenge, expiresAt}`: one use, 2 minutes.
   - `PUT /api/v1/app/device/biometric-key` with `{x, y, challenge, signature}` answers 204. It needs a fresh step-up; right after connecting there is one.
2. **Confirming:** a new challenge, then `POST /api/v1/app/step-up` with `{challenge, signature}` answers 204.
3. **What is signed:** ECDSA P-256 with SHA-256, DER, base64url without padding, over the ASCII text `memo-biometric-v1.<device id>.<challenge>`. `x` and `y` are the point's coordinates, 32 bytes each, base64url.
4. **By code:** `POST /api/v1/auth/step-up` with `{code}` works as on the web and refreshes this phone's confirmation.
5. `GET /api/v1/app/device` answers `{id, name, platform, biometricOn, biometricAllowed, savedMemoDays}`; `savedMemoDays` is the organisation's setting, 0 to 30, where 0 keeps no memos on the phone. `DELETE /api/v1/app/device/biometric-key` turns it off. `DELETE /api/v1/app/device` signs this phone out.

## 4. Managing devices

- `GET /api/v1/me/app-devices`, `DELETE /api/v1/me/app-devices/{id}`: the person's own.
- `GET /api/v1/admin/users/{id}/app-devices`, `DELETE …/{deviceId}`: an administrator, removal with a step-up.
- Everything that signs a person out everywhere ends their phones too: deactivation, a two-step reset, a password change or reset, an administrator's "sign out everywhere", a new privilege that needs a second factor. So does suspending the organisation.
- An ended device's tokens stop at the next request, and its live stream closes.

## 5. Data (`identity/V8`)

| Table | Holds |
|---|---|
| `identity_app_code` | One pending connection: code hash, PKCE challenge, key thumbprint, name, platform, factors at the time |
| `identity_app_device` | A connected device: name, platform, key thumbprint, biometric public key, factors with times, connected, last used, ended and why |
| `identity_app_token` | Token hashes by kind (`ACCESS`, `REFRESH`), expiry, when used |
| `identity_app_challenge` | Challenge hash, expiry; deleted on use |

Tokens and codes are 256 random bits; only SHA-256 hashes are stored. All four tables have forced RLS.

## 6. Lifetimes

Access 10 minutes; refresh 30 days unused, 90 days in all; code 60 seconds; challenge 2 minutes.

## 7. Web

- `/connect-app`: the "Connect this phone?" page.
- My security: "Connect a phone or tablet" and "Your phones and tablets".
- An administrator's page of a person: their phones and tablets.
- Security settings: "Face ID and fingerprint" on or off, and how many days memos stay readable on a phone without a connection.
