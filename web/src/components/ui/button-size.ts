import { createContext } from 'react'

export type ButtonSize = 'default' | 'sm' | 'lg' | 'icon' | 'icon-sm' | 'icon-lg' | 'room'

/**
 * The size a Button takes when it sets none. Dialog footers provide `lg` (Rules §4: dialog buttons are 36 px), so the
 * buttons a page passes to a dialog's footer get the dialog size without each page saying so.
 */
export const ButtonSizeContext = createContext<ButtonSize | undefined>(undefined)
