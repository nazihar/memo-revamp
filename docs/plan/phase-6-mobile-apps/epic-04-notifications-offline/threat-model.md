# E04 Notifications and removal, server side — threat model

| # | Threat | Mitigation | ASVS |
|---|---|---|---|
| I1 | Apple, Google or someone looking at a locked phone learns about a memo | Only a count is sent, never a kind, name, reference or id | V14.2 |
| I2 | The Apple or Google key leaks | Read from a file, never from the database, an API or a log. It can only send messages, which carry no content and can order nothing | V13.3 |
| I3 | Addresses in logs | Logs name the device id | V16.2 |
| S1 | A forged message erases phones | CHECK makes the app ask its own server; only that answer erases | V10.4 |
| S2 | A phone registers an address for another person or organisation | The device comes from the proven token, never from the request; RLS | V8.2, V8.4 |
| S3 | A colleague registers another person's address as their own phone's | Addresses are opaque and never shown. Someone who had one could only send counts to that phone and stop its own until it registers again, within a week; nothing is read or erased | V8.2 |
| T1 | An address with a path or a line break changes the request to Apple | A strict character set, checked at registration and by the table; encoded again in the path | V1.2 |
| T2 | The credentials file points the server to another host (SSRF) | Hosts are fixed in code; `token_uri` in the file is ignored; no redirects | V1.3 |
| D1 | A burst of notices floods phones and the providers | One message per phone in 10 seconds; jobs with bounded retries | V2.4 |
| D2 | A slow provider holds database connections | No transaction is open while sending; time limits | V15.4 |
| E1 | A removed phone keeps getting counts | Its address is marked ended in the transaction that removes it; NEWS skips ended addresses | V7.4 |
| E2 | A lost phone lies locked and cannot act on CHECK | The device key and the key that seals the tokens also work while the phone is locked, only inside the app and in secure hardware; the key that seals saved memos needs an unlocked phone (E02's threat model) | V13.3 |

**Accepted:** a count tells Apple, Google and anyone who sees the screen that something is waiting. A person or an organisation can switch it off.
