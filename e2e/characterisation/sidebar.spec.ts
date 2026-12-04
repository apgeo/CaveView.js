import { test, expect, type Page } from '@playwright/test'
import { openModel } from './viewer'

// Each section of the navigation sidebar opens and shows its own content; on a phone the sidebar is
// a drawer behind a menu button.

test.use({ locale: 'en-US', timezoneId: 'UTC' })

// What each section shows first, by its accessible names.
const sections: { name: string; shows: { role: 'button' | 'switch' | 'heading' | 'group'; name: string | RegExp }[]; text?: RegExp }[] = [
  { name: 'Files & projects', text: /Survey Legs\s*153/, shows: [
    { role: 'button', name: 'Close model' }, { role: 'heading', name: 'Test models' }, { role: 'heading', name: 'Sharing and available exports' }] },
  { name: 'View & camera', shows: [
    { role: 'button', name: 'Projection & Views Details' }, { role: 'button', name: 'Fit view' },
    { role: 'button', name: 'Altitude reference: ASL' }, { role: 'heading', name: 'Automatic rotation' }] },
  { name: 'Cave & Model', shows: [
    { role: 'switch', name: 'Centerline' }, { role: 'switch', name: 'Splay SDF walls' }, { role: 'switch', name: 'Show walls' },
    { role: 'switch', name: 'Show points' }] },
  { name: 'Surface & Terrain', shows: [
    { role: 'button', name: /^Terrain \(Surface\)/ }, { role: 'switch', name: '3D Terrain Gizmo' }, { role: 'button', name: 'Select .tif' }] },
  { name: 'Tools & analysis', shows: [
    { role: 'button', name: 'Measurement: Off' }, { role: 'switch', name: 'Horizontal Section (Z)' }, { role: 'switch', name: 'Vertical Profile (Line)' }] },
  { name: 'Settings & help', shows: [
    { role: 'button', name: 'Fullscreen' }, { role: 'heading', name: 'Appearance and legend' }, { role: 'group', name: 'Language' },
    { role: 'button', name: 'Controls' }] },
]

const categories = (page: Page) => page.getByRole('navigation', { name: 'Control categories' })

test('desktop: the sidebar opens on the cave section and every section shows its content', async ({ page, isMobile }) => {
  test.skip(isMobile, 'The phone drawer is covered separately.')
  await openModel(page)
  const sidebar = page.getByRole('complementary', { name: 'Model controls' })
  await expect(sidebar).toBeVisible()
  await expect(categories(page).getByRole('button')).toHaveCount(sections.length)
  for (const [i, section] of sections.entries()) {
    await expect(categories(page).getByRole('button').nth(i)).toHaveAccessibleName(section.name)
  }
  await expect(categories(page).getByRole('button', { name: 'Cave & Model' })).toHaveAttribute('aria-expanded', 'true')
  await expect(sidebar.getByRole('heading', { level: 2 })).toHaveText('Cave & Model')

  for (const section of sections) {
    const button = categories(page).getByRole('button', { name: section.name })
    await button.click()
    await expect(button).toHaveAttribute('aria-current', 'true')
    await expect(sidebar.getByRole('heading', { level: 2 })).toHaveText(section.name)
    const region = page.getByRole('region', { name: section.name })
    await expect(region).toBeVisible()
    for (const item of section.shows) {
      await expect(region.getByRole(item.role, { name: item.name, exact: typeof item.name === 'string' }).first()).toBeVisible()
    }
    if (section.text) await expect(region).toContainText(section.text)
    // Only the chosen section is shown.
    for (const other of sections.filter(s => s !== section)) {
      await expect(page.getByRole('region', { name: other.name })).toBeHidden()
    }
  }
})

test('desktop: a section card opens its details and closes them again', async ({ page, isMobile }) => {
  test.skip(isMobile, 'The phone drawer is covered separately.')
  await openModel(page)
  await categories(page).getByRole('button', { name: 'View & camera' }).click()
  const details = page.getByRole('button', { name: 'Projection & Views Details' })
  await expect(details).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('button', { name: 'Orthographic', exact: true })).toBeHidden()
  await details.click()
  await expect(details).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('button', { name: 'Orthographic', exact: true })).toBeVisible()
  await details.click()
  await expect(page.getByRole('button', { name: 'Orthographic', exact: true })).toBeHidden()
})

test('desktop: the sidebar collapses to its icons and a category opens it again', async ({ page, isMobile }) => {
  test.skip(isMobile, 'The phone drawer is covered separately.')
  await openModel(page)
  const sidebar = page.getByRole('complementary', { name: 'Model controls' })
  await sidebar.getByRole('button', { name: 'Collapse to icons' }).click()
  await expect(page.getByRole('region', { name: 'Cave & Model' })).toBeHidden()
  await expect(categories(page)).toBeVisible()
  await expect(categories(page).getByRole('button', { name: 'Cave & Model' })).toBeFocused()
  await categories(page).getByRole('button', { name: 'Tools & analysis' }).click()
  await expect(page.getByRole('region', { name: 'Tools & analysis' })).toBeVisible()
})

test('phone: the sidebar is a drawer behind the menu button, closed by Escape', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'The drawer exists only at phone width.')
  await openModel(page)
  const launcher = page.getByRole('button', { name: 'Open menu' })
  await expect(launcher).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Control categories' })).toBeHidden()
  await expect(page.getByRole('region', { name: 'Cave & Model' })).toBeHidden()

  await launcher.click()
  const drawer = page.getByRole('dialog', { name: 'Model controls' })
  await expect(drawer).toBeVisible()
  await expect(launcher).toBeHidden()
  await expect(page.getByRole('region', { name: 'Cave & Model' })).toBeVisible()
  // The rest of the page is inert while the drawer is open.
  expect(await page.locator('.topbar').evaluate(el => Boolean(el.closest('[inert]')))).toBe(true)

  for (const section of sections) {
    await categories(page).getByRole('button', { name: section.name }).click()
    const region = page.getByRole('region', { name: section.name })
    await expect(region).toBeVisible()
    await expect(region.getByRole(section.shows[0].role, { name: section.shows[0].name }).first()).toBeVisible()
  }

  await page.keyboard.press('Escape')
  await expect(drawer).toBeHidden()
  await expect(launcher).toBeFocused()
  expect(await page.locator('.topbar').evaluate(el => Boolean(el.closest('[inert]')))).toBe(false)

  await launcher.click()
  await expect(drawer).toBeVisible()
  await drawer.getByRole('button', { name: 'Close menu' }).click()
  await expect(drawer).toBeHidden()
  // No horizontal scrolling at phone width.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
