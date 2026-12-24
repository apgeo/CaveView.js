import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fromArrayBuffer, writeArrayBuffer } from 'geotiff';

// In this fork a model named in the address makes a hosted viewer, which offers no terrain download and
// no surface export; a person using the standalone application opens the model from the welcome screen.
async function openModel2(page: Page, address = '/?terrain=none') {
  await page.goto(address);
  await page.locator('.btn-demo').nth(1).click();
  await expect(page.locator('#main-cave-canvas canvas')).toBeVisible({ timeout: 60_000 });
}

test.use({ locale: 'en-US' });

test('GeoTIFF shaded model starts in slope and supports changing its appearance', async ({ page, isMobile }) => {
  await page.addInitScript(() => localStorage.setItem('cv-language', 'en'));
  await page.goto('/');
  await page.getByRole('button', { name: /TIFF/ }).click();
  await expect(page.locator('#main-cave-canvas canvas')).toBeVisible();
  if (isMobile) await page.getByRole('button', { name: 'Open menu' }).click();
  await page.locator('.nav-category[aria-controls$="-surface"]').click();
  await expect(page.getByRole('switch', { name: 'Contours' })).toHaveAttribute('aria-checked', 'false');
  await page.getByRole('switch', { name: 'Contours' }).click();
  await expect(page.getByRole('switch', { name: 'Contours' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('switch', { name: 'Contours' }).click();
  const appearance = page.locator('#terrain-shading-select');
  await expect(appearance).toHaveValue('slope');
  await expect(appearance.locator('option')).toHaveCount(8);
  await appearance.selectOption('multidirectional');
  await expect(appearance).toHaveValue('multidirectional');
  await appearance.selectOption('original3d');
  await expect(appearance).toHaveValue('original3d');
});

test('LOX height grid offers every style and computes non-3D styles in the worker', async ({ page, isMobile }) => {
  await page.addInitScript(() => localStorage.setItem('cv-language', 'en'));
  await openModel2(page);
  if (isMobile) await page.getByRole('button', { name: 'Open menu' }).click();
  await page.locator('.nav-category[aria-controls$="-surface"]').click();
  const appearance = page.locator('#terrain-shading-select');
  await expect(appearance).toHaveValue('slope');
  await expect(appearance.locator('option')).toHaveCount(8);
  const pendingWorker = page.waitForEvent('worker', { predicate: worker => worker.url().includes('terrainShading.worker') });
  await appearance.selectOption('swiss');
  await pendingWorker;
  await expect(page.getByRole('switch', { name: 'Shaded model' })).toHaveAttribute('aria-checked', 'true');
  await appearance.selectOption('original3d');
  await expect(appearance).toHaveValue('original3d');
});

for (const realDmr of [false, true]) test(`downloads full DMR GeoTIFF and Therion ZIP when automatic downloads are blocked (${realDmr ? 'real raster' : '500 m fixture'})`, async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, 'Desktop DMR workflow.');
  const raster = realDmr ? await readFile('public/dmr5.tif') : Buffer.from(writeArrayBuffer(new Float64Array(500 * 500).fill(950), {
    width: 500, height: 500, BitsPerSample: [64], SampleFormat: [3],
  }));
  const inputImage = await (await fromArrayBuffer(raster.buffer.slice(raster.byteOffset, raster.byteOffset + raster.byteLength) as ArrayBuffer)).getImage();
  await page.route(/GetCoverage/i, route => route.fulfill({
    contentType: 'image/tiff', body: Buffer.from(raster),
  }));
  await page.addInitScript(() => {
    localStorage.setItem('cv-language', 'en');
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (!this.download) click.call(this);
    };
  });
  await openModel2(page);
  await page.locator('.nav-category[aria-controls$="-surface"]').click();
  await page.getByText('Export surface', { exact: true }).click();
  const panel = page.getByRole('group', { name: 'Export surface' });
  await page.getByRole('button', { name: 'Download DMR 5.0 (GKÚ LiDAR) Details', exact: true }).click();
  await page.getByRole('button', { name: /Download.*(?:surface|terrain)/i }).click();
  await expect(panel.getByLabel('Column count')).toHaveValue(String(inputImage.getWidth()), { timeout: 20000 });
  await expect(panel.getByLabel('Confirmed coordinate system')).toHaveValue('5514');
  for (const label of ['Cropped GeoTIFF', 'Therion: TH + TXT + JPG (ZIP)']) {
    await expect(panel.getByRole('button', { name: label, exact: true })).toBeEnabled();
    await panel.getByRole('button', { name: label, exact: true }).click();
    await expect(panel.getByRole('status')).toContainText('File ready');
    const pending = page.waitForEvent('download', { timeout: 15000 });
    await page.getByRole('link', { name: /Download prepared file/ }).click();
    const download = await pending;
    await download.saveAs(testInfo.outputPath(download.suggestedFilename()));
    expect(await download.failure()).toBeNull();
  }
});

