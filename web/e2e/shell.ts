import type { Page } from '@playwright/test'

/** Helpers of the frame's specs (`smoke/shell/`, redesign E03): the main navigation. */
export const nav = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' })
