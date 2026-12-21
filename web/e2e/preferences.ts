import { expect, type Page } from '@playwright/test'

/**
 * Where the language and theme are chosen (redesign E03 T4): a signed-in person's account menu (Language is a submenu,
 * Theme a choice in the menu itself); the top bar's own two menus for anonymous visitors, on the sign-in frame and on
 * the operator console. English or Arabic, whichever the page is in.
 */
async function openChoices(page: Page, what: 'language' | 'theme') {
  const account = page.getByRole('button', { name: /^(Account menu, |قائمة الحساب، )/ })
  const own = page.getByRole('button', {
    name: what === 'language' ? /Change language|تغيير اللغة/ : /Change theme|تغيير المظهر/,
  })
  await expect(account.or(own).first()).toBeVisible()
  if (await account.isVisible()) {
    await account.click()
    if (what === 'language') await page.getByRole('menuitem', { name: /^(Language|اللغة)/ }).click()
  } else {
    await own.click()
  }
}

/** Switches the page to [language], named in its own language ("English", "العربية"). */
export async function chooseLanguage(page: Page, language: string) {
  await openChoices(page, 'language')
  await page.getByRole('menuitemradio', { name: language }).click()
  // Closing, the menu gives the focus back to its button: let it go before the caller moves the focus on (a focus set
  // right after the click was taken back, the run of PR #407).
  await expect(page.getByRole('menu')).toHaveCount(0)
}

/** Switches the theme to [theme] ("System", "Light", "Dark", or their Arabic names). */
export async function chooseTheme(page: Page, theme: string) {
  await openChoices(page, 'theme')
  await page.getByRole('menuitemradio', { name: theme }).click()
  await expect(page.getByRole('menu')).toHaveCount(0)
}
