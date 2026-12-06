/**
 * The loaders of the catalogue parts (vite.config.ts, `catalogueParts`): for each part, each locale that has a catalogue,
 * each part its own chunk loaded on demand. English needs none: its messages are the source messages in the code, so
 * react-intl shows them as they are. A production build has no pseudo-locale's.
 */
declare module 'virtual:memo-catalogue-loaders' {
  import type { CataloguePart } from '@/i18n/catalogue-parts'
  import type { Messages } from '@/i18n/locales'

  export const loaders: Record<CataloguePart, Record<string, (() => Promise<Messages>) | undefined>>
}
