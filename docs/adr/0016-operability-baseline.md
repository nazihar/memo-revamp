---
status: accepted
date: 2026-10-14
deciders: product owner (Q7 accepted), agent
---

# 0016 — Operability baseline: structured logs, correlation id, OpenTelemetry, probes, migration job

## Context and problem statement
Deploying to dev requires minimal operability (Q7). AGENTS §4 (Observability) requires OpenTelemetry traces, metrics and logs, Micrometer, structured JSON logs with tenant and correlation id, and never logging content, tokens or personal data beyond ids.

## Decision outcome

**Logs**
- Spring Boot structured logging writes **ECS JSON** to stdout when the deployment sets `LOGGING_STRUCTURED_FORMAT_CONSOLE=ecs` (Compose on-prem profile, Helm chart). Local dev and tests keep readable text.

**Correlation**
- `CorrelationIdFilter`, ordered first, accepts an inbound `X-Request-Id` only if it matches `^[A-Za-z0-9-]{8,64}$`, otherwise generates one.
- The id goes into MDC (`correlation.id`) and the response header, and is propagated by nginx (`$request_id`).
- The tenant id goes into MDC (`tenant.id`) while a tenant transaction is bound.

**Telemetry**
- `spring-boot-starter-opentelemetry` is wired.
- OTLP export is **off by default** for traces, metrics and logs; it is enabled per environment with `MEMO_OTEL_EXPORT=true` and the endpoint.
- No external collector is required to run the product.

**Probes**
- Actuator runs on management port **8081**, which the web proxy does not expose.
- Exposed endpoints: `health` with `liveness` and `readiness` groups (readiness includes the DB), and `prometheus`/`metrics` only when enabled.
- The public `/api/v1/health` stays as designed in E01.

**Migration job**
- `memo.mode=migrate` starts without a web server, runs Modulith Flyway as `memo_migrator`, and exits 0.
- Application instances set `spring.flyway.enabled=false` and receive only app-role credentials.

### Consequences
- Good: deployable and diagnosable from day one without any external SaaS; least privilege for app pods.
- Bad: logs carry ids only. Investigating a problem means correlating by `correlation.id` and the audit log (Phase 1a), by design.

### Confirmation
- `CorrelationIdFilterTest`, `StructuredLoggingIT` (JSON with `correlation.id`, no secrets), `ProbesIT` (liveness/readiness on 8081, not on 8080), `MigrateModeIT` (migrate-only exits 0 and leaves the schema migrated).
- The image smoke test runs the migration job before the app.

### Amendment 2026-12-12: the status per service is the operator console's
Decided by the product owner. The public `GET /api/v1/health` had answered every caller, signed in or not, on any host, with the list of the platform's services (database, object storage, document server, malware scanner, mail) and whether each was up; the user app showed it at `/status`, with a menu entry for everyone.
- **Why.** Users do not need it: where a service they need is down, the screen they work on already refuses with its own words (for example `SCAN_UNAVAILABLE` on an upload). And the list told anonymous callers which parts the platform runs and which of them is down at that moment, more than a public endpoint needs to say.
- **Public.** `GET /api/v1/health` stays anonymous, tenant-independent and on every host, and answers only `{status, checkedAt}`: 200 for UP and DEGRADED, 503 for DOWN, `no-store`, from the same snapshot cached for a few seconds. The offline bar, the deploy script and the CI smoke checks read only the overall state. Organisation administrators get nothing more either.
- **Operators.** `GET /api/v1/platform/health` (`@OperatorOnly`, on the console's host only, ADR-0031) answers the full body: the overall state, when it was checked and each service in the server's order, names and states only. The console's Status page (`/platform/status`) shows it in words. It is a read: no audit entry, like the console's other reads.
- **Probes** stay on the management port (8081) as above; nothing changes there.
- **The user app** has no status page any more: `/status` is an unknown address.
- Confirmation: `HealthEndpointIT` (the public body has `status` and `checkedAt` only and names no service), `PlatformHealthIT` (an operator gets every service in order; anonymous callers and an organisation's users are refused; organisation hosts answer 404), the authorisation matrix (`e07-platform.yaml`: operator only), `e2e/smoke/health.spec.ts`.
