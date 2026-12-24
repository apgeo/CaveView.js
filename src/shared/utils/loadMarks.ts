// The milestones of a load, on the browser's performance timeline, for measuring the application.
// The library leaves none: the timeline it runs in is the host page's.

const MILESTONES = ['file-selected', 'file-read-start', 'file-read-end', 'buffer-copy-start', 'buffer-copy-end', 'parse-start', 'parse-end', 'first-render', 'cave-walls-full-detail'] as const

export type LoadMilestone = typeof MILESTONES[number]

export function markLoad(milestone: LoadMilestone) {
  if (!__LV_LIBRARY__) performance.mark(`caveview:${milestone}`)
}

/** Takes the milestones of the load before off the timeline. */
export function clearLoadMarks() {
  if (!__LV_LIBRARY__) MILESTONES.forEach(name => performance.clearMarks(`caveview:${name}`))
}
