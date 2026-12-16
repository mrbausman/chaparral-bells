"""Make app icons and web-sized images from assets/. Run: python3 tools/make_icons.py"""
from PIL import Image
import os
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
p = lambda *a: os.path.join(root, *a)
logo = Image.open(p('assets/logos/cougar-head-color.png')).convert('RGBA')
logo = logo.crop(logo.getbbox())

def icon(size, scale, bg, out):
    im = Image.new('RGBA', (size, size), bg)
    w = int(size * scale); h = int(logo.height * w / logo.width)
    l = logo.resize((w, h), Image.LANCZOS)
    im.alpha_composite(l, ((size - w) // 2, (size - h) // 2))
    im.convert('RGB').save(p('icons', out), optimize=True)

icon(192, 0.86, (255, 255, 255, 255), 'icon-192.png')
icon(512, 0.86, (255, 255, 255, 255), 'icon-512.png')
icon(512, 0.66, (255, 255, 255, 255), 'icon-maskable-512.png')
icon(180, 0.80, (255, 255, 255, 255), 'apple-touch-icon.png')
icon(32, 0.94, (255, 255, 255, 255), 'favicon-32.png')
# small header logo (transparent)
w = 160; h = int(logo.height * w / logo.width)
logo.resize((w, h), Image.LANCZOS).save(p('icons', 'logo-160.png'), optimize=True)
# web map: palette PNG, same pixel size so map.json coordinates stay valid
m = Image.open(p('assets/campus-map.png')).convert('L')
m.quantize(16).save(p('assets', 'campus-map-web.png'), optimize=True)
print('ok')
