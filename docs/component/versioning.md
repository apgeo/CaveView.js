# Versions, releases and the About panel

## Release names

A release of the library is named `v<upstream version>-slx.<n>`, for example `v2.5.19-slx.12`:

- `2.5.19` is the upstream LochViewer release the fork is based on (the `version` in `package.json`, which the
  fork does not change);
- `slx.<n>` counts the fork's own releases, and only goes up. It does not start again when the fork takes in a
  newer upstream release: `v2.5.15-slx.11` was the last release on upstream 2.5.15, and the fork's move to
  upstream 2.5.19 was released as `v2.5.19-slx.12`.

Each release is a git tag of that name on the commit its library folder was built from, and the folder's
`CHANGELOG.md` names that commit.

## fork.json

The repository's root holds `fork.json`, the facts about the fork that git alone does not state reliably:

```json
{
  "release": "v2.5.19-slx.12",
  "repository": "github.com/apgeo/CaveView.js",
  "branch": "modernized/component",
  "upstream": {
    "name": "LochViewer",
    "repository": "github.com/dankez/CaveView.js",
    "branch": "main",
    "version": "2.5.19",
    "commit": "9e976644",
    "date": "2026-12-07"
  },
  "origin": { "name": "CaveView.js", "repository": "github.com/aardgoose/CaveView.js" }
}
```

- `release` is changed in the commit that makes a release.
- `upstream` is changed in the commit that takes in a newer upstream release: the upstream commit merged and the
  day it was made, and the version it carries. `upstream.version` and `package.json`'s `version` must agree (a
  unit test checks that `release` starts with `v<package version>-slx.`).
- Addresses are written without a scheme. None of them is ever requested; the library check would refuse a
  build that named an address with one.

## What a viewer says about itself

Two more facts are taken from git when a build is made: the short commit the build was made from, and the day
that commit was made, which is when the fork was last updated. A build made outside a git checkout has neither.

A host reads all of it from the `ready` answer (and `getCapabilities()`), in `build`, when the capability list
has `build`:

```js
const info = await viewer.whenReady()
if (info.capabilities.includes('build')) {
  const b = info.build
  // b.release      'v2.5.19-slx.12'
  // b.version      '2.5.19'
  // b.commit       'dff8826b' or null       b.commitDate  '2026-12-10' or null
  // b.repository   'github.com/apgeo/CaveView.js'   b.branch  'modernized/component'
  // b.upstream     { name, repository, branch, version, commit, date }
  // b.origin       { name, repository }
}
```

`info.version` stays what it was: `2.5.19+<commit>`, a text for a log line, never for a decision. Decide by
capabilities, never by a version.

## The About panel

The viewer shows the same to the reader:

- **compact**: the strip's ⓘ control, "About this viewer" (`about` in `compactControls`), opens a small panel
  over the viewer. A host that lists its own controls includes `about` to offer it, and leaves it out to
  not.
- **full**: *Settings & help → About this viewer* opens it in a window over the interface.
- **none**: nothing; a host shows `ready.build` in its own words if it wants to.

The panel's first line is the name, version and release (`LochViewer 2.5.19 · release slx.12`). "Version details"
shows:

| Line | From |
|---|---|
| Release | `release` |
| Fork updated | `commitDate` and `commit` |
| This fork | `repository` and `branch` |
| Based on | `upstream`: name, version, repository, branch, and the commit with its day |
| Grew out of | `origin` |

The addresses are shown as text, not as links: a viewer inside a host's page, a desktop application's view or a
phone's web view leaves navigating elsewhere to the reader. The panel is translated into every catalogue
language and follows `setLanguage`.
