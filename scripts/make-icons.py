#!/usr/bin/env python3
"""Génère assets/icon.png (512 px) et assets/icon.ico (multi-tailles) pour Windows."""
from PIL import Image, ImageDraw
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SIZE = 1024  # dessin en grand, puis réduction (anti-aliasing)


def draw():
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    # Dégradé diagonal violet -> cyan, masque en coins arrondis.
    grad = Image.new("RGBA", (SIZE, SIZE))
    px = grad.load()
    c1, c2 = (124, 92, 255), (90, 209, 255)
    for y in range(SIZE):
        for x in range(SIZE):
            t = (x + y) / (2 * SIZE)
            px[x, y] = tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(3)) + (255,)
    mask = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, SIZE - 1, SIZE - 1), radius=220, fill=255)
    img.paste(grad, (0, 0), mask)

    d = ImageDraw.Draw(img)
    # Triangle « lecture », centré légèrement à droite.
    tri = [(400, 300), (400, 724), (740, 512)]
    d.polygon(tri, fill=(255, 255, 255, 245))
    return img


def main():
    base = draw()
    (ROOT / "assets").mkdir(exist_ok=True)
    base.resize((512, 512), Image.LANCZOS).save(ROOT / "assets" / "icon.png")
    sizes = [(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)]
    base.resize((256, 256), Image.LANCZOS).save(ROOT / "assets" / "icon.ico", format="ICO", sizes=sizes)
    print("icônes écrites dans assets/")


if __name__ == "__main__":
    main()
