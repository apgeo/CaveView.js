import { test, expect } from '@playwright/test'
import { openModel, SIMPLE_MODEL } from './viewer'

// `?embed=true` shows the model with a slim bar of its own instead of the application's top bar and
// sidebar; `&sidebar=1` gives the visitor the sidebar back.

test.use({ locale: 'en-US', timezoneId: 'UTC' })

test('embedded: the model and a slim bar, without the toolbar, the sidebar or the footer link', async ({ page }) => {
  await openModel(page, `model=${SIMPLE_MODEL}&embed=true`)
  await expect(page.locator('#main-cave-canvas canvas')).toBeVisible()

  const bar = page.locator('.embed-topbar')
  await expect(bar).toBeVisible()
  await expect(bar).toContainText('test_simple.lox')
  const open = bar.getByRole('link', { name: 'LV' })
  await expect(open).toHaveAttribute('href', /\?model=%2Ftest_simple\.lox$/)
  await expect(open).toHaveAttribute('target', '_blank')
  await expect(bar.getByTitle('Open fullscreen')).toBeVisible()

  await expect(page.locator('.topbar')).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'Quick tools' })).toHaveCount(0)
  await expect(page.getByRole('complementary', { name: 'Model controls' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Open menu' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Privacy Policy' })).toHaveCount(0)
  // The compass stays.
  await expect(page.getByText('315° NW')).toBeVisible()
})

test('embedded with the sidebar allowed: the sidebar is back, the toolbar is not', async ({ page, isMobile }) => {
  await openModel(page, `model=${SIMPLE_MODEL}&embed=true&sidebar=1`)
  await expect(page.locator('.embed-topbar')).toBeVisible()
  await expect(page.getByRole('group', { name: 'Quick tools' })).toHaveCount(0)
  if (isMobile) {
    // At phone width the slim bar lies over the menu button and takes a pointer click on it, so the
    // button is reached from the keyboard.
    await page.getByRole('button', { name: 'Open menu' }).press('Enter')
    await expect(page.getByRole('dialog', { name: 'Model controls' })).toBeVisible()
  } else {
    await expect(page.getByRole('complementary', { name: 'Model controls' })).toBeVisible()
  }
  await expect(page.getByRole('region', { name: 'Cave & Model' })).toBeVisible()
  // Sharing is not offered inside an embed; the picture export is. The slim bar lies over the top
  // of the sidebar's category column and takes a pointer click on its first category, so that one is
  // reached from the keyboard.
  await page.getByRole('navigation', { name: 'Control categories' }).getByRole('button', { name: 'Files & projects' }).press('Enter')
  await page.getByRole('button', { name: 'Sharing and available exports Details' }).click()
  await expect(page.getByRole('button', { name: 'Export PNG screenshot' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Share', exact: true })).toHaveCount(0)
})

test('not embedded: the toolbar, the sidebar and the footer link, no slim bar', async ({ page, isMobile }) => {
  await openModel(page)
  await expect(page.locator('.embed-topbar')).toHaveCount(0)
  await expect(page.locator('.topbar')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Privacy Policy' })).toBeVisible()
  if (!isMobile) await expect(page.getByRole('complementary', { name: 'Model controls' })).toBeVisible()
})
