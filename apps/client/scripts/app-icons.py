# Генератор значков My HUB из исходника docs/brand/my-hub-icon.jpg (неоновая шляпа на чёрном).
# Запуск из apps/client: python3 scripts/app-icons.py
# Шляпа «вынимается» из чёрного фона (свечение → прозрачность) и кладётся на четыре фона:
# spotlight (по умолчанию), gradient, brick, smoke. Для каждого — значок iOS 1024 и фон
# адаптивной иконки Android; слой шляпы, монохром, значок уведомлений и заставка — общие.
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT.parents[1] / 'docs/brand/my-hub-icon.jpg'
OUT = ROOT / 'assets/images'
ICONS = OUT / 'app-icons'
S = 1024
BG_RGB = np.array([13.0, 13.0, 14.0])  # фон исходника
# Центр, по которому ставится шляпа (вместе с кольцами), в пикселях исходника 2000×2000.
IOS_CENTER, IOS_CANVAS = (995, 1060), 1700
ANDROID_CENTER, ANDROID_CANVAS = (995, 1085), 2700  # шляпа целиком в безопасной зоне 66 dp
ANDROID_VISIBLE = 72 / 108  # видимая часть слоя адаптивной иконки
NAMES = ('spotlight', 'gradient', 'brick', 'smoke')


def hex_rgb(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float)


def lerp(c1, c2, t):
    return c1 * (1 - t[..., None]) + c2 * t[..., None]


def extract_hat(src):
    """Свечение на чёрном → цвет + прозрачность (точное «вычитание» фона)."""
    a = np.asarray(src).astype(float)
    alpha = np.clip((a.max(axis=2) - BG_RGB.max() - 2) / (255 - BG_RGB.max()), 0, 1)
    alpha = np.clip((alpha - 0.05) / 0.95, 0, 1)  # шум JPEG и виньетка
    alpha[1900:, :100] = 0  # светлая точка в углу исходника
    safe = np.maximum(alpha[..., None], 1e-3)
    col = np.clip(np.where(alpha[..., None] > 0.003, (a - BG_RGB * (1 - alpha[..., None])) / safe, 0), 0, 255)
    return Image.fromarray(np.dstack([col, alpha * 255]).astype(np.uint8))


