# One square is one second

The film about this repo. Every block stands for a recorded Sentry span: its place and its length come from the files in `runs/`, at one square of paper a second. The Sentry pages are real screenshots, not redrawn. `STORYLINES.md` and `SPEC.md` say how it was planned.

## Make it again

From the root of the repo, after `npm install`. It needs Python 3.12, ffmpeg and Chrome.

```sh
cp -r shots film/assets/shots
node film/tools/data.mjs                 # recorded spans -> film/assets/data.js
py -3.12 film/tools/voice.py             # the narration, with Kokoro
npx esbuild film/src/main.js --bundle --format=iife --outfile=film/assets/film.js
node film/tools/look.mjs 12 0.05,24,53   # look at a few moments, in film/out/
python film/tools/sound.py               # voice, effects and music -> film/assets/sound.wav
python film/tools/subtitles.py           # film/subtitles.srt
cd film && npx hyperframes render --fps 30 --workers 1 --browser-gpu
```

The finished film was drawn on GitHub's free runners instead, in 12 parts. The workflow is on the [`film` branch](https://github.com/NguituiRyan/two-sites-one-trace/tree/film).

| File | What it does |
| --- | --- |
| `src/engine.js` | Averages many pictures into one frame, which gives real motion blur, depth of field and soft shadows |
| `src/parts.js` | The paper, the painted blocks, the pegs, the phone and the cut numerals |
| `src/overlay.js` | The screenshots, the red pencil and the printed lines |
| `src/world.js` | The ten scenes |
| `tools/pages.mjs` | Takes the pictures of the two websites' front pages |

## Credits

- Voice: Kokoro (`af_heart`), a synthetic voice.
- Music: worked out note by note in `tools/sound.py`. No recording and no music model.
- Wood, card and click sounds, in `sfx/`: Kenney (kenney.nl), CC0.
- Fonts: Archivo Black and Barlow, SIL Open Font License.
- 3D: three.js, MIT.
