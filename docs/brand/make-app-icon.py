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
    """Глубокий космос, а не заливка: диагональ индиго → слива, облака света за знаком,
    редкие тусклые звёзды и лёгкое зерно (без него градиент на телефоне идёт полосами)."""
    y, x = np.mgrid[0:S, 0:S].astype(np.float32)
    t = np.clip((x + y) / (2 * S), 0, 1)[..., None]
    top = np.array([24, 10, 52], np.float32)
    bottom = np.array([10, 4, 20], np.float32)
    img = top * (1 - t) + bottom * t

    def bloom(cx, cy, radius, color, strength):
        d = ((x - cx) ** 2 + (y - cy) ** 2) / (radius ** 2)
        return np.exp(-d)[..., None] * np.array(color, np.float32) * strength

    img += bloom(S * 0.40, S * 0.38, S * 0.42, (110, 50, 220), 0.34)   # фиолетовое облако
    img += bloom(S * 0.72, S * 0.70, S * 0.30, (200, 50, 170), 0.26)   # розовое снизу справа
    img += bloom(S * 0.18, S * 0.85, S * 0.25, (60, 40, 180), 0.18)    # синеватое внизу слева
    # Виньетка к углам.
    r = np.sqrt((x - S / 2) ** 2 + (y - S / 2) ** 2) / (S * 0.75)
    img *= (1 - 0.45 * np.clip(r, 0, 1) ** 2)[..., None]

    rng = np.random.default_rng(7)
    stars = np.zeros((S, S), np.float32)
    for _ in range(70):
        sx, sy = rng.integers(0, S, 2)
        if abs(sx - S / 2) < S * 0.36 and abs(sy - S / 2) < S * 0.36:
            continue  # за знаком звёзд нет
        stars[sy, sx] = rng.uniform(0.35, 1.0)
    stars = cv2.GaussianBlur(stars, (0, 0), 1.3) * 9
    img += np.clip(stars, 0, 1)[..., None] * np.array([210, 200, 255], np.float32) * 0.55

    img += rng.normal(0, 2.2, (S, S, 1)).astype(np.float32)
    return np.clip(img, 0, 255)

def solid_mark(frac):
    """Сплошной силуэт знака: полосы колец залиты, внутренность планеты пустая.
    Для монохромных мест, где контур в две тонкие линии на малом размере сливается."""
    m = (lines_mask(frac) > 0.3).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    contours, hierarchy = cv2.findContours(m, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    filled = m.copy()
    for i, c in enumerate(contours):
        # дыры (у них есть родитель) — внутренности полос; большую дыру (планету) оставляем пустой
        if hierarchy[0][i][3] >= 0 and cv2.contourArea(c) < S * S * 0.03:
            cv2.drawContours(filled, contours, i, 1, -1)
    return cv2.GaussianBlur(filled.astype(np.float32), (0, 0), 1.0)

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

ios, _ = render(0.80, background())
Image.fromarray(ios).save(f'{OUT}/mafhub-icon.png')
fg, m = render(0.50, None)
save_rgba(fg, f'{OUT}/mafhub-android-foreground.png')
mono = np.zeros((S, S, 4), np.uint8); mono[..., :3] = 255; mono[..., 3] = (np.clip(solid_mark(0.50), 0, 1) * 255).astype(np.uint8)
Image.fromarray(mono).save(f'{OUT}/mafhub-android-monochrome.png')
sp, _ = render(0.9, None)
save_rgba(sp, f'{OUT}/mafhub-splash.png')
# Фон адаптивной иконки Android — тот же космос, без знака.
Image.fromarray(background().astype(np.uint8)).save(f'{OUT}/mafhub-android-background.png')

# ── iOS 26: документ Icon Composer (.icon) ─────────────────────────────────────
# Система сама строит из слоёв светлую, тёмную, прозрачную (Liquid Glass) и тонированную иконки.
# Слои: космос (фон, в тонированном и прозрачном режиме скрыт — там фон даёт система) и неоновый знак.
import json, os
ICON = os.path.join(OUT, '..', 'mafhub.icon')
os.makedirs(os.path.join(ICON, 'Assets'), exist_ok=True)
Image.fromarray(background().astype(np.uint8)).save(os.path.join(ICON, 'Assets', 'space.png'))
mark, mark_mask = render(0.80, None)
save_rgba(mark, os.path.join(ICON, 'Assets', 'mark.png'))
doc = {
    'fill': {'solid': 'extended-srgb:0.07843,0.03137,0.12157,1.00000'},
    'groups': [
        {
            'layers': [{
                'glass': False,
                'hidden': False,
                'image-name': 'mark.png',
                'name': 'mark',
                'position': {'scale': 1.0, 'translation-in-points': [0, 0]},
            }],
            'shadow': {'kind': 'neutral', 'opacity': 0.5},
            'translucency': {'enabled': False, 'value': 0.5},
        },
        {
            'layers': [{
                'glass': False,
                'hidden': False,
                'hidden-specializations': [
                    {'appearance': 'tinted', 'value': True},
                ],
                'image-name': 'space.png',
                'name': 'space',
                'position': {'scale': 1.0, 'translation-in-points': [0, 0]},
            }],
            'shadow': {'kind': 'none', 'opacity': 0.5},
            'translucency': {'enabled': False, 'value': 0.5},
        },
    ],
    'supported-platforms': {'circles': ['watchOS'], 'squares': 'shared'},
}
with open(os.path.join(ICON, 'icon.json'), 'w') as f:
    json.dump(doc, f, indent=2)

# ── Android: иконка уведомлений (строка состояния) ────────────────────────────
# Только белый силуэт на прозрачном: цвет даёт система (color в expo-notifications).
note_mask = solid_mark(0.92)
note = np.zeros((S, S, 4), np.uint8); note[..., :3] = 255
note[..., 3] = (np.clip(note_mask * 1.8, 0, 1) * 255).astype(np.uint8)
Image.fromarray(note).resize((96, 96), Image.LANCZOS).save(f'{OUT}/mafhub-notification.png')
