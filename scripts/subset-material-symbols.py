"""Builds the bundled subset of the Material Symbols Outlined icon font.

The application draws an icon by writing its name inside an element of class
`material-symbols-outlined`; the font turns the name into the icon through a ligature. The full
font holds several thousand icons (about 4 MB), so only the icons the application uses are kept.

    python3 scripts/subset-material-symbols.py <MaterialSymbolsOutlined[FILL,GRAD,opsz,wght].woff2> [new_icon ...]

The source font is Google's, from https://github.com/google/material-design-icons
(`variablefont/`). Needs fontTools and brotli (`pip install fonttools brotli`, in a virtual
environment of your own). The names to keep are those listed in
`src/shared/fonts/material-symbols.txt` plus any given on the command line; the list is then
rewritten from the font that was written, so it names exactly what the bundled font can draw.
`src/shared/fonts/materialSymbols.test.ts` fails when the source uses a name the list lacks.

The FILL and GRAD axes are fixed at their defaults (the application never sets them); the opsz and
wght axes are kept, so an icon still follows its size and the weight of the text around it.
"""

import os
import sys

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT_DIR = os.path.join(ROOT, 'src', 'shared', 'fonts')
LIST = os.path.join(FONT_DIR, 'material-symbols.txt')
OUT = os.path.join(FONT_DIR, 'MaterialSymbolsOutlined-subset.woff2')
NAME_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789_'


def ligatures(font):
    """Every icon name the font draws, mapped to the glyph that draws it."""
    # The font maps upper and lower case to the same glyphs; names are written in lower case.
    reverse_cmap = {glyph: chr(code) for code, glyph in font.getBestCmap().items() if chr(code) in NAME_CHARS}
    gsub = font['GSUB'].table
    lookups = set()
    for record in gsub.FeatureList.FeatureRecord:
        if record.FeatureTag in ('liga', 'rlig'):
            lookups.update(record.Feature.LookupListIndex)
    found = {}
    for index in lookups:
        lookup = gsub.LookupList.Lookup[index]
        for sub in lookup.SubTable:
            if lookup.LookupType == 7:
                sub = sub.ExtSubTable
            if not hasattr(sub, 'ligatures'):
                continue
            for first, entries in sub.ligatures.items():
                for lig in entries:
                    glyphs = [first] + list(lig.Component)
                    if all(g in reverse_cmap for g in glyphs):
                        found[''.join(reverse_cmap[g] for g in glyphs)] = lig.LigGlyph
    return found


def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 2
    source = argv[1]
    wanted = set(argv[2:])
    if os.path.exists(LIST):
        with open(LIST, encoding='utf-8') as f:
            wanted.update(line.strip() for line in f if line.strip() and not line.startswith('#'))

    font = TTFont(source)
    available = ligatures(font)
    missing = sorted(n for n in wanted if n not in available)
    if missing:
        print('Not in the source font: ' + ', '.join(missing), file=sys.stderr)
        return 1

    cmap = font.getBestCmap()
    keep = {'.notdef'} | {cmap[ord(c)] for c in NAME_CHARS if ord(c) in cmap}
    keep |= {available[n] for n in wanted}

    options = Options()
    options.flavor = 'woff2'
    options.layout_features = ['liga', 'rlig']
    # Every icon name is spelt with the same letters, so a closure over the ligatures would keep
    # every icon in the font. Only the named icons' glyphs are kept, and with them the ligatures
    # whose result is one of them.
    options.layout_closure = False
    options.notdef_outline = True
    options.name_IDs = ['*']
    options.name_languages = ['*']
    subsetter = Subsetter(options)
    subsetter.populate(glyphs=sorted(keep), unicodes=[ord(c) for c in NAME_CHARS])
    subsetter.subset(font)
    font = instancer.instantiateVariableFont(font, {'FILL': 0, 'GRAD': 0})
    font.flavor = 'woff2'
    # The modification time stays the source font's, so the same input gives the same file.
    font.recalcTimestamp = False
    font.save(OUT)

    drawn = ligatures(TTFont(OUT))
    lost = sorted(n for n in wanted if n not in drawn)
    if lost:
        print('Lost in the subset: ' + ', '.join(lost), file=sys.stderr)
        return 1
    with open(LIST, 'w', encoding='utf-8', newline='\n') as f:
        f.write('# Icon names the bundled Material Symbols subset draws (written by\n')
        f.write('# scripts/subset-material-symbols.py from the font it wrote; aliases included).\n')
        for name in sorted(drawn):
            f.write(name + '\n')
    print(f'{len(wanted)} icons asked for, {len(drawn)} names drawn, {os.path.getsize(OUT)} bytes')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
