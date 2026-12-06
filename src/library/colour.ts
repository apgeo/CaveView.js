// The colours a host may give a theme, read by a parser of this module's own rather than by the
// browser. What the browser takes as a colour includes forms that make it fetch an address
// (`var(--x, url(…))`) or that only an element can resolve (`currentColor`, `color-mix()`), and a
// theme colour is handed to stylesheets and to the 3D drawing alike. So a theme colour is one of
// the plain forms below, and what is passed on is always the same plain form: `#rrggbb`.
//
// Taken: `#rgb`, `#rrggbb`; `rgb()` / `rgba()` with three numbers or three percentages and an
// optional alpha, written with commas or with spaces and a slash; `hsl()` / `hsla()` with a hue
// (a number, or degrees) and two percentages, the same two ways; a CSS named colour. Anything
// else, `transparent`, `currentColor`, `var()`, `color-mix()`, `oklch()` and the other colour
// functions included, is not a theme colour. An alpha is read and dropped: the 3D drawing has no
// use for one, and the colour looks the same everywhere it is used.

// The CSS named colours, as name and six hex digits.
const NAMED = new Map(
  ('aliceblue:f0f8ff antiquewhite:faebd7 aqua:00ffff aquamarine:7fffd4 azure:f0ffff beige:f5f5dc bisque:ffe4c4 '
  + 'black:000000 blanchedalmond:ffebcd blue:0000ff blueviolet:8a2be2 brown:a52a2a burlywood:deb887 cadetblue:5f9ea0 '
  + 'chartreuse:7fff00 chocolate:d2691e coral:ff7f50 cornflowerblue:6495ed cornsilk:fff8dc crimson:dc143c cyan:00ffff '
  + 'darkblue:00008b darkcyan:008b8b darkgoldenrod:b8860b darkgray:a9a9a9 darkgreen:006400 darkgrey:a9a9a9 '
  + 'darkkhaki:bdb76b darkmagenta:8b008b darkolivegreen:556b2f darkorange:ff8c00 darkorchid:9932cc darkred:8b0000 '
  + 'darksalmon:e9967a darkseagreen:8fbc8f darkslateblue:483d8b darkslategray:2f4f4f darkslategrey:2f4f4f '
  + 'darkturquoise:00ced1 darkviolet:9400d3 deeppink:ff1493 deepskyblue:00bfff dimgray:696969 dimgrey:696969 '
  + 'dodgerblue:1e90ff firebrick:b22222 floralwhite:fffaf0 forestgreen:228b22 fuchsia:ff00ff gainsboro:dcdcdc '
  + 'ghostwhite:f8f8ff gold:ffd700 goldenrod:daa520 gray:808080 green:008000 greenyellow:adff2f grey:808080 '
  + 'honeydew:f0fff0 hotpink:ff69b4 indianred:cd5c5c indigo:4b0082 ivory:fffff0 khaki:f0e68c lavender:e6e6fa '
  + 'lavenderblush:fff0f5 lawngreen:7cfc00 lemonchiffon:fffacd lightblue:add8e6 lightcoral:f08080 lightcyan:e0ffff '
  + 'lightgoldenrodyellow:fafad2 lightgray:d3d3d3 lightgreen:90ee90 lightgrey:d3d3d3 lightpink:ffb6c1 '
  + 'lightsalmon:ffa07a lightseagreen:20b2aa lightskyblue:87cefa lightslategray:778899 lightslategrey:778899 '
  + 'lightsteelblue:b0c4de lightyellow:ffffe0 lime:00ff00 limegreen:32cd32 linen:faf0e6 magenta:ff00ff maroon:800000 '
  + 'mediumaquamarine:66cdaa mediumblue:0000cd mediumorchid:ba55d3 mediumpurple:9370db mediumseagreen:3cb371 '
  + 'mediumslateblue:7b68ee mediumspringgreen:00fa9a mediumturquoise:48d1cc mediumvioletred:c71585 '
  + 'midnightblue:191970 mintcream:f5fffa mistyrose:ffe4e1 moccasin:ffe4b5 navajowhite:ffdead navy:000080 '
  + 'oldlace:fdf5e6 olive:808000 olivedrab:6b8e23 orange:ffa500 orangered:ff4500 orchid:da70d6 palegoldenrod:eee8aa '
  + 'palegreen:98fb98 paleturquoise:afeeee palevioletred:db7093 papayawhip:ffefd5 peachpuff:ffdab9 peru:cd853f '
  + 'pink:ffc0cb plum:dda0dd powderblue:b0e0e6 purple:800080 rebeccapurple:663399 red:ff0000 rosybrown:bc8f8f '
  + 'royalblue:4169e1 saddlebrown:8b4513 salmon:fa8072 sandybrown:f4a460 seagreen:2e8b57 seashell:fff5ee sienna:a0522d '
  + 'silver:c0c0c0 skyblue:87ceeb slateblue:6a5acd slategray:708090 slategrey:708090 snow:fffafa springgreen:00ff7f '
  + 'steelblue:4682b4 tan:d2b48c teal:008080 thistle:d8bfd8 tomato:ff6347 turquoise:40e0d0 violet:ee82ee wheat:f5deb3 '
  + 'white:ffffff whitesmoke:f5f5f5 yellow:ffff00 yellowgreen:9acd32')
    .split(' ').map(pair => pair.split(':') as [string, string]),
)

