"""Write film/assets/glyphs.js: the outlines of Archivo Black (SIL Open Font License), to be cut as wood."""
import json, os
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.recordingPen import DecomposingRecordingPen

HERE = Path(__file__).resolve().parent.parent
font = TTFont(Path.home() / ".cache/hyperframes/fonts/archivo-black/400-normal-ee34b4be7144.woff2")
cmap, glyphs, out = font.getBestCmap(), font.getGlyphSet(), {}
for ch in "0123456789,.?" "ABCDEFGHIJKLMNOPQRSTUVWXYZ" "abcdefghijklmnopqrstuvwxyz ":
    if ord(ch) not in cmap: print("missing", ch); continue
    pen = DecomposingRecordingPen(glyphs); glyphs[cmap[ord(ch)]].draw(pen)
    out[ch] = [glyphs[cmap[ord(ch)]].width, [[op, [list(p) for p in pts if p]] for op, pts in pen.value]]
em = font["head"].unitsPerEm
(HERE / "assets/glyphs.js").write_text("export default " + json.dumps({"em": em, "cap": font["OS/2"].sCapHeight or 700, "glyphs": out}, separators=(",", ":")) + ";\n", encoding="utf8")
print(len(out), "glyphs", em)
