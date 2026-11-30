/**
 * "At a glance" (design §3.2), the slot E04 T11 fills: four tiles in a row (a 2 × 2 grid with one age line under it on
 * phones), each a link named by its sentence — Waiting for you (with "Oldest: {bucket} working days" from
 * `GET /dashboards/approvals?scope=me`, left out when that read fails), Overdue, Your memos in review and Returned to
 * you — from `GET /inbox/summary` (E04 T3), the read the sidebar's Inbox badge shares. Until the summary is served it
 * shows nothing, and Home opens on Needs your decision.
 */
export function AtAGlance() {
  return null
}
