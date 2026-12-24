// Builds the library: the viewer as a module a host page imports, with the files it fetches by
// itself and its type declarations, into one folder that can be served from anywhere.
//
//   node scripts/build-library.mjs [--out <folder>] [--allow-unsplit]      (default: dist-library)
//
// A build that is published is made from a clean clone with its own `npm ci`: through a linked
// `node_modules` the vendor chunks are not split off. scripts/check-library.mjs is run at the end
// and fails the build when the folder holds something a host must not get.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outFlag = process.argv.indexOf('--out')
const out = path.resolve(outFlag > 0 ? process.argv[outFlag + 1] : path.join(root, 'dist-library'))

function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

// 1. The script, its chunks, the workers and the fonts.
run(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--config', 'vite.library.config.ts', '--outDir', out, '--emptyOutDir'])

// 2. The one published file the viewer draws with, and the licences of what the folder holds.
fs.copyFileSync(path.join(root, 'public', 'assets', 'cave_limestone.webp'), path.join(out, 'assets', 'cave_limestone.webp'))
fs.mkdirSync(path.join(out, 'licenses'), { recursive: true })
fs.copyFileSync(path.join(root, 'LICENSE'), path.join(out, 'licenses', 'LICENSE-LochViewer.txt'))
for (const name of fs.readdirSync(path.join(root, 'src', 'shared', 'fonts'))) {
  if (name.startsWith('LICENSE-')) fs.copyFileSync(path.join(root, 'src', 'shared', 'fonts', name), path.join(out, 'licenses', name))
}
// A bundled package under the Apache License (the LERC decoder inside geotiff) ships no copy of the
// licence, which the licence asks to travel with the code; the standard text is kept in the repository.
fs.copyFileSync(path.join(root, 'scripts', 'licenses', 'LICENSE-Apache-2.0.txt'), path.join(out, 'licenses', 'LICENSE-Apache-2.0.txt'))

// 3. The declarations of the public surface, as one file beside the script. They are written from
//    the two source files that make up that surface, without their imports: the first imports
//    nothing, and the second only names types of the first.
function declarations(file) {
  const source = fs.readFileSync(path.join(root, file), 'utf8')
  const result = ts.transpileDeclaration(source, {
    fileName: file,
    compilerOptions: { declaration: true, emitDeclarationOnly: true, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, removeComments: false },
  })
  const problems = (result.diagnostics ?? []).map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n'))
  if (problems.length) {
    console.error(`${file}: its declarations cannot be written without its types being stated:\n  ${problems.join('\n  ')}`)
    process.exit(1)
  }
  return result.outputText
}
const api = declarations('src/library/api.ts')
const mountLines = declarations('src/library/mount.ts').split('\n')
  .filter(line => !/^import\s/.test(line) && !/^export \{\};?$/.test(line) && !/^\/\/# sourceMappingURL/.test(line))
const mount = mountLines.join('\n').trim()
if (!/^(\/\*\*[\s\S]*?\*\/\s*)?export declare function mount\(el: HTMLElement, options\?: MountOptions\): Controller;$/.test(mount)) {
  console.error(`src/library/mount.ts: expected to declare exactly the mount function, got:\n${mount}`)
  process.exit(1)
}
fs.writeFileSync(path.join(out, 'lochviewer.d.ts'), `${api.replace(/\/\/# sourceMappingURL.*\n?/g, '').trimEnd()}\n\n${mount}\n`)

// 4. What the folder must and must not hold.
run(process.execPath, [path.join(root, 'scripts', 'check-library.mjs'), out, ...(process.argv.includes('--allow-unsplit') ? ['--allow-unsplit'] : [])])
