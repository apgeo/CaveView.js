import { instanceEvents, isInShadowRoot } from './instanceRoot'

// The browser's own message boxes belong to the page. An instance mounted in a host page never
// opens one: in a web view they are swallowed or shown as a window of the surrounding program,
// and on any page they stop everything else on it. Such an instance says what it has to say in
// its own status line instead, and the library build holds no call to them at all.

/** The event an instance hears a notice on, sent to its own event target. */
export const NOTICE_EVENT = 'cave-notice'
export interface NoticeDetail { message: string }

/** Tells the reader something: a message box as the page, the instance's status line when mounted. */
export function tellReader(node: Node | null | undefined, message: string) {
  if (__LV_LIBRARY__ || isInShadowRoot(node)) {
    instanceEvents(node).dispatchEvent(new CustomEvent<NoticeDetail>(NOTICE_EVENT, { detail: { message } }))
    return
  }
  window.alert(message)
}

/**
 * Asks the reader to confirm something. Only the application as the page asks; a mounted instance
 * answers no, so nothing goes ahead on a question nobody was shown.
 */
export function askReader(node: Node | null | undefined, question: string): boolean {
  if (__LV_LIBRARY__ || isInShadowRoot(node)) return false
  return window.confirm(question)
}