test('downloads cropped GeoTIFF, JPEG and a complete Therion package through the export worker', async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, 'Desktop sidebar export flow; crop validation is also covered by component tests.');
  await page.addInitScript(() => localStorage.setItem('cv-language', 'en'));
  await openModel2(page, '/');
  await page.locator('.nav-category[aria-controls$="-surface"]').click();
  await page.getByText('Export surface', { exact: true }).click();
  const panel = page.getByRole('group', { name: 'Export surface' });
  await expect(panel).toBeVisible();
  await panel.getByLabel('First column (from 0)').fill('1');
  await panel.getByLabel('First row (from 0)').fill('1');
  await panel.getByLabel('Column count').fill('4');
  await panel.getByLabel('Row count').fill('3');
  await panel.getByLabel('Confirmed coordinate system').selectOption('5514');

  for (const [label, filename] of [
    ['Cropped GeoTIFF', 'surface.tif'],
    ['Cropped JPG', 'surface.jpg'],
    ['Therion: TH + TXT + JPG (ZIP)', 'therion-surface.zip'],
  ]) {
    const pending = page.waitForEvent('download');
    await panel.getByRole('button', { name: label, exact: true }).click();
    const download = await pending;
    expect(download.suggestedFilename()).toBe(filename);
    await download.saveAs(testInfo.outputPath(filename));
    await expect(panel.getByRole('status')).toContainText('File ready');
  }
  const bytes = await readFile(testInfo.outputPath('surface.tif'));
  const image = await (await fromArrayBuffer(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)).getImage();
  expect(image.getWidth()).toBeGreaterThanOrEqual(2);
  expect(image.getWidth()).toBeLessThanOrEqual(4);
  expect(image.getHeight()).toBeGreaterThanOrEqual(2);
  expect(image.getHeight()).toBeLessThanOrEqual(3);
  expect(image.getGeoKeys()?.ProjectedCSTypeGeoKey).toBe(5514);
  expect(Array.from((await image.readRasters())[0]).every(Number.isFinite)).toBe(true);
  const jpg = await readFile(testInfo.outputPath('surface.jpg'));
  expect([...jpg.subarray(0, 3)]).toEqual([255, 216, 255]);
  const zip = await readFile(testInfo.outputPath('therion-surface.zip'));
  expect(zip.readUInt32LE(0)).toBe(0x04034b50);
  for (const name of ['surface.th', 'surface.txt', 'bitmap.jpg', 'bitmap.jgw', 'README_SK.md', 'README_EN.md']) {
    expect(zip.includes(Buffer.from(name))).toBe(true);
  }
  await panel.getByRole('button', { name: 'Therion: separate JPG + TXT' }).click();
  for (const filename of ['bitmap.jpg', 'surface.txt']) {
    const pending = page.waitForEvent('download');
    await page.getByRole('link', { name: `Download prepared file: ${filename}` }).click();
    const download = await pending;
    expect(download.suggestedFilename()).toBe(filename);
    await download.saveAs(testInfo.outputPath(filename));
  }
  const bitmap = await readFile(testInfo.outputPath('bitmap.jpg'));
  expect(bitmap).toEqual(jpg);
  const [width, height] = await page.evaluate(async (bytes) => {
    const image = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }));
    const dimensions = [image.width, image.height];
    image.close();
    return dimensions;
  }, [...bitmap]);
  const heights = (await readFile(testInfo.outputPath('surface.txt'), 'utf8')).trim().split('\n');
  expect(heights).toHaveLength(height);
  expect(heights.every(row => row.trim().split(/\s+/).length === width)).toBe(true);
  expect(zip.includes(Buffer.from(heights.join('\n') + '\n'))).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('terrain-export.png') });
});

