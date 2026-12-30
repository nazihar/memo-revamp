# E02 App foundations — research

> Verified 2026-12-30. Versions and licences: `docs/dependencies.md`, "Mobile apps".

| Question | Finding | Used for |
|---|---|---|
| Can the core reach Swift well? | SKIE 0.10.17 supports Kotlin 2.4.21; coroutines become `async`, enums complete. Kotlin's Swift export is not stable | ADR-0091 |
| Does the core need an Android target? | No. Android's build reads the JVM variant with bytecode 17. AGP 9.5.3 needs Gradle 9.6 and JDK 17; the highest API is 37 | One target less |
| Encrypted store on both (R5) | No first-party encrypted database for KMP on iOS; SQLCipher must be linked by hand, community drivers are weeks old. Measured: our files open 50 MB in 0.32 s | ADR-0092 |
| PDF on Android | `androidx.pdf` is still beta. `PdfRenderer` reads from a descriptor; `StorageManager.openProxyFileDescriptor` (API 26) is documented for decrypting on demand | The document viewer |
| Signing in | RFC 8252: the system's browser, never a web view. PKCE and DPoP as in E01 | Custom Tabs, ASWebAuthenticationSession |
| Key signatures | Both secure stores give DER; a JWS needs r and s of 32 bytes (RFC 7518 §3.4) | `derToRaw` |
| Oldest versions | Android 10 (API 29) has strong biometrics through AndroidX and scoped storage; iOS 18 as the overview says | min SDK 29 |
| Reading the QR code | ML Kit's scanner needs Google Play services; ZXing is in the repository already | CameraX with ZXing |
