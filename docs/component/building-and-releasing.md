# Building and releasing

## Scripts

| Command | Does |
|---|---|
| `npm run build:library` | Type-checks, then runs `scripts/build-library.mjs`: builds the library into `dist-library/` and checks it. |
| `node scripts/build-library.mjs --out <folder>` | The same build into another folder. `--allow-unsplit` lets a trial build through that was made without its own `node_modules` (see below). |
| `npm run check:library [-- <folder>]` | Runs `scripts/check-library.mjs` on a built folder (default `dist-library`). See [privacy-and-security.md](privacy-and-security.md#how-the-folder-check-proves-it). |
| `npm run build` | The standalone application, unchanged in how it is built. |
| `npm run dev` | The standalone application on the development server. |
| `npm test` | The unit tests (Vitest). |
| `npm run lint` | ESLint. |
| `npm run test:e2e` | The browser specs against the development server (Playwright). |
| `npx playwright test -c playwright.library.config.ts` | The browser specs of a built library folder. See [testing.md](testing.md#the-built-library). |

## What the library build does

`vite.library.config.ts` builds on the application's own Vite configuration and changes it in these ways:

- **The entry is `src/library/index.ts`**, which exports `mount`, `API_VERSION` and `ControllerError`. The
  viewer goes into a chunk of its own, so `lochviewer.js` holds only the exports and knows its own address;
  the files built beside it are found from there.
- **`__LV_LIBRARY__` is defined true.** The code that talks to map services, terrain services, public
  proxies and Google, the share link, the page-address options and the frame messages is switched off by
  it, and the bundler leaves it out.
- **Every address is relative** (`base: './'`), so the folder can be served from any path.
- **Nothing of `public/` goes in**: the sample models and the map proxy belong to the application. The one
  published file the viewer draws with, the wall texture, is copied in by the build script.
- **three.js keeps to itself**: a build plugin removes the lines that set and read `window.__THREE__` and
  the developer-tools global. If three's source ever reads otherwise, the build stops rather than shipping
  them.
- **No module preload links** are put into the host page's head; a part needed later is simply imported
  then.

`scripts/build-library.mjs` then:

1. runs that Vite build;
2. copies the wall texture, the viewer's MIT licence, the fonts' licences and the Apache licence text into
   the folder;
3. writes `lochviewer.d.ts` from `src/library/api.ts` and the declaration of `mount`, and stops if the
   declarations cannot be written without their types being stated;
4. runs `scripts/check-library.mjs` on the folder, and fails the build when the check fails.

A build that is published is made **from a clean clone with its own `npm ci`**. Through a linked
`node_modules` the libraries are not split into their own chunks; the check refuses such a build unless
`--allow-unsplit` is given for a build that is only tried out.

## Third-party notices

MIT, ISC and similar licences ask that a library's copyright and permission notice travel with every copy,
and a minified chunk keeps none of the comments that carried them. `scripts/third-party-notices.mjs` is a
pair of build plugins (one for the page's chunks, one for the workers, which are bundled separately) that
records every package whose code the bundler actually put into the output and writes
`licenses/THIRD-PARTY-NOTICES.txt`: each package's name, version, licence and licence text. A package that
ships no licence file is quoted from its readme's licence section. The list is generated from the build, not
kept by hand, so it cannot drift from the dependencies.

The folder's `licenses/` holds:

| File | What |
|---|---|
| `LICENSE-LochViewer.txt` | The viewer's own licence (MIT). |
| `THIRD-PARTY-NOTICES.txt` | The notices of every package compiled into the folder. |
| `LICENSE-Apache-2.0.txt` | The Apache licence text, for a bundled decoder (inside the TIFF reader) that ships no copy. |
| `LICENSE-Inter.txt`, `LICENSE-JetBrainsMono.txt`, `LICENSE-MaterialSymbols.txt` | The bundled fonts' licences. |

The packages are under MIT, ISC, CC0-1.0, Zlib, BSD-3-Clause and Apache-2.0 licences; no GPL, LGPL or MPL
code is in the folder. The animation library gsap, whose licence is not an open-source one, was replaced
by a small helper of the viewer's own, so a host under a copyleft licence can ship the folder.

The check requires both the notices file and the Apache text, and that the notices name the main
libraries (React, React DOM, scheduler, three.js, react-three-fiber, drei).

## Release names

Releases are named **`v<upstream version>-slx.<n>`**, for example `v2.5.28-slx.13`:

- `2.5.28` is the version of the upstream LochViewer the fork is based on;
- `slx.<n>` counts the fork's own releases and only goes up; it does not start again on a newer base
  (`v2.5.19-slx.12` was followed by `v2.5.28-slx.13`).

A release is a git tag of that name in `github.com/apgeo/CaveView.js`. A preview may carry a suffix
(`v2.5.15-slx.4-preview.1`); calls named as preview in its notes may still change. See
[versioning.md](versioning.md) for the version a running viewer reports.

## What a release folder holds

| Item | What |
|---|---|
| `lib/` | The built library folder, exactly as the build wrote it. A host copies it whole. |
| `lib.SHA256SUMS` | A checksum per file of `lib/`; `sha256sum -c lib.SHA256SUMS` from inside `lib/` checks a copy. |
| `CHANGELOG.md` | What is new, what a host may need to change, what is known, and the proof behind the release. |
| `ACCEPTANCE.md` | What a host page shows in its own tests before its integration counts as done. See [testing.md](testing.md#what-a-host-page-should-prove). |
| `controller-map.md` | The controller contract as of the release. |
| `reference-host.html`, `.js`, `.css` | A minimal host page: mounts a compact viewer under the strict policy, opens a sample or a chosen file, has buttons for the plan view, focus, theme, level, language, close and destroy, and logs every event. |
| `reference-full.html`, `.js` | The full viewer's window that the reference host opens from "Open the full viewer". |
| `check-reference-host.mjs` | Drives the reference host in Chromium and WebKit and checks that it works and that nothing leaves the origin. |
| `samples/` | Demo models: the fork's `test_simple.lox` and `test_model2.lox`, and upstream CaveView's `P8_Master.3d`. |

Serve a release folder over http (for example `python3 -m http.server 8000 --bind 127.0.0.1`) and open
`/reference-host.html`; module workers do not start from `file://`.

Every file in `lib/assets/` has a content hash in its name, so the whole folder changes with each release.
At `v2.5.15-slx.9` the folder held 27 files, about 4.3 MB (the wall texture alone is 1.2 MB; the JavaScript
is about 0.8 MB gzipped).
