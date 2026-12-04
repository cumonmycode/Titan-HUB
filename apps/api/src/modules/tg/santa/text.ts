/** Тексты и кнопки Тайного Санты. callback_data: «ss:<действие>:<id игры или участника>». */
import type { SantaGame, SantaParticipant } from '@titan/database'
import { escapeHtml, type InlineButton, type ReplyMarkup } from '../../../lib/tgBot.js'
import { MIN_PLAYERS } from './draw.js'

export const SANTA_START = 'santa'
const NAMES_IN_POST = 60
const NAME_BUTTONS = 90

export interface View {
  text: string
  markup?: ReplyMarkup
}

const btn = (text: string, op: string, id: string): InlineButton => ({ text, callback_data: `ss:${op}:${id}` })
const rows = (...r: InlineButton[][]): ReplyMarkup => ({ inline_keyboard: r })

const dateLabel = (d: Date): string => d.toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'long' })
const priceLabel = (g: SantaGame): string => `от ${g.minPrice} ₽`
export const botLink = (username: string): string => `https://t.me/${username}?start=${SANTA_START}`
const personLink = (p: SantaParticipant): string => `<a href="tg://user?id=${p.tgId}">${escapeHtml(p.name)}</a>`
const wishLine = (p: SantaParticipant): string => (p.wish ? `«${escapeHtml(p.wish)}»` : 'не указаны')

/** Карточка в чате: правила, участники и кнопки. */
export function postView(g: SantaGame, list: SantaParticipant[], username: string | null): View {
  const names = list.slice(0, NAMES_IN_POST).map((p) => escapeHtml(p.name)).join(', ')
  const more = list.length > NAMES_IN_POST ? ` и ещё ${list.length - NAMES_IN_POST}` : ''
  const who = list.length ? `<b>Участвуют (${list.length}):</b> ${names}${more}` : 'Пока никого — будь первым!'
  const head = '🎅 <b>Тайный Санта</b>'
  if (g.status === 'cancelled') return { text: `${head}\n\nИгра отменена.`, markup: rows() }
  const rules = [
    `${head}\n`,
    'Каждый готовит подарок одному участнику. Кому — узнаёт только он сам, а от кого подарок — секрет.\n',
    `🎁 Подарок — <b>${priceLabel(g)}</b>`,
    `🎲 Жеребьёвка — <b>${dateLabel(g.drawAt)}</b>\n`,
  ]
  if (g.status === 'open') {
    return {
      text: [...rules, 'Жми «Участвую» — спрошу в личке, что тебе подарить.\n', who].join('\n'),
      markup: rows([btn('🎅 Участвую', 'in', g.id), btn('Не участвую', 'out', g.id)]),
    }
  }
  const state = g.status === 'review' ? 'Запись закрыта, скоро жеребьёвка.' : '✅ Жеребьёвка прошла.'
  const link = g.status === 'drawn' && username ? rows([{ text: '🎁 Кому я дарю?', url: botLink(username) }]) : rows()
  return { text: [...rules, `${state}\n`, who].join('\n'), markup: link }
}

export function reminderText(g: SantaGame, list: SantaParticipant[]): string {
  const silent = list.filter((p) => !p.dmOpen)
  return [
    `🎅 Завтра жеребьёвка Тайного Санты! Уже участвуют: ${list.length}. Кто ещё думает — самое время.`,
    silent.length ? `\n${silent.map(personLink).join(', ')} — откройте со мной личку кнопкой ниже, иначе не смогу прислать, кому вы дарите.` : '',
  ].filter(Boolean).join('\n')
}

export function drawnAnnouncement(count: number): string {
  return `🎲 Жеребьёвка Тайного Санты прошла! Участников: ${count}. Каждому написал в личку, кому он готовит подарок. Если сообщения нет — нажми кнопку.`
}

/** Личная карточка участника. */
export function personalView(g: SantaGame, p: SantaParticipant | null, recipient: SantaParticipant | null): View {
  if (!p || p.status === 'out') {
    return g.status === 'open'
      ? {
          text: `🎅 <b>Тайный Санта</b>\n\nПодарок — ${priceLabel(g)}, жеребьёвка — ${dateLabel(g.drawAt)}. Участвуешь?`,
          markup: rows([btn('🎅 Участвую', 'in', g.id), btn('Не участвую', 'out', g.id)]),
        }
      : { text: '🎅 Запись на Тайного Санту уже закрыта, тебя нет в списке участников.' }
  }
  if (g.status === 'drawn' && recipient) {
    return {
      text: [
        `🎁 Ты — Тайный Санта! Готовишь подарок: <b>${personLink(recipient)}</b>\n`,
        `<b>Пожелания:</b> ${wishLine(recipient)}`,
        `<b>Подарок:</b> ${priceLabel(g)}\n`,
        'Никому не говори 🤫 Вопрос подопечному передам анонимно.',
      ].join('\n'),
      markup: rows(
        [btn('❓ Спросить подопечного', 'ask', g.id)],
        [btn('💌 Написать моему Санте', 'san', g.id)],
        [btn('✍️ Мои пожелания', 'w', g.id), btn(p.readyAt ? '✅ Подарок готов' : 'Подарок готов', 'rd', g.id)],
      ),
    }
  }
  return {
    text: [
      '🎅 Ты участвуешь в Тайном Санте!\n',
      `<b>Твои пожелания:</b> ${wishLine(p)}`,
      `<b>Жеребьёвка:</b> ${dateLabel(g.drawAt)}. После неё напишу сюда, кому ты готовишь подарок.`,
    ].join('\n'),
    markup: g.status === 'open' ? rows([btn('✍️ Пожелания', 'w', g.id), btn('Не участвую', 'out', g.id)]) : rows([btn('✍️ Пожелания', 'w', g.id)]),
  }
}

