/** WCAG 2.2 contrast of two `#rrggbb` colours (research E07 R21); the server applies the same rule. */
export function isColour(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value)
}

export function luminance(colour: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16) / 255)
  const [r = 0, g = 0, b = 0] = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (lighter + 0.05) / (darker + 0.05)
}

/** Text on the primary colour in each theme (`--primary-foreground` in tokens.css, ADR-0072). */
export const PRIMARY_TEXT = { light: '#fafafa', dark: '#09090b' } as const

/**
 * What the Branding page shows, and the server (`Branding.kt`) enforces on save, for each theme's colour, from
 * tokens.css (ADR-0072): the text on primary buttons (`--primary-foreground`) and the page (`--background`) at 4.5:1,
 * panels (`--card`) at 3:1.
 */
export const BRAND_CHECKS = {
  light: [
    { use: 'button', against: PRIMARY_TEXT.light, minimum: 4.5 },
    { use: 'page', against: '#ffffff', minimum: 4.5 },
    { use: 'panel', against: '#ffffff', minimum: 3 },
  ],
  dark: [
    { use: 'button', against: PRIMARY_TEXT.dark, minimum: 4.5 },
    { use: 'page', against: '#09090b', minimum: 4.5 },
    { use: 'panel', against: '#121214', minimum: 3 },
  ],
} as const

/**
 * Whether a tenant colour may replace `--primary` in a theme: only when the button text on it keeps 4.5:1 (ADR-0072).
 * Colours saved before the redesign were checked against the old palette, so the applier checks again at run time.
 */
export function brandFitsPrimary(colour: string, theme: keyof typeof PRIMARY_TEXT): boolean {
  return isColour(colour) && contrast(colour, PRIMARY_TEXT[theme]) >= 4.5
}
