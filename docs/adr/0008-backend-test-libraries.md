---
status: accepted
date: 2026-10-14
deciders: product owner (delegated), agent
---

# 0008 — Backend test libraries (assertions, property-based testing, ids)

## Context and problem statement
`TESTING_STRATEGY.md §2/§3.1` leaves two choices open: AssertJ or Kotest for assertions, and jqwik or Kotest for property-based tests. Phase 2 requires stateful property tests (random action sequences against the workflow engine). Research: `epic-02-data-and-tenancy/research.md §R9`.

## Decision outcome
- **Assertions: AssertJ.** It is Boot-managed, already used, and backs Spring's `MockMvcTester`, which gives one style across the code base.
- **Property-based: jqwik 1.10.2** (EPL-2.0, dev-only). It is a JUnit Platform engine, shrinks failing cases, and has stateful action chains. Kotest property was rejected because its stateful support is less mature and it would add a second assertion idiom.
- **Ids: FasterXML java-uuid-generator 5.2.0** (Apache-2.0, runtime). UUIDv7 comes from `TimeBasedEpochGenerator` (counter-based, monotonic within a millisecond; the `…RandomGenerator` variant is not, as a property test showed) behind our `IdGenerator` interface.

### Consequences
- Bad: jqwik has one main maintainer. It is dev-only, so the risk is accepted; re-evaluate when Phase 2 starts.

### Confirmation
`docs/dependencies.md` rows; a jqwik property test on `IdGenerator` ordering in the PR stage.

## Amendment — 2026-12-20 (property tests move to Kotest property, Phase 5 E05 L7)
- **Property-based: Kotest property 6.3.0** (`io.kotest:kotest-property`, Apache-2.0, dev-only) from 2026-12-20, by the owner's decision (E05 L7). From 1.10, jqwik's maintainer asks AI coding agents not to use it, and agents write most of this repository's tests.
- The tests stay ordinary JUnit 5 tests that call `checkAll`. Kotest's framework engine is not used, and AssertJ remains the only assertion style. The count is `PropertyRuns.iterations`: 1,000 in the PR stage and 100,000 nightly (`-PpropertyIterations`). A test that had an explicit count keeps it.
- E05 T1b converted all 28 jqwik test files and removed jqwik from the catalogue, the build, the nightly (`-PjqwikTries`) and `docs/dependencies.md`. None of them used jqwik's stateful action chains: the workflow invariants are scripts of moves inside one property. So the reason Kotest was rejected above no longer applies.
- The Confirmation's `IdGenerator` ordering test is now a Kotest property (`IdGeneratorProperties`).
