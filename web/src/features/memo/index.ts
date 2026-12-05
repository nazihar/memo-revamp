/*
 * The memo page's parts that other features compose (redesign E05 design §8.1): E04's reading pane imports them from
 * here only, so the pane and the memo page cannot drift. Each takes no route context. One line per export: T11 adds
 * `DecisionBar`, T14 `SinceCard`.
 */
export { useMemoView } from './page/use-memo-view'
export { MemoHeader, type MemoHeaderActions } from './page/MemoHeader'
export { DecisionBar, type DecisionBarProps } from './aside/DecisionBar'
export type { PageModel } from './page/memo-page-state'
export { SinceCard, type SinceCardProps } from './since/SinceCard'