export const cancelInput = (g: SantaGame, label = 'Отмена'): ReplyMarkup => rows([btn(label, 'wk', g.id)])

export const WISH_PROMPT = '✍️ Напиши одним сообщением, что тебе было бы приятно получить и чего точно не дарить. Это увидит только твой Санта.'

/** Список для организатора. Кто кому дарит, здесь не бывает никогда. */
export function organizerView(g: SantaGame, list: SantaParticipant[]): View {
  const lines = list.map((p, i) => `${i + 1}. ${personLink(p)}${p.wish ? ' 📝' : ''}${p.dmOpen ? '' : ' ⚠️'}`)
  const silent = list.some((p) => !p.dmOpen)
  const legend = [list.some((p) => p.wish) ? '📝 — написал пожелания' : '', silent ? '⚠️ — не открыл личку со мной: подопечного увидит, только когда откроет' : ''].filter(Boolean).join('\n')
  const body = `<b>Участники (${list.length}):</b>\n${lines.join('\n') || 'пока никого'}${legend ? `\n\n${legend}` : ''}`
  const enough = list.length >= MIN_PLAYERS
  const cancel = btn('Отменить игру', 'cx', g.id)
  if (g.status === 'open') {
    return {
      text: `🎅 <b>Тайный Санта: идёт запись</b>\n\n${body}\n\n${dateLabel(g.drawAt)} в 12:00 закрою запись и пришлю список на подтверждение.`,
      markup: rows([btn('Закрыть запись сейчас', 'cl', g.id)], [btn('🔄 Обновить', 'pn', g.id), cancel]),
    }
  }
  if (g.status === 'review') {
    return {
      text: `🎲 <b>Тайный Санта: проверь список</b>\n\n${body}\n\n${enough ? 'Пока не подтвердишь, никто не узнает, кому готовит подарок.' : `Для жеребьёвки нужно минимум ${MIN_PLAYERS} участника.`}`,
      markup: rows(
        ...(enough ? [[btn('✅ Подтвердить и разослать', 'go', g.id)]] : []),
        ...(list.length ? [[btn('Убрать участника', 'rl', g.id)]] : []),
        [btn('Продлить запись на день', 'op', g.id)],
        [cancel],
      ),
    }
  }
  if (g.status === 'drawn') {
    const got = list.filter((p) => p.deliveredAt).length
    const ready = list.filter((p) => p.readyAt).length
    return {
      text: `🎁 <b>Тайный Санта: жеребьёвка прошла</b>\n\nУзнали подопечного: ${got} из ${list.length}\nПодарок готов: ${ready} из ${list.length}\n\n${body}`,
      markup: rows([btn('🔄 Обновить', 'pn', g.id), btn('Участник выбыл', 'rl', g.id)], [cancel]),
    }
  }
  return { text: '🎅 Тайный Санта отменён.', markup: rows() }
}

export function removeListView(g: SantaGame, list: SantaParticipant[]): View {
  const buttons = list.slice(0, NAME_BUTTONS).map((p) => [btn(`✕ ${p.name.slice(0, 40)}`, 'rm', p.id)])
  return { text: g.status === 'drawn' ? 'Кто выбыл?' : 'Кого убрать из списка?', markup: rows(...buttons, [btn('← Назад', 'pn', g.id)]) }
}

export function removeConfirmView(g: SantaGame, p: SantaParticipant): View {
  return {
    text: `Исключить ${personLink(p)}? Его Санта получит нового подопечного, остальные пары не изменятся. Если подарок уже куплен, лучше сначала обсудить это в чате.`,
    markup: rows([btn('Да, исключить', 'rx', p.id)], [btn('← Назад', 'pn', g.id)]),
  }
}

export function cancelConfirmView(g: SantaGame): View {
  return { text: 'Отменить Тайного Санту? Список и пары пропадут, вернуть их нельзя.', markup: rows([btn('Да, отменить', 'cy', g.id)], [btn('← Назад', 'pn', g.id)]) }
}
