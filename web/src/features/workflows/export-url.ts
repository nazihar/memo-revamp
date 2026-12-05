/** Where a workflow version's file is exported from (the list's ⋯ menu and the builder's Export, redesign E07 T7). */
export function exportUrl(key: string, number: number): string {
  return `/api/v1/admin/workflow-definitions/${encodeURIComponent(key)}/versions/${String(number)}/export`
}
