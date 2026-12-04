import { test, expect, type Page } from '@playwright/test'
import { openModel, openModelStandalone } from './viewer'

// The language switch changes the visible strings, the document's language, and is remembered by
// the standalone application (a hosted viewer remembers nothing; that is checked with its requests).

test.use({ locale: 'en-US', timezoneId: 'UTC' })

const strings = {
  en: { cave: 'Cave & Model', view: 'View & camera', plan: 'Plan view', tools: 'Quick tools' },
  sk: { cave: 'Jaskyňa & model', view: 'Pohľad & kamera', plan: 'Pôdorys', tools: 'Rýchle nástroje' },
  de: { cave: 'Höhle & Modell', view: 'Ansicht & Kamera' },
  fr: { cave: 'Cavité & modèle', view: 'Vue & caméra' },
} as const

async function expectLanguage(page: Page, lang: keyof typeof strings, isMobile: boolean) {
  const s = strings[lang]
  await expect(page.locator('html')).toHaveAttribute('lang', lang)
  if ('tools' in s) {
    await expect(page.getByRole('group', { name: s.tools })).toBeVisible()
    await expect(page.getByRole('button', { name: s.plan, exact: true })).toBeVisible()
  }
  // At phone width the category buttons sit in the closed drawer; they are still named.
  const category = page.getByRole('button', { name: s.cave, exact: true, includeHidden: isMobile })
  await expect(category).toHaveCount(1)
  await expect(page.getByRole('button', { name: s.view, exact: true, includeHidden: isMobile })).toHaveCount(1)
}

test('the toolbar switch changes the interface language and it is remembered', async ({ page, isMobile }) => {
  await openModelStandalone(page)
  await expectLanguage(page, 'en', isMobile)
  await expect(page.getByRole('button', { name: 'EN', exact: true })).toHaveAttribute('aria-pressed', 'true')

  await page.getByRole('button', { name: 'SK', exact: true }).click()
  await expectLanguage(page, 'sk', isMobile)
  await expect(page.getByRole('button', { name: 'SK', exact: true })).toHaveAttribute('aria-pressed', 'true')
  expect(await page.evaluate(() => localStorage.getItem('cv-language'))).toBe('sk')

  await openModelStandalone(page)
  await expectLanguage(page, 'sk', isMobile)

  for (const lang of ['de', 'fr', 'en'] as const) {
    await page.getByRole('button', { name: lang.toUpperCase(), exact: true }).click()
    await expectLanguage(page, lang, isMobile)
  }
})

test('the sidebar language group switches the language too', async ({ page, isMobile }) => {
  test.skip(isMobile, 'The same group, inside the drawer, at phone width.')
  await openModel(page)
  await page.getByRole('navigation', { name: 'Control categories' }).getByRole('button', { name: 'Settings & help' }).click()
  const group = page.getByRole('group', { name: 'Language' })
  await group.getByRole('button', { name: 'SK', exact: true }).click()
  await expectLanguage(page, 'sk', isMobile)
  await expect(page.getByRole('group', { name: 'Jazyk' }).getByRole('button', { name: 'SK', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('Nastavenia & pomoc')
})