/** The named colours this parser knows, for a check against another list. */
export const NAMED_COLOURS: ReadonlyMap<string, string> = NAMED

const NUMBER = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:e[+-]?\\d+)?'
const NUMBER_ONLY = new RegExp(`^${NUMBER}$`, 'i')
const PERCENT = new RegExp(`^(${NUMBER})%$`, 'i')
const DEGREES = new RegExp(`^(${NUMBER})(?:deg)?$`, 'i')
// A colour function's name and what is between its parentheses, nothing before or after them.
const FUNCTION = /^(rgba?|hsla?)\(([^()]*)\)$/i

const hex2 = (n: number) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0')
const toHex = (r: number, g: number, b: number) => `#${hex2(r)}${hex2(g)}${hex2(b)}`

/** The parts between the parentheses: three, and an alpha when one is given; null for any other shape. */
function partsOf(inside: string): string[] | null {
  const text = inside.trim()
  if (text.includes(',')) {
    const parts = text.split(',').map(part => part.trim())
    return (parts.length === 3 || parts.length === 4) && parts.every(Boolean) ? parts : null
  }
  const [colour, alpha, ...rest] = text.split('/')
  if (rest.length > 0) return null
  const parts = colour.trim().split(/\s+/)
  if (parts.length !== 3 || !parts.every(Boolean)) return null
  if (alpha === undefined) return parts
  const a = alpha.trim()
  return a && !/\s/.test(a) ? [...parts, a] : null
}

function readAlpha(text: string): boolean {
  return NUMBER_ONLY.test(text) || PERCENT.test(text)
}

function readRgb(parts: string[]): string | null {
  const channels = parts.slice(0, 3)
  const percent = channels.map(part => PERCENT.exec(part))
  let values: number[]
  if (percent.every(Boolean)) values = percent.map(m => Number(m![1]) * 255 / 100)
  else if (channels.every(part => NUMBER_ONLY.test(part))) values = channels.map(Number)
  else return null
  if (parts.length === 4 && !readAlpha(parts[3])) return null
  if (!values.every(Number.isFinite)) return null
  return toHex(values[0], values[1], values[2])
}

function readHsl(parts: string[]): string | null {
  const hue = DEGREES.exec(parts[0])
  const saturation = PERCENT.exec(parts[1])
  const lightness = PERCENT.exec(parts[2])
  if (!hue || !saturation || !lightness) return null
  if (parts.length === 4 && !readAlpha(parts[3])) return null
  const h = ((Number(hue[1]) % 360) + 360) % 360
  const s = Math.max(0, Math.min(100, Number(saturation[1]))) / 100
  const l = Math.max(0, Math.min(100, Number(lightness[1]))) / 100
  if (![h, s, l].every(Number.isFinite)) return null
  // The conversion the CSS colour specification gives.
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))
  }
  return toHex(f(0) * 255, f(8) * 255, f(4) * 255)
}

/** A theme colour as `#rrggbb`, or null when the text is not one of the forms a theme colour may take. */
export function readColour(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim().toLowerCase()
  if (text.length === 0 || text.length > 100) return null
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(text)
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`
  if (/^#[0-9a-f]{6}$/.test(text)) return text
  const named = NAMED.get(text)
  if (named) return `#${named}`
  const call = FUNCTION.exec(text)
  if (!call) return null
  const parts = partsOf(call[2])
  if (!parts) return null
  return call[1].startsWith('rgb') ? readRgb(parts) : readHsl(parts)
}
