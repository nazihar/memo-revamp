# E04 Notifications and removal, server side — tasks and tests

| Task | What | Tests |
|---|---|---|
| T1 | Table, registering, `pushAvailable`, preference and organisation setting | Over HTTP as a phone and as a browser; other tenant; a moved address; mandatory category; matrix |
| T2 | NEWS: scheduling with coalescing, count, text | Preference off, setting off, no key, rolled-back producer, several notices one message, zero unread |
| T3 | Clients for APNs and FCM | Against local servers: request shape, token reuse and renewal, every row of design §5 |
| T4 | CHECK on every way a device ends | One test per ending through `AppDeviceEndings`; the address is gone afterwards |
| T5 | Web: the Phone column and the setting | Component tests, visual baselines; pictures to the owner before the merge |
| T6 | Security review, ASVS rows, STATUS, PR | |
