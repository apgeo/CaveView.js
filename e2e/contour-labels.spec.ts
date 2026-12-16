import { expect, test, type Page } from '@playwright/test';
import { writeArrayBuffer } from 'geotiff';

// In this fork a model named in the address makes a hosted viewer, which offers no terrain download and
// no surface export; a person using the standalone application opens the model from the welcome screen.
async function openModel2(page: Page, address = '/?terrain=none') {
  await page.goto(address);
  await page.locator('.btn-demo').nth(1).click();
  await expect(page.locator('#main-cave-canvas canvas')).toBeVisible({ timeout: 60_000 });
}

test('major contour altitudes remain readable on a full 500 m DMR', async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, 'Desktop terrain navigation.');
  const data = Float64Array.from({ length: 500 * 500 }, (_, i) => 810 + (i % 500) * 0.1 + Math.floor(i / 500) * 0.05);
  const bytes = writeArrayBuffer(data, { width: 500, height: 500, BitsPerSample: [64], SampleFormat: [3] });
  await page.route(/GetCoverage/i, route => route.fulfill({ contentType: 'image/tiff', body: Buffer.from(bytes) }));
  await page.addInitScript(() => localStorage.setItem('cv-language', 'en'));
  await openModel2(page);
  await page.locator('.nav-category[aria-controls$="-surface"]').click();
  await page.getByRole('button', { name: 'Download DMR 5.0 (GKÚ LiDAR) Details', exact: true }).click();
  await page.getByRole('button', { name: /Download.*(?:surface|terrain)/i }).click();
  await page.getByText('Export surface', { exact: true }).click();
  await expect(page.getByRole('group', { name: 'Export surface' }).getByLabel('Column count')).toHaveValue('500');
  await page.getByRole('button', { name: 'Fit view', exact: true }).click();
  await page.getByRole('button', { name: 'Plan view', exact: true }).click();
  await page.mouse.move(400, 350);
  await page.mouse.wheel(0, 900);
  await page.locator('.nav-category[aria-controls$="-surface"]').click();
  const contours = page.getByRole('switch', { name: 'Contours', exact: true });
  if (await contours.getAttribute('aria-checked') !== 'true') await contours.click();
  await page.getByRole('button', { name: 'Terrain (Surface) Details', exact: true }).click();
  const altitudes = page.getByRole('switch', { name: 'Show altitudes', exact: true });
  if (await altitudes.getAttribute('aria-checked') !== 'true') await altitudes.click();
  const readableLabels = () => page.locator('#main-cave-canvas div').filter({ hasText: /^\d+(?:\.\d+)? m$/ }).evaluateAll(nodes =>
    nodes.filter(node => {
      if (node.childElementCount) return false;
      const box = node.getBoundingClientRect();
      return box.height >= 8 && box.width >= 20 && box.top > 48 && box.bottom < innerHeight && box.left > 0 && box.right < innerWidth - 420;
    }).length);
  try {
    await expect.poll(readableLabels, { timeout: 15000 }).toBeGreaterThan(0);
  } finally { await page.screenshot({ path: testInfo.outputPath('contour-labels.png') }); }
  await altitudes.click();
  await expect.poll(readableLabels).toBe(0);
});
