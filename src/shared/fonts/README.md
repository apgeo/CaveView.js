# Bundled fonts

The application ships its fonts with it, so that opening a model makes no request to another site.
They are declared in `fonts.css`; the rule that draws an icon with the icon font is in the
application's own style sheet (`App.tsx`).

| File | Font | Version | Source | Licence |
|---|---|---|---|---|
| `InterVariable.woff2` | Inter | 4.1 (font version 4.001) | `web/InterVariable.woff2` of the release https://github.com/rsms/inter/releases/tag/v4.1 | SIL Open Font License 1.1, `LICENSE-Inter.txt` |
| `JetBrainsMono.woff2` | JetBrains Mono | 2.304 | `fonts/variable/JetBrainsMono[wght].ttf` of the release https://github.com/JetBrains/JetBrainsMono/releases/tag/v2.304 | SIL Open Font License 1.1, `LICENSE-JetBrainsMono.txt` |
| `MaterialSymbolsOutlined-subset.woff2` | Material Symbols Outlined | font version 2.978 | `variablefont/MaterialSymbolsOutlined[FILL,GRAD,opsz,wght].woff2` of https://github.com/google/material-design-icons at commit `10ecc147` | Apache License 2.0, `LICENSE-MaterialSymbols.txt` |

How each file was made from its source (fontTools, `pip install fonttools brotli`):

- **Inter**: the variable font with its optical-size axis fixed at its default, 14, which is how
  Google Fonts serves it (`fontTools.varLib.instancer`, `{'opsz': 14}`); the weight axis is kept.
- **JetBrains Mono**: the variable TrueType font saved as woff2, unchanged otherwise.
- **Material Symbols Outlined**: a subset holding only the icons the application draws, made by
  `scripts/subset-material-symbols.py`, with the FILL and GRAD axes fixed at their defaults (0); the
  size and weight axes are kept. `material-symbols.txt` lists the names the subset draws, and
  `materialSymbols.test.ts` fails when the source uses an icon name that is not in it. To add an icon:

  ```
  python3 scripts/subset-material-symbols.py <path to the source font> <new_icon_name> …
  ```
