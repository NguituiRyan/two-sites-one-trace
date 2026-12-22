"""Record film/script.json with the Kokoro voice, as film/voice/<name>.wav. Name some lines to record only those."""
import json, os, sys
from pathlib import Path
import soundfile
from kokoro_onnx import Kokoro

HERE = Path(__file__).resolve().parent.parent
CACHE = Path.home() / ".cache/hyperframes/tts"
voice = Kokoro(os.environ.get("KOKORO_MODEL", str(CACHE / "models/kokoro-v1.0.onnx")), os.environ.get("KOKORO_VOICES", str(CACHE / "voices/voices-v1.0.bin")))
for name, text in json.loads((HERE / "script.json").read_text(encoding="utf8")):
    if sys.argv[1:] and name not in sys.argv[1:]: continue
    sound, rate = voice.create(text, voice="af_heart", speed=1.0, lang="en-us")
    soundfile.write(HERE / f"voice/{name}.wav", sound, rate)
    print(f"{name} {len(sound) / rate:.2f}", flush=True)
