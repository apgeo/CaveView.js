// Probes the host test page (spike/shadow.html) in one engine and writes what it measured.
// Usage: node spike/probe.mjs <chromium|webkit> <outDir> [--load=param|button] [--hostile=0|1] [--fonts=doc|none]
// Nothing here asserts: every check is recorded in results.json, and pictures are taken to be looked at.
// SPIKE_PLAYWRIGHT names another Playwright install (a path to its index.mjs) when a newer
// pair of engines than this checkout's own is wanted.
const { chromium, webkit } = await import(process.env.SPIKE_PLAYWRIGHT || '@playwright/test')
import fs from 'fs'

const [engine, outDir, ...flags] = process.argv.slice(2)
const flag = (name, fallback) => (flags.find(f => f.startsWith(`--${name}=`)) || `--${name}=${fallback}`).split('=')[1]
const load = flag('load', 'button')
const hostile = flag('hostile', '1')
const fonts = flag('fonts', 'doc')
const base = flag('base', 'http://127.0.0.1:5302')
fs.mkdirSync(outDir, { recursive: true })

const results = { engine, load, hostile, fonts, steps: {}, console: [] }
const save = () => fs.writeFileSync(`${outDir}/results.json`, JSON.stringify(results, null, 1))
let shot = 0
const type = engine === 'webkit' ? webkit : chromium
const browser = await type.launch({
  args: engine === 'webkit' ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})
results.browserVersion = browser.version()
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', acceptDownloads: true })
const page = await context.newPage()
page.setDefaultTimeout(8000)
page.on('console', m => { if (m.type() === 'error') results.console.push(`[error] ${m.text().slice(0, 240)}`) })
page.on('pageerror', e => results.console.push(`[pageerror] ${e.message.slice(0, 240)}`))
const downloads = []
page.on('download', d => downloads.push(d.suggestedFilename()))

const picture = async (name, opts = {}) => {
  const file = `${outDir}/${String(++shot).padStart(2, '0')}-${name}.png`
  try { await page.screenshot({ path: file, timeout: 40000, ...opts }) } catch (e) { results.console.push(`[screenshot ${name}] ${e.message.slice(0, 120)}`) }
  return file
}
const step = async (name, fn) => {
  const started = Date.now()
  try { results.steps[name] = await fn() } catch (e) { results.steps[name] = { error: String(e.message || e).slice(0, 1200) } }
  console.log(`${name}: ${Date.now() - started} ms${results.steps[name]?.error ? ' ERROR ' + results.steps[name].error.slice(0, 160) : ''}`)
  save()
}
const sleep = ms => page.waitForTimeout(ms)

