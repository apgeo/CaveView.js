// Compares two records of an instance's elements (boxes and computed styles), written by
// probe.mjs from two page loads — one under the hostile stylesheet, one without it.
// Usage: node spike/compare-trees.mjs <with.json> <without.json>
import fs from 'fs'
const [a, b] = process.argv.slice(2).map(f => JSON.parse(fs.readFileSync(f, 'utf8')))
// Positions that move by themselves between two loads (animated or camera-driven) are not styling.
const ignore = new Set(['transform', 'transform-origin', 'perspective-origin', 'opacity', 'width', 'height', 'inline-size', 'block-size', 'left', 'top', 'right', 'bottom', 'inset-inline-start', 'inset-inline-end', 'inset-block-start', 'inset-block-end', 'stroke-dashoffset', 'd', 'z-index'])
console.log(`elements: ${a.length} with, ${b.length} without`)
const n = Math.min(a.length, b.length)
let structure = 0, boxes = 0, styled = 0
const props = new Map(), samples = []
for (let i = 0; i < n; i++) {
  if (a[i].el !== b[i].el) { structure++; continue }
  if (JSON.stringify(a[i].rel) !== JSON.stringify(b[i].rel)) boxes++
  const changed = Object.keys(a[i].style).filter(k => !ignore.has(k) && a[i].style[k] !== b[i].style[k])
  if (changed.length) {
    styled++
    for (const k of changed) props.set(k, (props.get(k) || 0) + 1)
    if (samples.length < 6) samples.push(`${a[i].el}: ${changed.slice(0, 4).map(k => `${k}: "${a[i].style[k].slice(0, 30)}" vs "${b[i].style[k].slice(0, 30)}"`).join('; ')}`)
  }
}
console.log(`same position, different element: ${structure}`)
console.log(`elements whose box differs: ${boxes}`)
console.log(`elements whose computed style differs (outside moving properties): ${styled}`)
console.log('properties:', [...props.entries()].sort((x, y) => y[1] - x[1]).slice(0, 15).map(([k, v]) => `${k} x${v}`).join(', ') || 'none')
for (const s of samples) console.log('  ', s)
