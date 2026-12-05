import { createContext, useContext } from 'react'

/** A field's problem from the server, by the field's name in the API ("code", "fields[2].key"). */
export type VersionProblems = Readonly<Record<string, string>>

export const ProblemsContext = createContext<VersionProblems>({})

/** The server's problems with the shown draft, by field: the page shows each under its field (redesign E07 T1). */
export function useVersionProblems(): VersionProblems {
  return useContext(ProblemsContext)
}
