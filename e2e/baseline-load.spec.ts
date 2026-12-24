import { test, expect } from '@playwright/test';
import { resolve } from 'node:path';

const LOX_PATH = resolve(process.cwd(), 'test_model/zlomiskovo-lid2022.lox');
const LOCHJS_URL = process.env.LOCHJS_URL ?? 'http://127.0.0.1:1420/';

async function startHeapSampling(page: import('@playwright/test').Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');

  let peakUsedJSHeapSize = 0;
  let samples = 0;
  let samplingError: unknown;
  let sampling = Promise.resolve();

  const sample = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics');
    const usedHeap = metrics.find(metric => metric.name === 'JSHeapUsedSize')?.value;
    if (usedHeap === undefined) throw new Error('Chrome did not return JSHeapUsedSize');
    peakUsedJSHeapSize = Math.max(peakUsedJSHeapSize, usedHeap);
    samples += 1;
  };

  await sample();
  const timer = setInterval(() => {
    sampling = sampling.then(sample).catch(error => {
      samplingError = error;
      clearInterval(timer);
    });
  }, 1000);

  return async () => {
    clearInterval(timer);
    await sampling;
    if (samplingError) throw samplingError;
    await sample();
    await cdp.detach();
    return { peakUsedJSHeapSize, samples };
  };
}

const CAVEVIEW_MARKS = [
  'caveview:file-selected',
  'caveview:file-read-start',
  'caveview:file-read-end',
  'caveview:buffer-copy-start',
  'caveview:buffer-copy-end',
  'caveview:parse-start',
  'caveview:parse-end',
  'caveview:first-render',
  'caveview:cave-walls-full-detail',
] as const;

export type CaveViewMarks = Partial<Record<typeof CAVEVIEW_MARKS[number], number>>;

export function computeCaveViewMetrics(marks: CaveViewMarks) {
  const origin = marks['caveview:file-selected'];
  const rel = (name: typeof CAVEVIEW_MARKS[number]) => {
    const t = marks[name];
    return origin === undefined || t === undefined ? null : Math.round(t - origin);
  };
  const duration = (start: typeof CAVEVIEW_MARKS[number], end: typeof CAVEVIEW_MARKS[number]) => {
    const startTime = marks[start];
    const endTime = marks[end];
    return startTime === undefined || endTime === undefined ? null : Math.round(endTime - startTime);
  };
  return {
    fileReadMs: duration('caveview:file-read-start', 'caveview:file-read-end'),
    bufferCopyMs: duration('caveview:buffer-copy-start', 'caveview:buffer-copy-end'),
    parseStartMs: rel('caveview:parse-start'),
    parseEndMs: rel('caveview:parse-end'),
    parseDurationMs: duration('caveview:parse-start', 'caveview:parse-end'),
    firstRenderMs: rel('caveview:first-render'),
    fullDetailMs: rel('caveview:cave-walls-full-detail'),
  };
}

async function readCaveViewMarks(page: import('@playwright/test').Page): Promise<CaveViewMarks> {
  return page.evaluate((names) => {
    const out: Record<string, number> = {};
    for (const n of names) {
      const e = performance.getEntriesByName(n, 'mark')[0];
      if (e) out[n] = e.startTime;
    }
    return out;
  }, [...CAVEVIEW_MARKS]);
}

async function measureCaveView(page: import('@playwright/test').Page, run: number) {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
  const stopSampling = await startHeapSampling(page);

  const [fileChooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: /Vybrať súbor/ }).click(),
  ]);
  await fileChooser.setFiles(LOX_PATH);
  await page.waitForFunction(
    () => performance.getEntriesByName('caveview:cave-walls-full-detail', 'mark').length > 0,
    undefined,
    { timeout: 300000 },
  );
  await page.waitForTimeout(3000);
  const peakHeap = await stopSampling();
  const marks = await readCaveViewMarks(page);
  for (const name of CAVEVIEW_MARKS) {
    expect(marks[name], `Missing performance mark: ${name}`).toBeDefined();
  }
  const metrics = computeCaveViewMetrics(marks);

  return {
    run,
    ...metrics,
    peakHeap,
  };
}

async function measureLochJs(page: import('@playwright/test').Page, run: number) {
  await page.goto(LOCHJS_URL, { waitUntil: 'domcontentloaded' });
  const stopSampling = await startHeapSampling(page);

  await page.getByText('File', { exact: true }).click();
  const [fileChooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Open…' }).click(),
  ]);
  const selectedAt = Date.now();
  await fileChooser.setFiles(LOX_PATH);
  await expect(page.getByText(/zlomiskovo-lid2022\.lox/i).first()).toBeVisible({ timeout: 300000 });
  const nameVisibleMs = Date.now() - selectedAt;
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 300000 });
  const canvasVisibleMs = Date.now() - selectedAt;
  await expect(page.getByRole('status').filter({ hasText: /full detail/i }).first()).toBeVisible({ timeout: 600000 });
  const fullDetailMs = Date.now() - selectedAt;
  await page.waitForTimeout(3000);
  const peakHeap = await stopSampling();

  return {
    run,
    nameVisibleMs,
    canvasVisibleMs,
    fullDetailMs,
    peakHeap,
  };
}

test.describe('computeCaveViewMetrics', () => {
  test('computes offsets relative to file-selected', () => {
    expect(computeCaveViewMetrics({
      'caveview:file-selected': 100,
      'caveview:file-read-start': 105,
      'caveview:file-read-end': 125,
      'caveview:buffer-copy-start': 126,
      'caveview:buffer-copy-end': 130,
      'caveview:parse-start': 131.4,
      'caveview:parse-end': 531.4,
      'caveview:first-render': 900,
      'caveview:cave-walls-full-detail': 950,
    })).toEqual({
      fileReadMs: 20,
      bufferCopyMs: 4,
      parseStartMs: 31,
      parseEndMs: 431,
      parseDurationMs: 400,
      firstRenderMs: 800,
      fullDetailMs: 850,
    });
  });

  test('returns null for missing marks', () => {
    expect(computeCaveViewMetrics({ 'caveview:file-selected': 1 })).toEqual({
      fileReadMs: null,
      bufferCopyMs: null,
      parseStartMs: null,
      parseEndMs: null,
      parseDurationMs: null,
      firstRenderMs: null,
      fullDetailMs: null,
    });
    expect(computeCaveViewMetrics({}).firstRenderMs).toBeNull();
  });
});

test.describe('LOX load baseline', () => {
  test.skip(process.env.CAVEVIEW_RUN_LOX_BASELINE !== '1', 'Set CAVEVIEW_RUN_LOX_BASELINE=1 and start loch.js to run this benchmark.');

  test('measure zlomiskovo-lid2022.lox in CaveView', async ({ browser }) => {
    const results: Awaited<ReturnType<typeof measureCaveView>>[] = [];
    for (let run = 1; run <= 5; run += 1) {
      const context = await browser.newContext();
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
      results.push(await measureCaveView(page, run));
      await context.close();
    }

    console.log(`CAVEVIEW_BASELINE=${JSON.stringify(results)}`);
  });

  test('measure zlomiskovo-lid2022.lox in loch.js', async ({ browser }) => {
    test.setTimeout(600000);
    const results: Awaited<ReturnType<typeof measureLochJs>>[] = [];
    for (let run = 1; run <= 5; run += 1) {
      const context = await browser.newContext();
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
      results.push(await measureLochJs(page, run));
      await context.close();
    }

    console.log(`LOCHJS_BASELINE=${JSON.stringify(results)}`);
  });
});
