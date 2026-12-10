import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PATTERNS, PROPS, SHAPES } from '../../src/modules/screens/themes/art.js'
import { activeHoliday, orthodoxEaster, variantAt, windowRanges } from '../../src/modules/screens/themes/calendar.js'
import { BRANDS } from '../../src/modules/screens/themes/brands.js'
import { buildDeco } from '../../src/modules/screens/themes/deco.js'
import { TITAN_PROPS } from '../../src/modules/screens/themes/titan-art.js'
import { THEMES, currentHoliday, lookFor, resolveLook, themeList } from '../../src/modules/screens/themes/index.js'
import type { Variant } from '../../src/modules/screens/themes/types.js'

// Полдень по Москве в нужный день.
const msk = (iso: string, hm = '12:00') => new Date(`${iso}T${hm}:00+03:00`)

test('православная Пасха считается верно', () => {
  assert.deepEqual(orthodoxEaster(2025), { m: 4, d: 20 })
  assert.deepEqual(orthodoxEaster(2026), { m: 4, d: 12 })
  assert.deepEqual(orthodoxEaster(2027), { m: 5, d: 2 })
})

test('праздники: переход через Новый год, Рождество важнее каникул', () => {
  assert.equal(currentHoliday(msk('2026-12-31')), 'newyear')
  assert.equal(currentHoliday(msk('2027-01-03')), 'newyear')
  assert.equal(currentHoliday(msk('2027-01-07')), 'christmas')
  assert.equal(currentHoliday(msk('2026-12-20')), 'yolka')
  assert.equal(currentHoliday(msk('2026-07-20')), null)
})

test('праздники: Масленица и Пасха от даты Пасхи, День матери — по воскресенью', () => {
  // Пасха 2026 — 12 апреля, Масленица 16–22 февраля.
  assert.equal(currentHoliday(msk('2026-02-17')), 'maslenitsa')
  assert.equal(currentHoliday(msk('2026-04-13')), 'easter')
  // Последнее воскресенье ноября 2026 — 29-е.
  assert.equal(currentHoliday(msk('2026-11-28')), 'mother')
  assert.equal(currentHoliday(msk('2026-11-26')), null)
  assert.deepEqual(windowRanges({ rule: 'mother' }, 2026).length, 1)
})

test('праздник по клубному времени, а не по UTC', () => {
  // 31.10 23:30 UTC — уже 1 ноября в Москве: Хеллоуин закончился.
  assert.equal(currentHoliday(new Date('2026-10-31T20:30:00Z')), 'halloween')
  assert.equal(currentHoliday(new Date('2026-10-31T21:30:00Z')), null)
})

test('пересечение окон: побеждает более короткое', () => {
  const list = [{ key: 'long', window: { from: '03-01', to: '03-31' } }, { key: 'short', window: { from: '03-08', to: '03-08' } }]
  assert.equal(activeHoliday(list, msk('2026-03-08'))?.key, 'short')
  assert.equal(activeHoliday(list, msk('2026-03-09'))?.key, 'long')
})

test('вид по расписанию', () => {
  assert.equal(variantAt('dark', '10:00', '18:00', msk('2026-06-01', '12:00')), 'dark')
  assert.equal(variantAt('light', '10:00', '18:00', msk('2026-06-01', '23:00')), 'light')
  assert.equal(variantAt('auto', '10:00', '18:00', msk('2026-06-01', '12:00')), 'light')
  assert.equal(variantAt('auto', '10:00', '18:00', msk('2026-06-01', '18:00')), 'dark')
  assert.equal(variantAt('auto', '10:00', '18:00', msk('2026-06-01', '09:59')), 'dark')
  // Через полночь: светлый с 22:00 до 06:00.
  assert.equal(variantAt('auto', '22:00', '06:00', msk('2026-06-01', '23:00')), 'light')
  assert.equal(variantAt('auto', '22:00', '06:00', msk('2026-06-01', '07:00')), 'dark')
  // Пустое расписание — умолчания 10:00–18:00; одинаковое — тёмный.
  assert.equal(variantAt('auto', null, null, msk('2026-06-01', '11:00')), 'light')
  assert.equal(variantAt('auto', '12:00', '12:00', msk('2026-06-01', '13:00')), 'dark')
})

test('каталог: 7 прежних + 50 новых, ключи уникальны, без лишних групп', () => {
  const keys = THEMES.map((t) => t.key)
  assert.equal(new Set(keys).size, keys.length)
  const classic = THEMES.filter((t) => t.classicFonts)
  assert.equal(classic.length, 7)
  assert.equal(THEMES.length - classic.length, 50)
  assert.equal(THEMES.filter((t) => t.group === 'general').length, 28)
  for (const t of THEMES) {
    assert.match(t.key, /^[a-z0-9]+$/, t.key)
    if (t.group === 'holiday') assert.ok(t.holiday, `${t.key}: у праздника нет дат`)
    if (!t.classicFonts) assert.ok(t.style, `${t.key}: нет стиля`)
  }
})