test('crops calibrated textures without vertical flipping and includes the surface offset', async ({ page }) => {
  await page.goto('/');
  const outputs = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(32, 24), ctx = canvas.getContext('2d')!;
    for (const [x, y, color] of [[0, 0, '#ff0000'], [16, 0, '#00ff00'], [0, 12, '#0000ff'], [16, 12, '#ffff00']] as const) {
      ctx.fillStyle = color; ctx.fillRect(x, y, 16, 12);
    }
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const x0 = -300000, y0 = -1200000;
    const surface = {
      dtm: { samples: 32, lines: 24, data: new Float64Array(32 * 24).fill(100),
        calib: { xOrigin: x0, yOrigin: y0, xx: 1, xy: 0, yx: 0, yy: -1 } },
      bitmapUrl: null, centerOffset: { x: x0, y: y0, z: 100 },
    };
    const results: number[][][] = [];
    for (const mapping of [
      { bitmapCalib: { xOrigin: x0 - 0.5, yOrigin: y0 - 23.5, xx: 1, xy: 0, yx: 0, yy: 1 } },
      { sjtskBbox: [x0 - 0.5, y0 - 23.5, x0 + 31.5, y0 + 0.5].join(',') },
      { calibration: { source: 'therion', p1: { x: 0, y: 0, mx: x0 - 0.5, my: y0 - 23.5 },
        p2: { x: 32, y: 24, mx: x0 + 31.5, my: y0 + 0.5 } } },
    ]) {
      const worker = new Worker('/src/shared/workers/terrainExport.worker.ts', { type: 'module' });
      try {
        const jpg = await new Promise<Blob>((resolve, reject) => {
          worker.onerror = event => reject(new Error(event.message));
          worker.onmessage = event => event.data.error ? reject(new Error(event.data.error)) : resolve(event.data.files[0].blob);
          worker.postMessage({
            format: 'jpg', surface, crop: { x: 4, y: 2, width: 24, height: 20 }, epsg: 5514,
            offset: { x: 10, y: 20, z: 5 }, texture: { blob, ...mapping, offset: { x: 0, y: 0 } },
          });
        });
        const image = await createImageBitmap(jpg);
        const output = new OffscreenCanvas(image.width, image.height), context = output.getContext('2d')!;
        context.drawImage(image, 0, 0); image.close();
        results.push([[2, 2], [21, 2], [2, 17], [21, 17]].map(([x, y]) =>
          Array.from(context.getImageData(x, y, 1, 1).data).slice(0, 3)));
      } finally { worker.terminate(); }
    }
    return results;
  });
  for (const [red, green, blue, yellow] of outputs) {
    expect(red[0]).toBeGreaterThan(200); expect(red[1]).toBeLessThan(30); expect(red[2]).toBeLessThan(30);
    expect(green[1]).toBeGreaterThan(200); expect(green[0]).toBeLessThan(30);
    expect(blue[2]).toBeGreaterThan(200); expect(blue[0]).toBeLessThan(30);
    expect(yellow[0]).toBeGreaterThan(200); expect(yellow[1]).toBeGreaterThan(200); expect(yellow[2]).toBeLessThan(30);
  }
});
