// The library's entry: what a host page imports.
import { setScriptAddress } from '@shared/utils/instanceRoot'

// The files built beside this script (workers, fonts, textures) are addressed from here.
setScriptAddress(import.meta.url)

export * from './api'
export { mount } from './mount'
