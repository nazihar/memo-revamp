import { createContext, type ReactNode } from 'react'

/**
 * A page the shell (`routes/_shell.tsx`) shows in place of the route's own: the root's not-found page (redesign E03
 * T5), which renders outside the shell's route and brings the shell with it. Undefined everywhere else.
 */
export const ShellPage = createContext<ReactNode>(undefined)
