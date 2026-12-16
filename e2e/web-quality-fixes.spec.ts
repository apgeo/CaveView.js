import { test, expect } from '@playwright/test';
import type { ParsedCave, ViewerOptions } from '../src/shared/types';

test('welcome upload, skip link and guide work with the keyboard', async ({ page }) => {
  await page.goto('/');
  const initialScripts = await page.evaluate(() => ({
    production: [...document.scripts].some(script => script.src.includes('/assets/index-')),
    heavy: performance.getEntriesByType('resource')
      .filter(entry => /vendor-three-|vendor-geotiff-/.test(entry.name))
      .map(entry => entry.name),
  }));
  if (initialScripts.production) expect(initialScripts.heavy).toEqual([]);
  await expect(page.getByRole('main')).toHaveCount(1);
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: /Preskočiť|Skip to main/ });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page.locator('input[type="file"]')).toHaveAttribute('accept', /,\.tif,\.tiff/);
  await expect(page.locator('[role="button"] button')).toHaveCount(0);
  const upload = page.getByRole('button', { name: /Vybrať súbor|Select file/ });
  await upload.focus();
  const chooser = page.waitForEvent('filechooser');
  await page.keyboard.press('Space');
  await chooser;

  const opener = page.getByRole('button', { name: /Otvoriť používateľskú príručku|Open User Guide/ });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: /LochViewer.*príručka|LochViewer.*User Guide/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Formáty a Lišta|Formats & Topbar/ })).toBeInViewport();
  await expect(dialog.getByRole('button', { name: /Zavrieť príručku|Close user guide/ })).toBeFocused();
  for (let i = 0; i < 16; i++) {
    await page.keyboard.press('Tab');
    await expect.poll(() => dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('guide over the model sidebar keeps focus and compass is a native button', async ({ page }, testInfo) => {
  await page.goto('/');
  await page.getByRole('button', { name: '🗺️ Scraps' }).click();
  const compass = page.getByRole('button', { name: /Vyrovnať na sever|Reset north/i });
  await expect(compass).toBeVisible();
  if (testInfo.project.name === 'Mobile Chrome') {
    await page.getByRole('button', { name: /Otvoriť menu|Open menu/ }).click();
  }
  await page.getByRole('button', { name: /Nastavenia & pomoc|Settings & help/i }).click();
  const opener = page.getByRole('button', { name: /^(Ovládanie|Controls)$/ });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: /LochViewer.*príručka|LochViewer.*User Guide/ });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Shift+Tab');
  await expect.poll(() => dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Tab');
  await expect.poll(() => dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  if (testInfo.project.name === 'Mobile Chrome') {
    await expect(page.getByRole('button', { name: /Otvoriť menu|Open menu/ })).toBeFocused();
  } else {
    await expect(opener).toBeFocused();
  }
  await compass.focus();
  await expect(compass).toBeFocused();
  await page.evaluate(() => {
    window.addEventListener('cave-set-view', event => {
      document.body.dataset.auditResetView = (event as CustomEvent).detail.view;
    }, { once: true });
  });
  await page.keyboard.press('Space');
  await expect(page.locator('body')).toHaveAttribute('data-audit-reset-view', 'top');
});

test('deferred profile analysis still calculates a measured segment', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Precise canvas picking is verified on desktop.');
  await page.addInitScript(() => localStorage.setItem('cv-language', 'en'));
  // Opened from the welcome screen, as in this fork a model named in the address makes a hosted viewer.
  await page.goto('/?terrain=none');
  await page.locator('.btn-demo').nth(1).click();
  await expect(page.locator('#main-cave-canvas canvas')).toBeVisible();
  await page.getByRole('button', { name: 'Splay rays and points', exact: true }).click();
  await page.getByRole('button', { name: 'Measurement: Off', exact: true }).click();
  const targets = await page.evaluate(async () => {
    // The module the application itself loaded, wherever the dev server keeps its dependency cache.
    const modulePath = performance.getEntriesByType('resource').map(e => e.name).find(name => name.includes('/.vite/deps/@react-three_fiber.js')) ?? '/node_modules/.vite/deps/@react-three_fiber.js';
    const { _roots } = await import(modulePath);
    const canvas = document.querySelector('#main-cave-canvas canvas');
    const root = _roots.get(canvas);
    type Fiber = { type?: { name?: string }; memoizedProps: { cave: ParsedCave; options: ViewerOptions }; child: Fiber | null; sibling: Fiber | null };
    function find(f: Fiber | null): Fiber['memoizedProps'] | null {
      if (!f) return null;
      if (f.type?.name === 'SurveyPointPicker') return f.memoizedProps;
      return find(f.child) || find(f.sibling);
    }
    const props = find(root.fiber.current);
    if (!props || !canvas) throw new Error('Survey picker is not ready');
    const { cave, options } = props;
    const { camera } = root.store.getState();
    const station = cave.stationLabels.find(s => s.name === '1')!;
    const splay = cave.segments.filter(s => s.type === 'splay')[1].to;
    const rect = canvas.getBoundingClientRect();
    const points = [station.pos, splay].map(p => {
      const offset = options.caveCalibrationOffset;
      const v = camera.position.clone().set(p.x + offset.x, p.z + offset.z, -p.y - offset.y).project(camera);
      return { x: rect.left + (v.x + 1) * rect.width / 2, y: rect.top + (1 - v.y) * rect.height / 2 };
    });
    return { points, distance: Math.hypot(splay.x - station.pos.x, splay.y - station.pos.y, splay.z - station.pos.z).toFixed(2) };
  });
  for (const p of targets.points) await page.mouse.click(p.x, p.y);
  await expect(page.locator('.measurement-panel')).toContainText(targets.distance);
  await page.getByRole('button', { name: '2D Cross-section & Volume Details', exact: true }).focus();
  await page.keyboard.press('Space');
  await expect(page.getByText('Cave segment volume', { exact: true })).toBeVisible();
  await expect(page.getByText('Cross-section area', { exact: true })).toBeVisible();
});
