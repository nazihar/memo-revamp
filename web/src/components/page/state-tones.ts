/** The tones of a "where it stands" banner (`StateBanner`): its box, its icon's colour, and its edge. */
export type StateTone = 'info' | 'warn' | 'ok' | 'danger' | 'neutral'

export const STATE_BOX: Record<StateTone, string> = {
  info: 'border-info-border bg-info-bg',
  warn: 'border-status-warn-border bg-status-warn-bg',
  ok: 'border-status-ok-border bg-status-ok-bg',
  danger: 'border-status-danger-border bg-status-danger-bg',
  neutral: 'border-border bg-sidebar',
}
export const STATE_TEXT: Record<StateTone, string> = {
  info: 'text-info-fg',
  warn: 'text-status-warn-fg',
  ok: 'text-status-ok-fg',
  danger: 'text-status-danger-fg',
  neutral: 'text-text-2',
}
/** The tone's edge, for a rule inside the banner (`border-t` + this). */
export const STATE_EDGE: Record<StateTone, string> = {
  info: 'border-info-border',
  warn: 'border-status-warn-border',
  ok: 'border-status-ok-border',
  danger: 'border-status-danger-border',
  neutral: 'border-border',
}