test('каталог: все фигуры, картинки и узоры существуют', () => {
  for (const t of THEMES) {
    if (t.style?.mark) assert.ok(SHAPES[t.style.mark], `${t.key}: знак ${t.style.mark}`)
    for (const p of t.deco ?? []) {
      if (p.k === 'pattern') assert.ok(PATTERNS[p.name], `${t.key}: узор ${p.name}`)
      if (p.k === 'particles') assert.ok(SHAPES[p.shape], `${t.key}: фигура ${p.shape}`)
      if (p.k === 'prop') assert.ok(PROPS[p.name] ?? TITAN_PROPS[p.name], `${t.key}: картинка ${p.name}`)
    }
    for (const d of t.brand?.dress ?? []) {
      assert.ok(PROPS[d.prop] ?? TITAN_PROPS[d.prop] ?? SHAPES[d.prop], `${t.key}: вещица логотипа ${d.prop}`)
    }
  }
})

test('Титан в каждой теме: логотип в шапке и фиолетовая лента', () => {
  for (const t of THEMES) {
    assert.ok(BRANDS[t.key], `${t.key}: нет логотипа`)
    for (const v of ['dark', 'light'] as const) {
      const look = lookFor(t.key, v)
      assert.match(look.logo, /^<svg viewBox="0 0 368 339"/, `${t.key}/${v}: логотип`)
      assert.ok(!look.logo.includes('undefined'), `${t.key}/${v}: логотип без пустых цветов`)
      if (!t.classicFonts) assert.ok(look.css.includes('.t-gen .cell.first{background:#6a4ad6'), `${t.key}/${v}: фиолетовая ячейка`)
    }
  }
})

test('заменённые темы показывают клубную замену', () => {
  const now = new Date('2026-06-01T12:00:00Z')
  assert.equal(resolveLook({ theme: 'aurora' }, now).key, 'city')
  assert.equal(resolveLook({ theme: 'kraft' }, now).key, 'hookah')
  assert.equal(resolveLook({ theme: 'nope' }, now).key, 'night')
})

const lum = (hex: string) => {
  const ch = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!
}
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x! + 0.05) / (y! + 0.05)
}

test('контраст: текст читается на фоне и на ленте в обоих видах', () => {
  const bad: string[] = []
  for (const t of THEMES) {
    for (const v of ['dark', 'light'] as Variant[]) {
      // Родной вид классических тем нарисован вручную и не меняется.
      if (t.classicFonts && v === t.native) continue
      const p = t.palettes[v]
      assert.match(p.bg, /^#[0-9a-f]{6}$/i)
      const check = (what: string, fg: string, bg: string, min: number) => {
        const c = contrast(fg, bg)
        if (c < min) bad.push(`${t.key}/${v} ${what} ${fg} на ${bg}: ${c.toFixed(2)}`)
      }
      for (const bg of [p.bg, p.bg2]) {
        check('ink', p.ink, bg, 4.5)
        check('price', p.price, bg, 3)
        check('head', p.head, bg, 3)
        check('title', p.title, bg, 3)
      }
      for (const bg of p.band) {
        check('bandInk', p.bandInk, bg, 4.5)
        check('bandHead', p.bandHead, bg, 3)
        check('bandPrice', p.bandPrice, bg, 3)
      }
    }
  }
  assert.deepEqual(bad, [])
})

test('декор собирается одинаково при каждом опросе', () => {
  const a = buildDeco(THEMES.find((t) => t.key === 'newyear')!.deco!, ['#ffffff'], 'newyear:dark')
  const b = buildDeco(THEMES.find((t) => t.key === 'newyear')!.deco!, ['#ffffff'], 'newyear:dark')
  assert.equal(a.html, b.html)
  assert.ok(a.html.length > 100)
})

test('образ темы: классика — классами страницы, новые — готовым CSS', () => {
  const night = lookFor('night', 'light')
  assert.equal(night.cls, 't-night v-light')
  assert.equal(night.css, '')
  const noir = lookFor('noir', 'dark')
  assert.equal(noir.cls, 't-gen v-dark')
  assert.ok(noir.css.includes('.t-gen .title'))
  assert.ok(noir.fontCss?.includes('Playfair+Display'))
  assert.ok(noir.faces.length > 0)
  // Часть декора только для одного вида.
  assert.notEqual(lookFor('noir', 'light').deco, noir.deco)
  // Неизвестная тема — «Ночь».
  assert.equal(lookFor('nope', 'dark').key, 'night')
})

test('выбор образа: праздник сам, расписание, предпросмотр', () => {
  const s = { theme: 'noir', appearance: 'auto', lightFrom: '10:00', darkFrom: '18:00', holidayAuto: true }
  assert.equal(resolveLook(s, msk('2026-02-14', '12:00')).key, 'valentine')
  assert.equal(resolveLook(s, msk('2026-02-14', '12:00')).variant, 'light')
  assert.equal(resolveLook({ ...s, holidayAuto: false }, msk('2026-02-14', '20:00')).key, 'noir')
  assert.equal(resolveLook({ ...s, holidayAuto: false }, msk('2026-02-14', '20:00')).variant, 'dark')
  const pv = resolveLook(s, msk('2026-02-14'), { theme: 'casino', variant: 'dark' })
  assert.equal(pv.key, 'casino')
  assert.equal(pv.variant, 'dark')
})

test('список для HUB: цвета обоих видов и даты праздников', () => {
  const list = themeList()
  assert.equal(list.length, 57)
  const v = list.find((t) => t.key === 'valentine')!
  assert.equal(v.group, 'holiday')
  assert.ok(v.dates)
  assert.ok(v.swatch.light.bg && v.swatch.dark.bg)
})
