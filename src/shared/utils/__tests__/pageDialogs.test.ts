import { afterEach, describe, expect, it, vi } from 'vitest'
import { askReader, NOTICE_EVENT, tellReader, type NoticeDetail } from '../pageDialogs'

afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks() })

function mountedNode() {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const shadow = host.attachShadow({ mode: 'open' })
  const node = document.createElement('button')
  shadow.appendChild(node)
  return { shadow, node }
}

describe('a message for the reader', () => {
  it('is a message box of the browser when the application is the page', () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const node = document.body.appendChild(document.createElement('button'))
    tellReader(node, 'two points are needed')
    expect(alert).toHaveBeenCalledWith('two points are needed')
  })

  it('opens no message box from an instance mounted in a host page: the instance hears it instead, and nobody else', () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const { shadow, node } = mountedNode()
    const other = mountedNode()
    const heard: string[] = []
    const elsewhere = vi.fn()
    shadow.addEventListener(NOTICE_EVENT, event => heard.push((event as CustomEvent<NoticeDetail>).detail.message))
    other.shadow.addEventListener(NOTICE_EVENT, elsewhere)
    window.addEventListener(NOTICE_EVENT, elsewhere)
    tellReader(node, 'two points are needed')
    window.removeEventListener(NOTICE_EVENT, elsewhere)
    expect(alert).not.toHaveBeenCalled()
    expect(heard).toEqual(['two points are needed'])
    expect(elsewhere).not.toHaveBeenCalled()
  })
})

describe('a question for the reader', () => {
  it('is asked by the application as the page, and its answer taken', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const node = document.body.appendChild(document.createElement('button'))
    expect(askReader(node, 'copy anyway?')).toBe(true)
    expect(confirm).toHaveBeenCalledWith('copy anyway?')
  })

  it('is never asked by a mounted instance, which goes no further', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    expect(askReader(mountedNode().node, 'copy anyway?')).toBe(false)
    expect(confirm).not.toHaveBeenCalled()
  })
})
