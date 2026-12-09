/**
 * Бланки-протоколы ведущего для скачивания в разделе «О клубе».
 * PDF и превью собирает apps/site/blanks/build.mjs из HTML-генераторов в apps/site/blanks/src.
 */

export interface Blank {
  slug: string
  title: string
  /** Коротко: формат листа, игроки, цвет. */
  meta: string
  text: string
  orientation: 'landscape' | 'portrait'
}

export const BLANKS: Blank[] = [
  {
    slug: 'protokol-igry',
    title: 'Протокол игры',
    meta: 'A4 альбомный · 10 игроков · ч/б',
    text: 'Спортивная мафия: состав стола, фолы, роли и семь голосований с переголосованием.',
    orientation: 'landscape',
  },
  {
    slug: 'protokol-gorodskaya',
    title: 'Городская мафия',
    meta: 'A4 альбомный · до 16 игроков · ч/б',
    text: 'Три секции: состав, голосования по дням, ночные ходы ролей и заметки ведущего.',
    orientation: 'landscape',
  },
  {
    slug: 'protokol-vyezdnaya',
    title: 'Выездная мафия',
    meta: 'A4 альбомный · до 20 игроков · цвет',
    text: 'Цветной лист для выездных игр: рабочий бланк ведущего и приглашение в клуб с QR-кодом.',
    orientation: 'landscape',
  },
  {
    slug: 'protokol-bunker',
    title: 'Бункер',
    meta: 'A4 книжный · до 16 игроков · цвет',
    text: 'Протокол ведущего для взрослой и детской игры: характеристики, голоса по раундам, итог.',
    orientation: 'portrait',
  },
]

export interface BlankVariant { bleed: boolean; cmyk: boolean }

export const blankHref = (slug: string, v: BlankVariant): string =>
  `/blanks/${slug}${v.bleed ? '-bleed' : ''}${v.cmyk ? '-cmyk' : ''}.pdf`

export const blankFileName = (b: Blank, v: BlankVariant): string => {
  const tags = [v.bleed && 'под обрез', v.cmyk && 'CMYK'].filter(Boolean).join(', ')
  return `Протокол — ${b.title} — TITAN KBR${tags ? ` (${tags})` : ''}.pdf`
}
