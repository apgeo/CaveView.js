import { expect, test } from '@playwright/test'

// One white pixel.
const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC', 'base64')

test('the quick tools\' menu puts a picture on the surface while the texture is off', async ({ page, isMobile }) => {
  test.skip(isMobile, 'The quick tools are a desktop check.')
  test.setTimeout(180_000)
  await page.addInitScript(() => localStorage.setItem('cv-language', 'en'))
  await page.goto('/?terrain=none')
  await page.locator('.btn-demo').nth(1).click()
  await expect(page.locator('#main-cave-canvas canvas').first()).toBeVisible({ timeout: 60_000 })
  // Off, so the sidebar's texture panel is not there.
  await page.locator('.nav-category[aria-controls$="-surface"]').click()
  const texture = page.getByRole('switch', { name: 'Texture (JPG/PNG)', exact: true })
  if (await texture.getAttribute('aria-checked') === 'true') await texture.click()
  await expect(texture).toHaveAttribute('aria-checked', 'false')
  await expect(page.getByRole('button', { name: 'Choose image', exact: true })).toHaveCount(0)

  const open = page.getByRole('button', { name: 'Add image to surface', exact: true })
  for (const [name, accept] of [['Image from file', 'image/jpeg,image/png'], ['Load image calibration', '.txt']]) {
    await open.click()
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 15_000 }), page.getByRole('button', { name, exact: true }).click()])
    expect(await chooser.element().getAttribute('accept')).toBe(accept)
  }

  await open.click()
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Image from file', exact: true }).click()])
  await chooser.setFiles({ name: 'ground.png', mimeType: 'image/png', buffer: PICTURE })
  await expect(texture).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByRole('button', { name: 'Choose image', exact: true })).toBeVisible()
})
