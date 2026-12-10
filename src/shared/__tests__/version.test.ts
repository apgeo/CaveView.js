import { describe, expect, it } from 'vitest'
import packageJson from '../../../package.json'
import fork from '../../../fork.json'
import { BUILD_INFO, releaseTag } from '../version'

// What a viewer says about its own build comes from the package, from fork.json and from git; the
// two files are changed by hand, and must agree with each other.

describe('build info', () => {
  it('names a release of the upstream version the package carries', () => {
    expect(fork.release.startsWith(`v${packageJson.version}-slx.`)).toBe(true)
    expect(BUILD_INFO.release).toBe(fork.release)
    expect(BUILD_INFO.version).toBe(packageJson.version)
  })

  it('says which upstream release the fork is based on, and when it was made', () => {
    expect(BUILD_INFO.upstream.version).toBe(packageJson.version)
    expect(BUILD_INFO.upstream.commit).toMatch(/^[0-9a-f]{7,40}$/)
    expect(BUILD_INFO.upstream.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('writes addresses without a scheme, so that none is ever taken for one to request', () => {
    for (const address of [BUILD_INFO.repository, BUILD_INFO.upstream.repository, BUILD_INFO.origin.repository]) {
      expect(address).toMatch(/^github\.com\/[\w.-]+\/[\w.-]+$/)
    }
  })

  it('gives a commit day only with a commit', () => {
    if (BUILD_INFO.commit === null) expect(BUILD_INFO.commitDate).toBeNull()
    else expect(BUILD_INFO.commitDate ?? '').toMatch(/^(\d{4}-\d{2}-\d{2})?$/)
  })

  it('shortens a release to its own part', () => {
    expect(releaseTag('v2.5.15-slx.10')).toBe('slx.10')
    expect(releaseTag('2.5.15')).toBe('2.5.15')
  })
})
