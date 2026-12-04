import { test, expect } from '@playwright/test'
import { openModel, pressViewerKey, waitForCameraRest, waitForStillPicture } from './viewer'

// Three pictures of the whole application at fixed camera poses, compared with the recorded ones.
// The model, the overlays (scale, legend, axis gizmo) and the chrome are all in the picture,
// so a change to how the standalone application looks shows up here.

test.use({ locale: 'en-US', timezoneId: 'UTC' })
test.skip(({ isMobile }) => isMobile, 'Pictures are recorded at the desktop size.')

const shots = [
  { name: 'initial-perspective', key: null },
  { name: 'plan-view', key: '1' },
  { name: 'profile-view', key: '2' },
] as const

for (const shot of shots) {
  test(`picture: ${shot.name}`, async ({ page }) => {
    await openModel(page)
    if (shot.key) await pressViewerKey(page, shot.key)
    await waitForCameraRest(page)
    // Software rendering settles late: wait for a run of identical pictures, then compare.
    await waitForStillPicture(page)
    // The model covers about 1 % of the picture, so the allowance is a pixel count, not a share:
    // repeated runs differ by 0 (Chromium) to 7 (WebKit) pixels, a profile view 20 % too far away
    // by about 3,400.
    // The compass and its readout are masked: after a preset they sometimes keep showing the
    // heading from before the movement (seen in the plan view: 315° NW instead of 000° N), so their
    // picture is not stable. The camera specs check the orientation itself.
    await expect(page).toHaveScreenshot(`${shot.name}.png`, {
      animations: 'disabled',
      caret: 'hide',
      mask: [page.locator('[title^="Heading:"]'), page.getByText(/^\d{3}° [NSEW]{1,2}$/)],
      maxDiffPixels: 100,
      timeout: 30_000,
    })
  })
}
