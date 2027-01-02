---
status: accepted
date: 2026-12-30
deciders: lead, on the owner's go for Phase 6 (2026-12-30)
---

# 0092 — Saved memos are encrypted files, without a database

## Context and problem statement
Memos opened in the last 7 days can be read without a connection (the owner, 2026-12-30). Their text, documents and
attachments must be unreadable to anyone who copies them off a phone, and gone when the phone is removed or the time is
over. The overview named a spike (risk R5), because no first-party encrypted database for Kotlin Multiplatform on iOS exists.

## Decision drivers
- Cryptography from the platform or a long-established library only.
- A 50 MB document opens at a page without being decrypted whole, and is never on disk in plain form.
- Erasing works at once, even when it is interrupted.
- 6a looks saved memos up by id; it runs no queries on them.

## Considered options
1. Encrypted files with a small encrypted index, sealed by the platform's AES-256-GCM.
2. SQLDelight with SQLCipher, linked by hand on iOS.
3. A community driver for SQLCipher (`io.github.yet300:sqlcipher-driver` 0.1.0).
4. Tink's streaming encryption.

## Decision outcome
Chosen option: 1.

- **Keys.** A random 32-byte store key lies in the phone's secret store, under a key in secure hardware. Each file has its
  own random key, sealed under the store key with the file's name as context, so files cannot be swapped.
- **Content** is sealed in 64 KiB segments. The nonce is the segment's number (11 bytes) and a byte that marks the last one:
  the STREAM construction, as in age and Tink. A changed, cut, repeated or reordered file is refused. A file's key is never
  used for other content, so a nonce never repeats.
- **Reading** decrypts only the segments a page needs: Android serves `PdfRenderer` through
  `StorageManager.openProxyFileDescriptor`, iOS through a direct-access `CGDataProvider`.
- **What is saved:** the memo's page when it is opened, and each file when it is opened. Nothing is fetched ahead, because
  the server records who opened a document.
- **How long:** the organisation's number of days (7 at first, 0 saves nothing) from the last reading with a connection. A phone that has not heard the number yet asks for it before it saves its first memo.
  Reading a copy does not extend it. When the phone's clock says it is more than a day earlier than it has been, nothing
  saved is shown.
- **Erasing** removes the store key first, then the files. No backup includes either.

### Measured (R5)
On a 4-core cloud machine with the JVM's cryptography: 50 MB sealed in 1.2 s and opened whole in 0.32 s; 300 kB from the
middle in 5 ms. Repeated on the simulator, the emulator and the owner's phones in E05.

### Consequences
- Good: no native library to link, licence or patch; the format is about 200 lines with tests for each way to damage it.
- Bad: our own container format. Only the framing is ours; it follows a published construction, and E05's security review covers it.
- Bad: no search in saved memos. When 6b needs queries, this decision is looked at again.

## Other options
- **SQLCipher by hand:** sound, but a C library to build and update for iOS ourselves, for a feature that needs no queries.
  Documents would be separate encrypted files all the same.
- **The community driver:** weeks old, one maintainer.
- **Tink:** the same construction, but not for Kotlin on iOS, so each platform would have its own format.
