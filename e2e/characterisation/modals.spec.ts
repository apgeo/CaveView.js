import { test, expect, type Page } from '@playwright/test'
import { openModel, openModelStandalone } from './viewer'

// The help window, a section information window and the share window: each opens and closes.
// The share window's Google Drive upload is not pressed.

test.use({ locale: 'en-US', timezoneId: 'UTC' })
test.skip(({ isMobile }) => isMobile, 'The windows are the same at phone width.')

const categories = (page: Page) => page.getByRole('navigation', { name: 'Control categories' })

test('help window opens from the settings section and closes by its button and by the backdrop', async ({ page }) => {
  await openModel(page)
  const heading = page.getByRole('heading', { name: 'LochViewer — User Guide' })
  await categories(page).getByRole('button', { name: 'Settings & help' }).click()

  await page.getByRole('button', { name: 'Controls', exact: true }).click()
  await expect(heading).toBeVisible()
  await expect(page.getByRole('heading', { name: '📁 Supported Formats & Loading' })).toBeVisible()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(heading).toBeHidden()

  await page.getByRole('button', { name: 'Controls', exact: true }).click()
  await expect(heading).toBeVisible()
  // A click on the darkened backdrop, outside the window, closes it.
  await page.mouse.click(5, 360)
  await expect(heading).toBeHidden()
})

test('help window switches its own language', async ({ page }) => {
  await openModel(page)
  await categories(page).getByRole('button', { name: 'Settings & help' }).click()
  await page.getByRole('button', { name: 'Controls', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'LochViewer — User Guide' })).toBeVisible()
  await page.getByRole('button', { name: /SK$/ }).last().click()
  await expect(page.getByRole('button', { name: 'Zavrieť', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Zavrieť', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Zavrieť', exact: true })).toBeHidden()
})

test('section information window opens from its card and closes by its buttons', async ({ page }) => {
  await openModel(page)
  await categories(page).getByRole('button', { name: 'View & camera' }).click()
  const info = page.getByRole('dialog', { name: 'Views, Camera & Projection' })

  await page.getByRole('button', { name: 'Info: Views, Camera & Projection' }).click()
  await expect(info).toBeVisible()
  await expect(info).toContainText('Speleological orthographic and axonometric camera projections')
  await expect(info.getByRole('listitem')).toHaveCount(4)
  await info.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(info).toBeHidden()

  await page.getByRole('button', { name: 'Info: Views, Camera & Projection' }).click()
  await expect(info).toBeVisible()
  await info.getByRole('button', { name: '✕' }).click()
  await expect(info).toBeHidden()
})

test('share window opens from the exports card, offers an embed code and closes', async ({ page }) => {
  // Sharing is offered by the standalone application only: a viewer handed its model is hosted.
  await openModelStandalone(page)
  await categories(page).getByRole('button', { name: 'Files & projects' }).click()
  await page.getByRole('button', { name: 'Sharing and available exports Details' }).click()
  await page.getByRole('button', { name: 'Share', exact: true }).click()

  const dialog = page.locator('.share-dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Share model')
  // A model opened from the welcome screen is offered under the name it was opened with.
  await expect(dialog.locator('.share-url-input')).toHaveValue('/model-simple.lox')
  await expect(dialog.locator('.share-code')).toContainText('<iframe')
  await expect(dialog.locator('.share-code')).toContainText('embed=true')
  await expect(dialog.getByRole('button', { name: '800×500' })).toBeVisible()

  // The visitors' sidebar switch is carried into the embed code.
  const sidebarSwitch = dialog.getByRole('switch', { name: 'Show sidebar to visitors' })
  await expect(sidebarSwitch).toHaveAttribute('aria-checked', 'false')
  await expect(dialog.locator('.share-code')).not.toContainText('sidebar=1')
  await sidebarSwitch.click()
  await expect(sidebarSwitch).toHaveAttribute('aria-checked', 'true')
  await expect(dialog.locator('.share-code')).toContainText('sidebar=1')

  await dialog.locator('.share-close-btn').click()
  await expect(dialog).toBeHidden()

  await page.getByRole('button', { name: 'Share', exact: true }).click()
  await expect(dialog).toBeVisible()
  await page.mouse.click(5, 360)
  await expect(dialog).toBeHidden()
})
