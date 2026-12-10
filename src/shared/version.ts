import packageJson from '../../package.json'
import fork from '../../fork.json'
import type { BuildInfo } from '../library/api'

// Which viewer this is: the release of this fork it was built from, the commit and the day of that
// commit, and the upstream release the fork is based on. Read from the package, from `fork.json`
// (changed when a release is made and when the fork takes in a newer upstream release) and from
// git when the build is made. Nothing here is ever fetched: a viewer knows only what it was built
// with.

export type { BuildInfo }

const GIT_COMMIT = typeof __GIT_COMMIT__ !== 'undefined' && __GIT_COMMIT__ !== 'dev' ? __GIT_COMMIT__ : ''
const GIT_COMMIT_DATE = typeof __GIT_COMMIT_DATE__ !== 'undefined' ? __GIT_COMMIT_DATE__ : ''

export const BUILD_INFO: BuildInfo = Object.freeze({
  release: fork.release,
  version: packageJson.version,
  commit: GIT_COMMIT || null,
  commitDate: GIT_COMMIT && GIT_COMMIT_DATE ? GIT_COMMIT_DATE : null,
  repository: fork.repository,
  branch: fork.branch,
  upstream: Object.freeze({ ...fork.upstream }),
  origin: Object.freeze({ ...fork.origin }),
})

/** The release's own part of its name, as `slx.10`; the whole name where it has none. */
export function releaseTag(release: string): string {
  const match = /-(slx\.\d+)$/.exec(release)
  return match ? match[1] : release
}
