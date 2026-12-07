"""Turn the frames from `FV_MODE=demo npm run test:visual -- .vscode-test/screenshots/demo`
into media/demo.gif for the README. Needs Pillow (pip install pillow).

Usage: python scripts/demo-gif.py [frames dir] [output gif] [width]
"""
import json
import sys
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parent.parent
frames_dir = Path(sys.argv[1]) if len(sys.argv) > 1 else root / ".vscode-test" / "screenshots" / "demo"
output = Path(sys.argv[2]) if len(sys.argv) > 2 else root / "media" / "demo.gif"
width = int(sys.argv[3]) if len(sys.argv) > 3 else 1280

# The window capture includes Windows' invisible resize border (about 8 px on the
# left, right and bottom) and the title bar, which names the test host.
CROP_SIDE, CROP_TOP, CROP_BOTTOM = 8, 32, 10

frames = json.loads((frames_dir / "frames.json").read_text(encoding="utf8"))
images, durations = [], []
for entry in frames:
    image = Image.open(frames_dir / entry["file"]).convert("RGB")
    w, h = image.size
    image = image.crop((CROP_SIDE, CROP_TOP, w - CROP_SIDE, h - CROP_BOTTOM))
    height = round(image.height * width / image.width)
    image = image.resize((width, height), Image.LANCZOS)
    images.append(image.quantize(colors=128, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE))
    durations.append(entry["holdMs"])

images[0].save(output, save_all=True, append_images=images[1:], duration=durations, loop=0, optimize=True)
print(f"{output}: {len(images)} frames, {width}x{images[0].height}, {output.stat().st_size / 1024:.0f} KB")
