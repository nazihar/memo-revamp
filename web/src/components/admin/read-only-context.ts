import { createContext, useContext } from 'react'

/** Whether a part of the page can change (read-only mode, redesign E07 T1); set by `ReadOnlyProvider`. */
export const EditableContext = createContext(true)

/** Whether the part of the page around this can change (true outside any `ReadOnlyProvider`). */
export function useEditable(): boolean {
  return useContext(EditableContext)
}
