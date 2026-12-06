# Non-functional requirements (NFRs)

> **Status: CONFIRMED** by the product owner on 2026-10-15 (Phase 0 Q6). The targets below come from MASTER_PLAN §6 and TESTING_STRATEGY §7, refined by what Phase 0 measured. Any later deviation needs an ADR. Confirmation is recorded in the table at the end.

## Performance

| # | Target | Measured in Phase 0 | How verified |
|---|---|---|---|
| P1 | p95 < 300 ms for common reads (list/detail API) at the target load | `/api/v1/health` through nginx: p95 48 ms, 20 users (Gatling smoke, local on-prem stack, 2026-10-14) | Gatling per critical journey; nightly smoke, weekly load (TESTING_STRATEGY §7) |
| P2 | First page of a board book visible < 2 s | — (Phase 5) | Gatling + Lighthouse |
| P3 | 500-page book compile < 60 s; 1,500-page book within budget (Phase 5 test) | — | Background-job timing |
| P4 | 1,000 concurrent users per mid-size tenant | — | Weekly load test |
| P5 | Web: LCP ≤ 2.5 s, CLS ≤ 0.1, first-route JS ≤ 250 KB gzip | first-route JS: Phase 4 grew it to 301 KB (Lighthouse, 2026-11-19..28); #266 (2026-11-28) brings it back by about 49 KB measured as gzip without a backend (248 to 199 KB, against 205 KB for the #144 build, which Lighthouse counted as 242 KB). Earlier: about 242 KB after #144 (2026-11-17), 264 KB at the end of Phase 3, 157 KB at Phase 1a E03 | Lighthouse CI (nightly). **2026-12-06:** the redesign grew it to 356 KB (Lighthouse); #368 brings it to about 302 KB. The owner kept P5 at 250 KB: the nightly budget holds at 310,000 bytes (306 KB measured on the #368 branch, plus a little room) so growth still fails, and web redesign E11 brings the first page back under 250 KB and restores the 256,000 budget. **E11 T5:** about 226 KB on `/` with no backend, 204 KB on `/login` and 238 KB on Home signed in, by Lighthouse's count as the PR stage measures it (`web/e2e/budget/first-page.spec.ts`, which fails over 256,000 bytes); the nightly's budget is back to 256,000 bytes, on `/` and `/login` |
| P6 | Release regression gate: p95 of key endpoints does not regress by more than 10 % | — | Release stage |

## Availability and recovery

| # | Target | Notes |
|---|---|---|
| A1 | SaaS availability 99.9 % monthly | Excludes announced maintenance windows; dedicated and on-prem installs follow the customer's SLA |
| A2 | RPO ≤ 15 minutes | PostgreSQL continuous archiving (WAL) plus object-store replication. Backup design is in Phase 7; a minimal version comes before M1 |
| A3 | RTO ≤ 4 hours | Restore drill before each milestone and quarterly in production (TESTING_STRATEGY §7) |
| A4 | Backups encrypted; restore-tested quarterly | Audit-chain integrity and object-lock state are verified after each restore |

## Synthetic data volumes (performance environments)

| # | Volume | Generator |
|---|---|---|
| V1 | 1,000,000 memos with history per large tenant | `SyntheticVolumeGenerator` (Phase 3 adds memos) |
| V2 | 10,000 active workflow instances with timers | Phase 2 |
| V3 | 5,000 users per tenant | Phase 1b |
| V4 | 1,500-page board books | Phase 5 |
| V5 | 10 years of audit events | Phase 1a |
| V6 | Tenants per SaaS installation: 200, with 1–3 large ones | Phase 0 generator already creates N tenants with settings |

## Security and compliance (cross-reference)
- **Verification level:** ASVS 5.0 L2 overall; L3 for authentication, authorization, cryptography and audit (`docs/security/asvs-checklist.md`).
- **Remediation SLAs:** critical 72 h, high 7 days, medium 30 days (TESTING_STRATEGY §6).

## Capacity of the dev/staging VM (ADR-0015)
- **Minimum:** 8 vCPU, 16 GB RAM, 200 GB SSD to run dev + staging with ONLYOFFICE and ClamAV.
- **Lighter option:** 4 vCPU and 8 GB is enough if ONLYOFFICE and ClamAV run only in staging.
- **ONLYOFFICE 9.4.0.1, measured (Phase 2 E02, local full stack, 2026-11-11):** about 0.94 GiB with no editor open after start-up and about 0.95 GiB with one editor open (single-process mode); 1.35 GiB in a long-running instance. Its Compose limit of 4 GB leaves room for concurrent editors and conversions.
- **ONLYOFFICE 10.0.0.1, measured (Phase 3 E02 T1, 2026-11-14):** about 0.89 GiB after start-up with the hardening override and the tmpfs cache, which counts against the container's memory. The 4 GB limit stays; the 2 GiB tmpfs is a ceiling, and in practice holds only the documents open in the last hour.
- **Backend and migration job, measured (Phase 3 code, 4 CPUs, 2026-11-17):** the migration job peaks at about 1.16 GiB (about 550 MiB live heap while Spring Modulith imports the classes to order the module migrations, about 230 MiB outside the heap), so its Helm limit is 1536Mi; 1Gi is OOM-killed. A backend pod uses about 1.0 GiB after start-up, about 400 MiB of it live heap that Spring Modulith's module model keeps; its limit stays 1536Mi (a 1152 MiB heap ceiling plus about 240 MiB outside it). Both figures include Spring Modulith's module model, which neither needs: since 2026-11-17 the module order is precomputed in `META-INF/spring-modulith/application-modules.json` (kept in step by `ModuleMetadataIT`, regenerated with `./gradlew :backend:updateModuleMetadata`), so no start builds it. On dev the backend fell from 1.044 GiB to about 645 MiB at a similar uptime (2026-11-17). The limits stay as they are until both are measured under load: `ImportVolumeIT` peaked at about 1 GB of heap.

## Confirmation

| Item | By | Date | Notes |
|---|---|---|---|
| NFR targets (performance, availability and recovery, synthetic volumes) | Product owner (aradnazihar) | 2026-10-15 | **Confirmed as proposed.** Approved in the session after the Phase 0 UX walkthrough. |