// ---- helpers that run in the page -------------------------------------------------------------
await page.addInitScript(() => {
  const inst = i => window.__spike.instances[i]
  const scope = i => inst(i).shadow || inst(i).host
  const rel = (r, root) => [r.left - root.left, r.top - root.top, r.width, r.height].map(v => Math.round(v * 10) / 10)
  const all = (i, sel = '*') => Array.from(scope(i).querySelectorAll(sel))
  const H = {
    scope,
    q: (i, sel) => scope(i).querySelector(sel),
    all,
    rootRect: i => inst(i).root.getBoundingClientRect(),
    // every element of the instance whose computed position is fixed, with its box against the root's
    fixed(i) {
      const root = inst(i).root.getBoundingClientRect()
      return all(i).filter(el => getComputedStyle(el).position === 'fixed').map(el => {
        const r = el.getBoundingClientRect()
        const visible = r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none'
        const inside = r.left >= root.left - 0.5 && r.top >= root.top - 0.5 && r.right <= root.right + 0.5 && r.bottom <= root.bottom + 0.5
        return {
          el: `${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).split(' ').slice(0, 2).join('.')}`,
          rel: rel(r, root), visible, inside, z: getComputedStyle(el).zIndex,
          modal: el.matches?.(':modal') || false,
        }
      })
    },
    box(i, sel) {
      const el = scope(i).querySelector(sel)
      if (!el) return null
      return rel(el.getBoundingClientRect(), inst(i).root.getBoundingClientRect())
    },
    r3f(i) {
      const canvas = scope(i).querySelector('#main-cave-canvas canvas')
      return canvas ? { canvas, root: window.__spike.r3f.get(canvas) } : null
    },
    pickerProps(i) {
      const r = H.r3f(i)
      if (!r?.root) return null
      const find = f => !f ? null : f.type?.name === 'SurveyPointPicker' ? f.memoizedProps : find(f.child) || find(f.sibling)
      return find(r.root.fiber.current)
    },
    // page coordinates (client) of station "1" and of a splay end, as the camera draws them now
    targets(i) {
      const r = H.r3f(i), props = H.pickerProps(i)
      if (!r?.root || !props) return null
      const { cave, options } = props, { camera } = r.root.store.getState()
      const station = cave.stationLabels.find(s => s.name === '1') || cave.stationLabels.find(s => s.name)
      const splaySeg = cave.segments.filter(s => s.type === 'splay')[1]
      const rect = r.canvas.getBoundingClientRect()
      const project = (s, lift = 0) => {
        const o = options.caveCalibrationOffset
        const v = camera.position.clone().set(s.x + o.x, s.z + o.z + lift, -s.y - o.y).project(camera)
        return { x: rect.left + (v.x + 1) * rect.width / 2, y: rect.top + (1 - v.y) * rect.height / 2 }
      }
      return {
        name: station.name, qualified: station.qualifiedName || station.name,
        station: project(station.pos), labelAnchor: project(station.pos, 0.8),
        splay: splaySeg ? project(splaySeg.to) : null,
        canvas: [rect.left, rect.top, rect.width, rect.height].map(Math.round),
        labels: cave.stationLabels.filter(s => s.name).slice(0, 400).map(s => ({ name: s.name, at: project(s.pos, 0.8) })),
      }
    },
    state(i) {
      const r = H.r3f(i), props = H.pickerProps(i)
      if (!r?.root || !props) return null
      const { camera } = r.root.store.getState(), o = props.options
      const dir = camera.getWorldDirection(camera.position.clone())
      return {
        ortho: !!camera.isOrthographicCamera, projection: o.cameraProjection, altitudeMode: o.altitudeMode,
        scrapsAltitude: !!o.scrapsAltitude, showSplay: !!o.showSplay,
        dir: [dir.x, dir.y, dir.z].map(v => Math.round(v * 100) / 100),
        pos: camera.position.toArray().map(v => Math.round(v * 10) / 10),
        theme: scope(i).querySelector('.viewer-shell')?.className || null,
        card: scope(i).querySelector('.station-detail-card')?.getAttribute('aria-label') || null,
        panel: !!scope(i).querySelector('.measurement-panel'),
        langPressed: scope(i).querySelector('.viewer-lang-btn.active')?.textContent || null,
      }
    },
    // a compact record of every element's box and computed style, to compare two page loads
    tree(i) {
      const root = inst(i).root.getBoundingClientRect()
      const names = ['--cv-bg', '--cv-text', '--cv-primary', '--cv-surface', '--cv-font-sans']
      return all(i).filter(el => !['STYLE', 'SCRIPT'].includes(el.tagName)).map((el, n) => {
        const cs = getComputedStyle(el)
        const style = {}
        for (let k = 0; k < cs.length; k++) style[cs[k]] = cs.getPropertyValue(cs[k])
        for (const name of names) style[name] = cs.getPropertyValue(name)
        return { n, el: `${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).slice(0, 40)}`, rel: rel(el.getBoundingClientRect(), root), style }
      })
    },
    icons(i) {
      return all(i, '.material-symbols-outlined').slice(0, 6).map(el => {
        const cs = getComputedStyle(el), r = el.getBoundingClientRect()
        return { text: el.textContent, family: cs.fontFamily.slice(0, 50), size: cs.fontSize, width: Math.round(r.width * 10) / 10, visible: r.width > 0 }
      })
    },
    fontFaces() {
      return {
        symbols: document.fonts.check('24px "Material Symbols Outlined"'),
        inter: document.fonts.check('16px "Inter"'),
        loaded: Array.from(new Set(Array.from(document.fonts).filter(f => f.status === 'loaded').map(f => f.family.replace(/"/g, '')))),
        declared: Array.from(new Set(Array.from(document.fonts).map(f => f.family.replace(/"/g, '')))),
      }
    },
    hostDiff(a, b) {
      const out = []
      for (const id of Object.keys(a.rects)) {
        if (id === 'host-status') continue
        if (JSON.stringify(a.rects[id]) !== JSON.stringify(b.rects[id])) out.push(`rect ${id}: ${a.rects[id]} -> ${b.rects[id]}`)
      }
      for (const id of Object.keys(a.styles)) {
        for (const prop of Object.keys(a.styles[id])) {
          if (a.styles[id][prop] !== b.styles[id][prop]) out.push(`style ${id}.${prop}: ${a.styles[id][prop]} -> ${b.styles[id][prop]}`)
        }
      }
      for (const key of ['lang', 'scroll', 'headStyles', 'viteStyles', 'bodyChildren', 'rootVar', 'inertCount']) {
        if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) out.push(`${key}: ${JSON.stringify(a[key])} -> ${JSON.stringify(b[key])}`)
      }
      return out
    },
    buttons(i) {
      return all(i, 'button').map(b => (b.getAttribute('aria-label') || b.title || b.textContent || '').trim().slice(0, 40)).filter(Boolean)
    },
    inputs(i) {
      return all(i, 'input, select, textarea').map(el => ({
        type: el.type, label: (el.getAttribute('aria-label') || el.placeholder || '').slice(0, 30),
        visible: el.getClientRects().length > 0,
      }))
    },
  }
  window.__h = H
})

const A = 0, B = 1
const host = i => page.locator(i === A ? '#viewer-a' : '#viewer-b')
const state = i => page.evaluate(i => window.__h.state(i), i)
const targets = i => page.evaluate(i => window.__h.targets(i), i)
const tool = (i, name, exact = true) => host(i).getByRole('button', { name, exact })
// A real click when the control can be reached, a scripted one when it cannot; says which it was.
const press = async (locator, label) => {
  try { await locator.click({ timeout: 6000 }); return `${label}: clicked` } catch (e) {
    try { await locator.evaluate(el => el.click(), null, { timeout: 15000 }); return `${label}: NOT reachable by pointer (${String(e.message).split('\n')[0].slice(0, 80)}); scripted click` } catch (e2) {
      return `${label}: missing (${String(e2.message).split('\n')[0].slice(0, 80)})`
    }
  }
}

// ---- 0. the page before the application mounts -------------------------------------------------
const query = `?defer=1&hostile=${hostile}&fonts=${fonts}${load === 'param' ? '&model=/test_model2.lox' : ''}${flag('mode', '') ? `&mode=${flag('mode', '')}` : ''}`
await page.goto(`${base}/spike/shadow.html${query}`)
await page.waitForFunction(() => window.__spike && window.__mountAll)
await page.evaluate(() => { document.getElementById('host-text').scrollTop = 150 })
await sleep(500)
// taken again here because the fonts may have arrived since the page's own first reading
const before = await page.evaluate(() => (window.__before = window.__spike.snapshot()))
await picture('before-mount', { fullPage: true })

await step('mount', async () => {
  await page.evaluate(() => window.__mountAll())
  await sleep(load === 'param' ? 500 : 3000)
  return { ok: true }
})

if (load === 'button') {
  await step('welcome', async () => {
    const out = await page.evaluate(() => {
      const h = window.__h
      const root = h.rootRect(0)
      return {
        hostDiff: h.hostDiff(window.__before, window.__spike.snapshot()),
        root: [root.left, root.top, root.width, root.height].map(Math.round),
        app: h.box(0, '.app'), welcome: h.box(0, '.welcome'), bgCanvas: h.box(0, '.bg-canvas'),
        firstDemo: h.box(0, '.btn-demo'),
        fixed: h.fixed(0),
        icons: h.icons(0), fontFaces: h.fontFaces(),
        vars: ['--cv-bg', '--cv-text', '--cv-primary'].map(n => `${n}=${getComputedStyle(h.q(0, '.app') || h.scope(0).firstElementChild).getPropertyValue(n)}`),
        rootFont: getComputedStyle(window.__spike.instances[0].root).fontFamily,
        hostTextScroll: document.getElementById('host-text').scrollTop,
      }
    })
    fs.writeFileSync(`${outDir}/tree-welcome.json`, JSON.stringify(await page.evaluate(() => window.__h.tree(0))))
    await picture('welcome', { fullPage: true })
    return out
  })
  await step('welcome-help-modal', async () => {
    const how = await press(host(A).getByRole('button', { name: /User Guide/ }), 'help')
    await sleep(800)
    const out = await page.evaluate(() => ({ fixed: window.__h.fixed(0).filter(f => f.visible), overlay: window.__h.box(0, '.share-overlay') }))
    await picture('welcome-help-modal', { fullPage: true })
    // the modal closes on Escape or on its close control
    await page.keyboard.press('Escape')
    await sleep(400)
    let closed = await page.evaluate(() => !window.__h.q(0, '.share-overlay'))
    if (!closed) {
      await page.evaluate(() => window.__h.q(0, '.share-overlay').click())
      await sleep(500)
      closed = await page.evaluate(() => !window.__h.q(0, '.share-overlay')) ? 'by a press on its backdrop, not by Escape' : false
    }
    return { how, ...out, closed }
  })
  await step('load-by-button', async () => {
    const a = await press(host(A).locator('.btn-demo').nth(1), 'A demo')
    await sleep(1500)
    const bStill = await page.evaluate(() => ({ bWelcome: !!window.__h.q(1, '.welcome'), bCanvas: !!window.__h.q(1, '#main-cave-canvas') }))
    return { a, afterAOnly: bStill }
  })
}

await step('loaded', async () => {
  await page.waitForFunction(() => window.__h.targets(0)?.name, null, { timeout: 180000 })
  await sleep(4000)
  const out = await page.evaluate(() => {
    const h = window.__h
    const canvas = h.q(0, '#main-cave-canvas canvas')
    const root = h.rootRect(0)
    return {
      hostDiff: h.hostDiff(window.__before, window.__spike.snapshot()),
      root: [root.left, root.top, root.width, root.height].map(Math.round),
      shell: h.box(0, '.viewer-shell'), topbar: h.box(0, '.topbar'), sidebar: h.box(0, '.navigation-sidebar'),
      canvas: h.box(0, '#main-cave-canvas canvas'), canvasBuffer: [canvas.width, canvas.height],
      canvasCss: [getComputedStyle(canvas).width, getComputedStyle(canvas).height],
      fixed: h.fixed(0),
      icons: h.icons(0), fontFaces: h.fontFaces(),
      vars: ['--cv-bg', '--cv-text', '--cv-primary'].map(n => `${n}=${getComputedStyle(h.q(0, '.viewer-shell')).getPropertyValue(n)}`),
      buttons: h.buttons(0), inputs: h.inputs(0),
      docCanvasCount: document.querySelectorAll('canvas').length,
      docFindsCanvasById: !!document.querySelector('#main-cave-canvas canvas'),
      htmlLang: document.documentElement.lang,
      bLoaded: !!h.q(1, '#main-cave-canvas canvas'),
    }
  })
  fs.writeFileSync(`${outDir}/tree-viewer.json`, JSON.stringify(await page.evaluate(() => window.__h.tree(0))))
  await picture('a-loaded', { fullPage: true })
  await host(A).screenshot({ path: `${outDir}/a-loaded-host.png`, timeout: 40000 }).catch(() => {})
  return out
})
if (flag('stop', '') === 'loaded') {
  save()
  await browser.close()
  console.log('stopped after loading', outDir)
  process.exit(0)
}

// ---- pointer picking, page not scrolled --------------------------------------------------------
await step('pick-a', async () => {
  const t = await targets(A)
  const before = await state(A)
  await page.mouse.click(t.station.x, t.station.y)
  await sleep(1200)
  const after = await state(A)
  const card = await page.evaluate(() => ({ box: window.__h.box(0, '.station-detail-card'), text: (window.__h.q(0, '.station-detail-card')?.textContent || '').slice(0, 60) }))
  await picture('a-picked')
  return { clickedAt: t.station, expected: t.qualified, cardBefore: before.card, cardAfter: after.card, card, cardInB: (await state(B))?.card ?? null }
})

// ---- orbit drag --------------------------------------------------------------------------------
await step('orbit-a', async () => {
  const t = await targets(A)
  const before = await state(A)
  const [x, y, w, h] = t.canvas
  // right of the station card, which covers the canvas's left part
  await page.mouse.move(x + w * 0.72, y + h * 0.3)
  await page.mouse.down()
  await page.mouse.move(x + w * 0.72 + 90, y + h * 0.3 + 10, { steps: 6 })
  await page.mouse.up()
  await sleep(1500)
  const after = await state(A)
  // back to the default view, so the steps below start from a known camera
  await press(tool(A, 'Fit view').first(), 'fit')
  await sleep(3000)
  return { dirBefore: before.dir, dirAfter: after.dir, moved: JSON.stringify(before.dir) !== JSON.stringify(after.dir), bDir: (await state(B))?.dir ?? null }
})

// ---- labels drawn over the canvas (drei Html) -------------------------------------------------
const labelCheck = i => page.evaluate(i => {
  const h = window.__h, t = h.targets(i), scope = h.scope(i)
  const wrap = scope.querySelector('#main-cave-canvas')
  const spans = Array.from(wrap.querySelectorAll('span')).filter(s => !s.closest('button'))
  const byName = new Map(t.labels.map(l => [l.name.split('@')[0].split('.').pop(), l.at]))
  const rows = []
  for (const span of spans) {
    const at = byName.get(span.textContent.trim())
    if (!at) continue
    // drei puts the label's outer element at the projected point; the text sits at its top-left corner
    let outer = span
    while (outer.parentElement && outer.parentElement !== wrap && !(outer.style.transform || '').includes('translate3d')) outer = outer.parentElement
    const r = outer.getBoundingClientRect()
    rows.push({ name: span.textContent.trim(), dx: Math.round((r.left - at.x) * 10) / 10, dy: Math.round((r.top - at.y) * 10) / 10 })
  }
  const first = spans[0]
  let top = first
  while (top && top.parentElement && top.parentElement !== wrap) top = top.parentElement
  return {
    labelsFound: rows.length,
    maxOffset: rows.reduce((m, r) => Math.max(m, Math.abs(r.dx), Math.abs(r.dy)), 0),
    sample: rows.slice(0, 4),
    attachedInsideCanvasWrapper: !!first && wrap.contains(first),
    inShadowTree: !!first && first.getRootNode() !== document,
    labelNodesUnderBody: document.querySelectorAll('body > div:not([id])').length,
    scroll: [window.scrollX, window.scrollY],
  }
}, i)

await step('labels-a', async () => {
  const how = await press(tool(A, /^Station labels:/, false), 'labels')
  await sleep(2500)
  const unscrolled = await labelCheck(A)
  await picture('a-labels')
  await page.evaluate(() => window.scrollTo(0, 170))
  await sleep(1200)
  const scrolled = await labelCheck(A)
  await picture('a-labels-scrolled')
  return { how, unscrolled, scrolled }
})

// ---- measurement markers (drei Html, centred) and picking while the page is scrolled ----------
await step('measure-a-scrolled', async () => {
  const how = [await press(tool(A, 'Splay rays and points'), 'splays'), await press(tool(A, /^Measurement:/, false), 'measure')]
  await sleep(1500)
  const t = await targets(A)
  await page.mouse.click(t.station.x, t.station.y)
  await sleep(600)
  if (t.splay) await page.mouse.click(t.splay.x, t.splay.y)
  await sleep(1500)
  const out = await page.evaluate(t => {
    const h = window.__h, wrap = h.q(0, '#main-cave-canvas')
    const marker = label => Array.from(wrap.querySelectorAll('span')).find(s => s.textContent === label)
    const off = (label, p) => {
      const m = marker(label)
      if (!m || !p) return null
      const r = m.getBoundingClientRect()
      return [Math.round((r.left + r.width / 2 - p.x) * 10) / 10, Math.round((r.top + r.height / 2 - p.y) * 10) / 10]
    }
    return {
      panelText: (h.q(0, '.measurement-panel')?.textContent || '').replace(/\s+/g, ' ').slice(0, 120),
      panelBox: h.box(0, '.measurement-panel'),
      markerA: off('A', t.station), markerB: off('B', t.splay), scroll: [window.scrollX, window.scrollY],
    }
  }, t)
  await picture('a-measure-scrolled')
  await page.keyboard.press('Escape')
  await sleep(700)
  out.panelAfterEscape = (await state(A)).panel
  // put the splays back as they were, and labels off, so later pictures are quiet
  await press(tool(A, 'Splay rays and points'), 'splays')
  return { how, ...out }
})

// ---- the second instance, lower on the page ---------------------------------------------------
if (load === 'button') {
  await step('load-b', async () => {
    await page.evaluate(() => document.getElementById('viewer-b').scrollIntoView({ block: 'center' }))
    await sleep(500)
    const how = await press(host(B).locator('.btn-demo').nth(1), 'B demo')
    await page.waitForFunction(() => window.__h.targets(1)?.name, null, { timeout: 180000 })
    await sleep(4000)
    return { how }
  })
}
await step('pick-b', async () => {
  await page.evaluate(() => document.getElementById('viewer-b').scrollIntoView({ block: 'center' }))
  await sleep(1000)
  const aBefore = await state(A)
  const t = await targets(B)
  await page.mouse.click(t.station.x, t.station.y)
  await sleep(1200)
  const b = await state(B), a = await state(A)
  const card = await page.evaluate(() => window.__h.box(1, '.station-detail-card'))
  await picture('b-picked')
  return { scroll: await page.evaluate(() => [window.scrollX, window.scrollY]), clickedAt: t.station, expected: t.qualified, cardInB: b.card, cardBoxInB: card, cardInA: a.card, cardInAUnchanged: a.card === aBefore.card }
})

// ---- keyboard ----------------------------------------------------------------------------------
const both = async () => ({ a: await state(A), b: await state(B) })
const keyEffect = async key => {
  const before = await both()
  await page.keyboard.press(key)
  await sleep(2200)
  const after = await both()
  const changed = (x, y) => Object.keys(x).filter(k => JSON.stringify(x[k]) !== JSON.stringify(y[k]) && k !== 'pos')
  return { a: changed(before.a, after.a), b: changed(before.b, after.b) }
}
await step('keys-focus-on-host-page', async () => {
  await page.locator('#host-title').click()
  const out = { activeElement: await page.evaluate(() => document.activeElement?.tagName) }
  for (const key of ['o', 'o', 'h', 'h', 'c', 'c', '1', '2', '3', '4']) out[`${key}${out[key] ? '(again)' : ''}`] = await keyEffect(key)
  return out
})
await step('keys-focus-inside-a', async () => {
  // focus a control of A without changing anything: the active language button
  await host(A).locator('.viewer-lang-btn.active').focus()
  const out = { activeElement: await page.evaluate(() => `${document.activeElement?.tagName}#${document.activeElement?.id}`), shadowActive: await page.evaluate(() => window.__h.scope(0).activeElement?.className ?? null) }
  for (const key of ['o', 'o', '1', '4']) out[`${key}${out[key] ? '(again)' : ''}`] = await keyEffect(key)
  return out
})
await step('keys-after-canvas-click', async () => {
  // a press on an empty corner of each canvas in turn, then a key
  const out = {}
  for (const [i, id] of [[A, 'viewer-a'], [B, 'viewer-b']]) {
    await page.evaluate(id => document.getElementById(id).scrollIntoView({ block: 'center' }), id)
    await sleep(500)
    const t = await targets(i)
    const [x, y, w, h] = t.canvas
    await page.mouse.click(x + 14, y + h - 14)
    await sleep(500)
    out[`${id} focus`] = await page.evaluate(i => ({ document: `${document.activeElement?.tagName}#${document.activeElement?.id}`, inside: window.__h.scope(i).activeElement ? `${window.__h.scope(i).activeElement.tagName}.${window.__h.scope(i).activeElement.className}` : null }), i)
    out[`${id} o`] = await keyEffect('o')
    out[`${id} o(again)`] = await keyEffect('o')
  }
  return out
})
await step('keys-typing-in-host-input', async () => {
  await page.locator('#host-input').focus()
  const effect = await keyEffect('o')
  const effect1 = await keyEffect('1')
  const value = await page.locator('#host-input').inputValue()
  await keyEffect('4')
  return { o: effect, one: effect1, value }
})
await step('keys-typing-in-viewer-input', async () => {
  // the share dialog has text and number fields
  await page.evaluate(() => document.getElementById('viewer-a').scrollIntoView({ block: 'center' }))
  const opened = await page.evaluate(() => {
    const button = window.__h.all(0, 'button').find(b => /Share as iframe/i.test(b.title + b.textContent))
    button?.click()
    return !!button
  })
  await sleep(1200)
  const out = { opened, overlay: await page.evaluate(() => window.__h.box(0, '.share-overlay')), dialog: await page.evaluate(() => window.__h.box(0, '.share-overlay > div')) }
  await picture('a-share-dialog')
  const found = await page.evaluate(() => {
    const el = window.__h.all(0, '.share-overlay input').find(e => ['text', 'number'].includes(e.type) && !e.readOnly && e.getClientRects().length > 0)
    if (!el) return null
    el.setAttribute('data-spike-input', '1')
    return { type: el.type, value: el.value }
  })
  out.found = found
  if (found) {
    const input = host(A).locator('[data-spike-input]')
    await input.click()
    out.activeElement = await page.evaluate(() => `${document.activeElement?.tagName}#${document.activeElement?.id}`)
    out.shadowActive = await page.evaluate(() => window.__h.scope(0).activeElement?.tagName ?? null)
    await page.keyboard.press('End')
    out.o = await keyEffect('o')
    out.one = await keyEffect('1')
    out.h = await keyEffect('h')
    out.valueAfter = await input.inputValue()
    out.typed = out.valueAfter !== found.value
  }
  await page.evaluate(() => window.__h.q(0, '.share-close-btn')?.click())
  await sleep(500)
  out.closed = await page.evaluate(() => !window.__h.q(0, '.share-overlay'))
  return out
})

// ---- overlays ----------------------------------------------------------------------------------
await step('overlay-surface-menu', async () => {
  await page.evaluate(() => document.getElementById('viewer-a').scrollIntoView({ block: 'center' }))
  await sleep(500)
  const disabled = await tool(A, 'Add image to surface').isDisabled().catch(() => null)
  const how = `${await press(tool(A, 'Add image to surface'), 'surface menu')}${disabled ? ' (the control is disabled)' : ''}`
  await sleep(800)
  const out = await page.evaluate(() => {
    const h = window.__h, d = h.q(0, 'dialog.viewer-surface-menu')
    const root = h.rootRect(0), r = d.getBoundingClientRect()
    return {
      open: d.open, modal: d.matches(':modal'), box: h.box(0, 'dialog.viewer-surface-menu'), display: getComputedStyle(d).display,
      insideRoot: r.left >= root.left && r.right <= root.right && r.top >= root.top && r.bottom <= root.bottom,
      distanceFromViewportRight: Math.round(window.innerWidth - r.right), distanceFromRootRight: Math.round(root.right - r.right),
      top: Math.round(r.top), rootTop: Math.round(root.top),
    }
  })
  await picture('a-surface-menu')
  // is the host page still usable while the viewer's menu is open?
  out.hostClick = await page.evaluate(() => new Promise(resolve => {
    const b = document.getElementById('host-para-a')
    const r = b.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + r.width - 20, r.top + r.height / 2)
    resolve(hit ? `${hit.tagName}#${hit.id}` : null)
  }))
  try { await page.locator('#host-title').click({ timeout: 2500 }); out.hostTitleClick = 'reached' } catch (e) { out.hostTitleClick = `blocked: ${String(e.message).split('\n').find(l => /intercept|inert|not/.test(l))?.trim().slice(0, 120) || 'timeout'}` }
  await sleep(300)
  out.stillOpenAfterHostClick = await page.evaluate(() => window.__h.q(0, 'dialog.viewer-surface-menu').open)
  await page.keyboard.press('Escape')
  await sleep(300)
  out.openAfterEscape = await page.evaluate(() => window.__h.q(0, 'dialog.viewer-surface-menu').open)
  if (out.openAfterEscape) await page.evaluate(() => window.__h.q(0, 'dialog.viewer-surface-menu').close())
  return { how, ...out }
})

await step('overlay-surface-menu-as-modal', async () => {
  // what the unchanged application does: showModal() puts the menu in the browser's top layer
  await page.evaluate(() => window.__h.q(0, 'dialog.viewer-surface-menu').showModal())
  await sleep(600)
  const out = await page.evaluate(() => {
    const h = window.__h, d = h.q(0, 'dialog.viewer-surface-menu')
    const root = h.rootRect(0), r = d.getBoundingClientRect()
    return {
      modal: d.matches(':modal'), box: h.box(0, 'dialog.viewer-surface-menu'),
      insideRoot: r.left >= root.left && r.right <= root.right && r.top >= root.top && r.bottom <= root.bottom,
      distanceFromViewportRight: Math.round(window.innerWidth - r.right), distanceFromRootRight: Math.round(root.right - r.right),
      top: Math.round(r.top), rootTop: Math.round(root.top),
    }
  })
  await picture('a-surface-menu-as-modal')
  try { await page.locator('#host-title').click({ timeout: 2500 }); out.hostTitleClick = 'reached' } catch (e) { out.hostTitleClick = `blocked: ${String(e.message).split('\n').find(l => /intercept|inert|subtree/.test(l))?.trim().slice(0, 140) || 'timeout'}` }
  await page.evaluate(() => window.__h.q(0, 'dialog.viewer-surface-menu').close())
  return out
})

await step('overlay-help-and-fixed-list', async () => {
  // the sidebar's last category holds the help control
  const cats = host(A).locator('.nav-category')
  const how = [await press(cats.last(), 'system category')]
  await sleep(600)
  how.push(await press(host(A).getByRole('button', { name: 'Controls', exact: true }), 'help'))
  await sleep(900)
  const out = await page.evaluate(() => ({ overlay: window.__h.box(0, '.share-overlay'), fixedVisible: window.__h.fixed(0).filter(f => f.visible) }))
  await picture('a-help-modal', { fullPage: true })
  // does it cover anything outside the viewer's box?
  out.hitOutside = await page.evaluate(() => {
    const r = document.getElementById('host-para-a').getBoundingClientRect()
    const hit = document.elementFromPoint(r.right - 30, r.top + r.height / 2)
    return hit ? `${hit.tagName}#${hit.id}` : null
  })
  await page.evaluate(() => { const o = window.__h.q(0, '.share-overlay'); if (o) (Array.from(o.querySelectorAll('button')).find(b => /✕|×|Close/i.test(b.textContent)) || o).click() })
  await sleep(500)
  out.closed = await page.evaluate(() => !window.__h.q(0, '.share-overlay'))
  if (!out.closed) { await page.keyboard.press('Escape'); await sleep(300); out.closedByEscape = await page.evaluate(() => !window.__h.q(0, '.share-overlay')) }
  return { how, ...out }
})

// ---- two instances -----------------------------------------------------------------------------
await step('two-view-button', async () => {
  const before = await both()
  const how = await press(tool(A, /^Plan view/, false), 'plan view in A')
  await sleep(2500)
  const after = await both()
  await picture('after-plan-in-a', { fullPage: true })
  return { how, aDir: [before.a.dir, after.a.dir], bDir: [before.b.dir, after.b.dir], bProjection: [before.b.projection, after.b.projection], bFollowed: JSON.stringify(before.b.dir) !== JSON.stringify(after.b.dir) }
})
await step('two-theme-and-language', async () => {
  const before = await both()
  const themeButton = name => host(A).locator('button', { hasText: new RegExp(`^${name}$`) }).first()
  const how = [`light theme in A: ${await themeButton('LIGHT').evaluate(el => { el.click(); return 'scripted click' }, null, { timeout: 15000 }).catch(e => 'missing ' + String(e.message).slice(0, 60))}`]
  await sleep(1200)
  const mid = await both()
  await picture('a-light-theme', { fullPage: true })
  how.push(await press(host(A).locator('.viewer-lang-btn', { hasText: 'DE' }), 'German in A'))
  await sleep(800)
  const after = await both()
  const lang = await page.evaluate(() => ({ html: document.documentElement.lang, stored: localStorage.getItem('cv-language') }))
  await press(host(A).locator('.viewer-lang-btn', { hasText: 'EN' }), 'English in A')
  await themeButton('PRECISION').evaluate(el => el.click(), null, { timeout: 15000 }).catch(() => {})
  await sleep(600)
  return { how, theme: { a: [before.a.theme, mid.a.theme], b: [before.b.theme, mid.b.theme] }, language: { a: after.a.langPressed, b: after.b.langPressed, ...lang } }
})
await step('two-screenshot-export', async () => {
  downloads.length = 0
  const how = await press(tool(A, 'Export PNG screenshot'), 'export')
  await sleep(4000)
  return { how, downloads: [...downloads] }
})

// ---- focus and other odds ----------------------------------------------------------------------
await step('misc-colour-picker', async () => {
  // a colour control of the sidebar: open it and choose the first swatch with a real pointer click
  const cats = host(A).locator('.nav-category')
  const count = await cats.count()
  let trigger = null
  for (let c = 0; c < count && !trigger; c++) {
    await press(cats.nth(c), `category ${c}`)
    await sleep(400)
    const candidate = host(A).locator('button[aria-expanded][title="Change color"]:visible').first()
    if (await candidate.count()) { trigger = candidate; break }
    const details = host(A).locator('button:visible', { hasText: /^Details/ })
    for (let d = 0; d < Math.min(await details.count(), 5) && !trigger; d++) {
      await details.nth(d).click({ timeout: 4000 }).catch(() => {})
      await sleep(300)
      if (await candidate.count()) trigger = candidate
    }
  }
  if (!trigger) return { found: false }
  const colour = () => trigger.evaluate(el => getComputedStyle(el).backgroundColor)
  const before = await colour()
  await trigger.click()
  await sleep(400)
  const swatch = host(A).locator('button[aria-label="#ef4444"]:visible').first()
  const opened = await swatch.count() > 0
  let clicked = 'not tried'
  if (opened) {
    const box = await swatch.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await sleep(250)
    const stillOpenAfterMouseDown = await swatch.count() > 0
    await page.mouse.up()
    await sleep(500)
    clicked = { stillOpenAfterMouseDown }
  }
  const after = await colour()
  await picture('a-colour-picker')
  return { found: true, opened, clicked, before, after, changed: before !== after }
})
await step('misc-fullscreen', async () => {
  const how = await press(tool(A, 'Fullscreen').first(), 'fullscreen')
  await sleep(1200)
  const out = await page.evaluate(() => ({ element: document.fullscreenElement ? `${document.fullscreenElement.tagName}#${document.fullscreenElement.id}` : null, shadowFullscreen: window.__h.scope(0).fullscreenElement?.tagName ?? null }))
  if (out.element) { await picture('fullscreen'); await page.evaluate(() => document.exitFullscreen().catch(() => {})); await sleep(800) }
  return { how, ...out }
})

await step('final-host-diff', async () => {
  await page.evaluate(() => { window.scrollTo(0, 0) })
  await sleep(800)
  const out = await page.evaluate(() => ({ hostDiff: window.__h.hostDiff(window.__before, window.__spike.snapshot()), hostTextScroll: document.getElementById('host-text').scrollTop, a: window.__h.state(0), b: window.__h.state(1), rootScrolled: window.__spike.instances.map(i => [i.root.scrollLeft, i.root.scrollTop]) }))
  await picture('final', { fullPage: true })
  return out
})

save()
await browser.close()
console.log('done', outDir)
