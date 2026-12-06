import inter from './InterVariable.woff2?url'
import mono from './JetBrainsMono.woff2?url'
import symbols from './MaterialSymbolsOutlined-subset.woff2?url'
import { rebaseBuiltFile } from '@shared/utils/instanceRoot'

// The application's font faces for an instance mounted in a host page. A face declared inside a
// shadow root is ignored, so the faces belong to the document; they are added to it as objects
// rather than by a stylesheet, so that nothing is put in the host page's head and the faces can be
// taken away again with the last instance that used them. The application as the page declares the
// same faces in fonts.css.
export const FONT_FACES = [
  { family: 'LochViewer Inter', file: inter, weight: '100 900', display: 'swap' },
  { family: 'LochViewer JetBrains Mono', file: mono, weight: '100 800', display: 'swap' },
  // An icon drawn before its font arrives would show its name as a word, so the text waits for it.
  { family: 'LochViewer Material Symbols', file: symbols, weight: '100 700', display: 'block' },
] as const

const inUse = new Map<string, { faces: FontFace[]; users: number }>()

/**
 * Makes the faces available to the document for as long as the caller needs them; the answer says
 * the caller is done. `assetBase` is the folder an instance fetches the viewer's files from, where
 * that is not the folder of the viewer's own script.
 */
export function holdDocumentFonts(assetBase?: string): () => void {
  if (typeof FontFace === 'undefined' || !document.fonts) return () => {}
  const key = assetBase ?? ''
  let entry = inUse.get(key)
  if (!entry) {
    const faces = FONT_FACES.map(face => new FontFace(
      face.family,
      `url(${JSON.stringify(new URL(rebaseBuiltFile(assetBase, face.file), document.baseURI).href)}) format('woff2')`,
      { style: 'normal', weight: face.weight, display: face.display },
    ))
    for (const face of faces) document.fonts.add(face)
    entry = { faces, users: 0 }
    inUse.set(key, entry)
  }
  const held = entry
  held.users++
  let done = false
  return () => {
    if (done) return
    done = true
    if (--held.users > 0) return
    for (const face of held.faces) document.fonts.delete(face)
    inUse.delete(key)
  }
}
