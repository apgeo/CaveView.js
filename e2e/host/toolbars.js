// A page to look at: three compact viewers of one model at three widths, to compare the small strip
// with the slim toolbar. Served by the development server (/e2e/host/toolbars.html); nothing here is
// a test.
const library = await import('/src/library/index.ts')
const params = new URLSearchParams(location.search)
const model = params.get('model') ?? '/test_model2.lox'
const language = params.get('lang') ?? 'en'
const theme = params.get('theme') ?? 'dark'
for (const [id, value] of [['model', model], ['lang', language], ['theme', theme]]) document.getElementById(id).value = value
document.getElementById('reload').addEventListener('click', () => {
  const next = new URLSearchParams({ model: document.getElementById('model').value, lang: document.getElementById('lang').value, theme: document.getElementById('theme').value })
  location.search = next.toString()
})
const bytes = await (await fetch(model)).arrayBuffer()
for (const id of ['v-wide', 'v-pane', 'v-phone']) {
  const viewer = library.mount(document.getElementById(id), { chrome: 'compact', language, theme, fullscreen: 'self' })
  await viewer.whenReady()
  await viewer.open({ name: model.split('/').pop(), bytes: bytes.slice(0) })
}