def place(img, center, canvas, out=S):
    c = Image.new(img.mode, (canvas, canvas), (0,) * len(img.mode))
    c.paste(img, (canvas // 2 - center[0], canvas // 2 - center[1]))
    return c.resize((out, out), Image.LANCZOS)


def smooth_noise(cells, seed, u, v):
    """Плавный шум, привязанный к координатам значка (одинаковый на iOS и Android)."""
    rng = np.random.default_rng(seed)
    grid = Image.fromarray((rng.random((cells + 3, cells + 3)) * 255).astype(np.uint8))
    big = np.asarray(grid.resize((S * 2, S * 2), Image.BICUBIC)).astype(float) / 255
    iu = np.clip(((u + 0.25) / 1.5 * S * 2).astype(int), 0, S * 2 - 1)
    iv = np.clip(((v + 0.25) / 1.5 * S * 2).astype(int), 0, S * 2 - 1)
    return big[iv, iu]


def brick_wall(u, v, zoom):
    bh, bw, gap = 0.0625, 0.146, 0.005
    row = np.floor(v / bh)
    bx = u + (bw / 2) * (row % 2)
    cell_x, cell_y = bx % bw, v % bh
    brick = (cell_x > gap) & (cell_x < bw - gap) & (cell_y > gap) & (cell_y < bh - gap)
    shades = 0.75 + 0.25 * np.random.default_rng(5).random((64, 64))
    shade = shades[row.astype(int) % 64, np.floor(bx / bw).astype(int) % 64]
    wall = np.asarray(Image.fromarray((brick * shade * 255).astype(np.uint8))
                      .filter(ImageFilter.GaussianBlur(2 / zoom))).astype(float) / 255
    wall = wall * (0.85 + 0.3 * smooth_noise(120, 3, u, v))
    light = np.exp(-(((u - 0.5) ** 2) / 0.09 + ((v - 0.5) ** 2) / 0.07))
    lit = hex_rgb('#120c1c') + light[..., None] * hex_rgb('#5b2d9a')
    return lit * wall[..., None] + hex_rgb('#06050a') * (1 - wall[..., None]) * 0.5


def background(name, zoom):
    """Фон в координатах значка iOS; zoom < 1 — та же картинка для слоя Android (видна середина)."""
    yy, xx = np.mgrid[0:S, 0:S] / S
    u, v = 0.5 + (xx - 0.5) / zoom, 0.5 + (yy - 0.5) / zoom
    if name == 'spotlight':
        r = np.sqrt((u - 0.5) ** 2 + ((v - 0.46) * 1.15) ** 2)
        return lerp(hex_rgb('#6a35c8'), hex_rgb('#05040a'), np.clip(r / 0.55, 0, 1) ** 0.7)
    if name == 'gradient':
        g = lerp(hex_rgb('#3b1a8f'), hex_rgb('#7a1650'), np.clip(u * 0.5 + v * 0.5, 0, 1))
        vign = np.clip(np.sqrt((u - 0.5) ** 2 + (v - 0.5) ** 2) / 0.7, 0, 1)
        return g * (1 - 0.55 * vign[..., None]) * 0.8
    if name == 'brick':
        return brick_wall(u, v, zoom)
    if name == 'smoke':
        n = 0.6 * smooth_noise(5, 1, u, v) + 0.3 * smooth_noise(11, 2, u, v) + 0.1 * smooth_noise(24, 4, u, v)
        sm = np.clip((n - 0.38) * 2.0, 0, 1) ** 1.6
        glow = np.exp(-(((u - 0.5) ** 2 + (v - 0.5) ** 2) / 0.09))
        return lerp(hex_rgb('#07060c'), hex_rgb('#4a2390'), sm * 0.75) + glow[..., None] * hex_rgb('#2a1250')
    raise ValueError(name)


def with_grain(rgb, seed):
    return np.clip(rgb + np.random.default_rng(seed).normal(0, 2.5, rgb.shape[:2] + (1,)), 0, 255)


def compose(bg_rgb, hat_layer, bloom_only=False):
    """Фон + мягкое цветное сияние от шляпы (+ сама шляпа, если не bloom_only)."""
    im = Image.fromarray(bg_rgb.astype(np.uint8)).convert('RGBA')
    bloom = np.asarray(hat_layer.filter(ImageFilter.GaussianBlur(45))).astype(float)
    bloom[..., 3] *= 0.6
    im.alpha_composite(Image.fromarray(bloom.astype(np.uint8)))
    if not bloom_only:
        im.alpha_composite(hat_layer)
    return im.convert('RGB')


def strokes(src, grow):
    """Чистые линии шляпы без свечения — для монохрома и значка уведомлений."""
    lum = np.asarray(src).astype(float).max(axis=2)
    lum[1900:, :100] = 0
    m = Image.fromarray(((lum > 160) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(grow))
    return m.filter(ImageFilter.GaussianBlur(2))


def white_alpha(mask, floor, gain):
    a = np.clip((np.asarray(mask).astype(float) - floor) * gain, 0, 255)
    return Image.fromarray(np.dstack([np.full_like(a, 255)] * 3 + [a]).astype(np.uint8))


def main():
    src = Image.open(SRC).convert('RGB')
    hat = extract_hat(src)
    ios_hat = place(hat, IOS_CENTER, IOS_CANVAS)
    android_hat = place(hat, ANDROID_CENTER, ANDROID_CANVAS)
    android_hat.save(OUT / 'adaptive-foreground.png')
    white_alpha(place(strokes(src, 13), ANDROID_CENTER, ANDROID_CANVAS), 60, 1.6).save(OUT / 'adaptive-monochrome.png')
    white_alpha(place(strokes(src, 19), (995, 1030), 1500, 96), 50, 1.7).save(OUT / 'notification-icon.png')
    place(hat, (995, 1030), 1560, 512).save(OUT / 'splash-icon.png')

    for seed, name in enumerate(NAMES):
        folder = ICONS / name
        folder.mkdir(parents=True, exist_ok=True)
        ios = compose(with_grain(background(name, 1), seed), ios_hat)
        ios.save(folder / 'ios.png')
        ios.resize((180, 180), Image.LANCZOS).save(folder / 'preview.png')
        android_bg = compose(with_grain(background(name, ANDROID_VISIBLE), seed), android_hat, bloom_only=True)
        android_bg.save(folder / 'android-background.png')
    # Значок по умолчанию — «Прожектор»
    Image.open(ICONS / 'spotlight/ios.png').save(OUT / 'icon.png')
    print('Готово:', ICONS)


if __name__ == '__main__':
    main()
