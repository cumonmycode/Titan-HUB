import sys
# Иконка приложения MafHUB из неонового знака: чистые линии + ровное свечение на тёмно-фиолетовом фоне.
# Запуск: python3 docs/brand/make-app-icon.py docs/brand/mafhub-logo-neon.png apps/mobile/assets/images
import cv2
import numpy as np
from PIL import Image, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]
S = 1024
src = Image.open(SRC).convert('RGBA')
bbox = src.getchannel('A').point(lambda a: 255 if a > 8 else 0).getbbox()
logo = src.crop(bbox)

def placed(frac):
    side = int(S * frac)
    w, h = logo.size
    k = side / max(w, h)
    l = logo.resize((round(w * k), round(h * k)), Image.LANCZOS)
    canvas = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    canvas.alpha_composite(l, ((S - l.width) // 2, (S - l.height) // 2))
    return np.asarray(canvas, dtype=np.float32)

def color_field(frac):
    """Цвет линий — как в оригинале: средний цвет свечения вокруг каждой точки, на полную яркость.
    Белые дуги остаются белыми, фиолетовые и розовые — своими."""
    a = placed(frac)
    rgb, alpha = a[..., :3], a[..., 3:] / 255.0
    pre = rgb * alpha
    blur = lambda x, r: cv2.GaussianBlur(x, (0, 0), r)
    radius = 10 * frac / 0.74
    avg = blur(pre, radius) / np.maximum(blur(alpha[..., 0], radius)[..., None], 1e-3)
    peak = np.maximum(avg.max(axis=2, keepdims=True), 1.0)
    return np.clip(avg / peak * 255, 0, 255)

def lines_mask(frac):
    """Чистые линии неона (яркие сердцевины) на холсте S×S, знак занимает frac."""
    side = int(S * frac)
    w, h = logo.size
    k = side / max(w, h)
    l = logo.resize((round(w * k), round(h * k)), Image.LANCZOS)
    canvas = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    canvas.alpha_composite(l, ((S - l.width) // 2, (S - l.height) // 2))
    a = np.asarray(canvas, dtype=np.float32)
    lum = 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]
    core = ((lum > 205) & (a[..., 3] > 200)).astype(np.uint8)
    # Мелкие пятна свечения (точки возле колец) — не линии знака: убираем.
    count, labels, stats, _ = cv2.connectedComponentsWithStats(core, connectivity=8)
    keep = np.zeros(count, bool)
    keep[1:] = stats[1:, cv2.CC_STAT_AREA] >= (S * frac / 1024) ** 2 * 900
    core = keep[labels].astype(np.uint8) * 255
    m = Image.fromarray(core).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(1.2))
    return np.asarray(m, dtype=np.float32) / 255.0

def gradient():
    """Цвет линий по диагонали: фиолетовый снизу слева → розовый сверху справа."""
    y, x = np.mgrid[0:S, 0:S].astype(np.float32)
    t = np.clip(((x / S) + (1 - y / S)) / 2 * 1.6 - 0.3, 0, 1)[..., None]
    violet = np.array([109, 40, 255], np.float32)
    magenta = np.array([236, 72, 200], np.float32)
    return violet * (1 - t) + magenta * t

def background():
    y, x = np.mgrid[0:S, 0:S].astype(np.float32)
    r = np.sqrt((x - S / 2) ** 2 + (y - S / 2) ** 2) / (S * 0.72)
    r = np.clip(r, 0, 1)[..., None]
    center = np.array([38, 16, 66], np.float32)
    edge = np.array([8, 4, 14], np.float32)
    return center * (1 - r) + edge * r

def glow(mask, color, radius, strength):
    g = Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(radius))
    return (np.asarray(g, np.float32) / 255.0)[..., None] * color * strength

def render(frac, bg):
    m = lines_mask(frac)
    color = color_field(frac)
    # Белый неон светит мягче цветного, иначе белые дуги засвечиваются в сплошное пятно.
    sat = (color.max(axis=2) - color.min(axis=2)) / 255.0
    color = color * (0.22 + 0.78 * sat)[..., None]
    img = np.zeros((S, S, 3), np.float32) if bg is None else bg.copy()
    img += glow(m, color, 38, 1.1)
    img += glow(m, color, 14, 1.4)
    img += glow(m, color, 4, 1.2)
    # Сердцевина: у цветных линий — почти белая, у белых — приглушённо-белая с лавандовым оттенком.
    hue = np.clip(color / (0.22 + 0.78 * sat)[..., None], 0, 255)
    white = (1 - sat)[..., None]
    tint = hue * 0.45 + 255 * 0.55
    tint = tint * (1 - white) + np.array([226, 214, 250], np.float32) * white  # сердцевина почти белая, с оттенком
    img = img * (1 - m[..., None]) + tint * m[..., None] + img * m[..., None] * (0.3 * (1 - white))
    return np.clip(img, 0, 255).astype(np.uint8), m

def save_rgba(rgb, path):
    a = rgb.max(axis=2)
    Image.fromarray(np.dstack([rgb, a]).astype(np.uint8)).save(path)

ios, _ = render(0.74, background())
Image.fromarray(ios).save(f'{OUT}/mafhub-icon.png')
fg, m = render(0.58, None)
save_rgba(fg, f'{OUT}/mafhub-android-foreground.png')
mono = np.zeros((S, S, 4), np.uint8); mono[..., :3] = 255; mono[..., 3] = (np.clip(m * 1.6, 0, 1) * 255).astype(np.uint8)
Image.fromarray(mono).save(f'{OUT}/mafhub-android-monochrome.png')
sp, _ = render(0.9, None)
save_rgba(sp, f'{OUT}/mafhub-splash.png')
