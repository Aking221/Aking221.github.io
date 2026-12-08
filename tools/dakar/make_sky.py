"""The sunset sky of the 3D city: a Poly Haven HDR (CC0) turned into a light JPEG the browser decodes back.

    python tools/dakar/make_sky.py <belfast_sunset_puresky_2k.hdr> <folder of the Poly Haven 1k textures>

Sky: "Belfast Sunset (Pure Sky)", Greg Zaal (processing), Dimitrios Savva (photography), Jarod Guest (sky edits), CC0.
Only the sky above -6 degrees is kept (the sea of the city hides the rest).
Encoding: x = 1 - exp(-K * radiance), so the browser gets radiance back with -ln(1 - x) / K (sun core clipped, redrawn by the shader).
Textures (CC0): beige_wall_001 (Dimitrios Savva, Rico Cilliers), white_plaster_02 (Rob Tuytel), painted_plaster_wall (Amal Kumar).
"""
import sys
from pathlib import Path
import cv2
import numpy as np

K = 0.35
SITE = Path(__file__).resolve().parents[2]


def main(hdr, texdir):
    h = cv2.imread(str(hdr), cv2.IMREAD_ANYDEPTH | cv2.IMREAD_COLOR).astype(np.float32)   # BGR
    H, W, _ = h.shape
    rows = int((90 + 6) / 180 * H)
    x = 1 - np.exp(-K * h[:rows])
    cv2.imwrite(str(SITE / 'tex' / 'sky_sunset.jpg'), np.clip(x * 255 + 0.5, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 90])
    L = h[..., 2] * 0.2126 + h[..., 1] * 0.7152 + h[..., 0] * 0.0722
    i, j = np.unravel_index(np.argmax(L), L.shape)
    print('sky_sunset.jpg %dx%d, sun at u=%.4f, elevation %.2f deg; rows kept down to -6 deg' % (W, rows, j / W, 90 - (i + 0.5) / H * 180))
    for name, out in (('beige_wall_001', 'wall'), ('white_plaster_02', 'plaster'), ('painted_plaster_wall', 'paint')):
        for src, suf in (('_diff_1k.jpg', ''), ('_nor_gl_1k.jpg', '_n')):
            im = cv2.imread(str(Path(texdir) / name / (name + src)))
            cv2.imwrite(str(SITE / 'tex' / (out + suf + '.webp')), cv2.resize(im, (512, 512), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, 82])
    print('wall, plaster, paint (+ _n) .webp written')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
