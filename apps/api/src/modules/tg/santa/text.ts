/**
 * Тексты и кнопки Тайного Санты — все здесь, в одном новогоднем стиле: шапка со снежинками,
 * праздничная подпись. callback_data: «ss:<действие>:<id игры или участника>».
 */
import type { SantaGame, SantaParticipant } from '@titan/database'
import { escapeHtml, type InlineButton, type ReplyMarkup } from '../../../lib/tgBot.js'
import { MIN_PLAYERS } from './draw.js'

export const SANTA_START = 'santa'
const NAME_BUTTONS = 90

export interface View {
  text: string
  markup?: ReplyMarkup
}

const btn = (text: string, op: string, id: string): InlineButton => ({ text, callback_data: `ss:${op}:${id}` })
const rows = (...r: InlineButton[][]): ReplyMarkup => ({ inline_keyboard: r })

const HEAD = '❄️🎄 <b>ТАЙНЫЙ САНТА</b> 🎄❄️'
/** Сообщение с праздничной шапкой; пустые строки между абзацами. */
const festive = (...paragraphs: string[]): string => [HEAD, ...paragraphs.filter(Boolean)].join('\n\n')
const quote = (text: string): string => `<blockquote>${escapeHtml(text)}</blockquote>`

const dateLabel = (d: Date): string => d.toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'long' })
const priceLabel = (g: SantaGame): string => `от ${g.minPrice} ₽`
export const botLink = (username: string): string => `https://t.me/${username}?start=${SANTA_START}`
const personLink = (p: SantaParticipant): string => `<a href="tg://user?id=${p.tgId}">${escapeHtml(p.name)}</a>`

// ─── Участнику ───────────────────────────────────────────────────────────────

function inviteView(g: SantaGame): View {
  return {
    text: festive(
      '✨ Хо-хо-хо! Время новогодних чудес: каждый станет Сантой для одного участника. Кому ты даришь — знаешь только ты, а кто дарит тебе — секрет до самого праздника 🤫',
      `🎁 Подарок — <b>${priceLabel(g)}</b>\n🎲 Жеребьёвка — <b>${dateLabel(g.drawAt)}</b>`,
      '🎅 Ну что, запрягаем оленей?',
    ),
    markup: rows([btn('🎅 Участвую', 'in', g.id), btn('❄️ Не участвую', 'out', g.id)]),
  }
}

/** Личная карточка участника. */
export function personalView(g: SantaGame, p: SantaParticipant | null, recipient: SantaParticipant | null): View {
  if (!p || p.status === 'out') {
    return g.status === 'open' ? inviteView(g) : { text: festive('🛷 Сани уже улетели: запись закрыта, и тебя нет в списке участников.') }
  }
  if (g.status === 'drawn' && recipient) {
    return {
      text: festive(
        '🔔 Динь-динь! Эльфы вытянули имя, и теперь ты — Тайный Санта.',
        `🎁 Ты готовишь подарок для:\n✨ <b>${personLink(recipient)}</b> ✨`,
        `💝 Подарок — <b>${priceLabel(g)}</b>`,
        '🤫 Никому ни слова! Если нужна подсказка, спроси подопечного — передам анонимно.',
      ),
      markup: rows(
        [btn('❓ Спросить подопечного', 'ask', g.id)],
        [btn('💌 Написать моему Санте', 'san', g.id)],
        [btn(p.readyAt ? '✅ Подарок готов' : '🎁 Подарок готов', 'rd', g.id)],
      ),
    }
  }
  return {
    text: festive(
      '🎅 Ты в игре! Твоё имя уже в волшебном мешке.',
      `🎁 Подарок — <b>${priceLabel(g)}</b>\n🎲 Жеребьёвка — <b>${dateLabel(g.drawAt)}</b>`,
      '✉️ После неё пришлю сюда, для кого ты готовишь подарок.',
    ),
    markup: g.status === 'open' ? rows([btn('❄️ Не участвую', 'out', g.id)]) : undefined,
  }
}

export const declinedView = (g: SantaGame): View => ({
  text: festive('⛄ Хорошо, в этот раз без тебя. Передумаешь до жеребьёвки — жми кнопку, место в санях найдётся!'),
  markup: rows([btn('🎅 Участвую', 'in', g.id)]),
})

export const cancelInput = (g: SantaGame): ReplyMarkup => rows([btn('Отмена', 'wk', g.id)])

/** Сообщение подопечному (ask) или Санте (santa) без имени отправителя. */
export function relayView(g: SantaGame, kind: 'ask' | 'santa', text: string): View {
  return kind === 'ask'
    ? { text: festive('🎅 Твой Тайный Санта спрашивает:', quote(text)), markup: rows([btn('💌 Ответить Санте', 'san', g.id)]) }
    : { text: festive('💌 Письмо от твоего подопечного:', quote(text)), markup: rows([btn('🎅 Ответить подопечному', 'ask', g.id)]) }
}

/** Короткие сообщения и подписи. */
export const MSG = {
  noGame: festive('🌙 Санта ещё спит: запись пока не идёт.'),
  askPrompt: festive('❓ Напиши вопрос подопечному одним сообщением — эльфы передадут без твоего имени.'),
  santaPrompt: festive('💌 Напиши письмо своему Санте одним сообщением — передам. Кто он, останется тайной.'),
  textOnly: festive('✍️ Пришли текстом, пожалуйста: так сообщение останется анонимным.'),
  tooLong: (max: number): string => festive(`📜 Свиток слишком длинный — уложись в ${max} символов.`),
  relayed: festive('🦌 Олени домчали: передал анонимно 🤫'),
  relayFailed: festive('🌨 Метель! Передать не вышло: похоже, человек закрыл личку со мной. Попробуй позже.'),
  inputCancelled: festive('👌 Хорошо. Понадобится карточка — напиши мне «Тайный санта».'),
  removed: festive('🛷 Организатор убрал тебя из списка. Если это ошибка — напиши ему.'),
  changed: festive('🔄 Эльфы перепутали мешки: теперь у тебя другой подопечный. Смотри следующее сообщение 👇'),
  cancelled: festive('🌨 Организатор отменил игру. С наступающим Новым годом! 🎄'),
} as const

// ─── Организатору ────────────────────────────────────────────────────────────

/** Управление игрой. Пары смотрят и переставляют в HUB, здесь их нет. */
export function organizerView(g: SantaGame, list: SantaParticipant[]): View {
  const lines = list.map((p, i) => `${i + 1}. ${personLink(p)}${p.dmOpen ? '' : ' ⚠️'}`)
  const body = `🎅 <b>Участники (${list.length}):</b>\n${lines.join('\n') || 'пока никого'}`
  const legend = list.some((p) => !p.dmOpen) ? '⚠️ — закрыл личку со мной: подопечного увидит, только когда откроет' : ''
  const cancel = btn('Отменить игру', 'cx', g.id)
  if (g.status === 'open') {
    return {
      text: festive('📝 <b>Идёт запись</b>', body, legend, `🎲 ${dateLabel(g.drawAt)} в 12:00 закрою запись и пришлю список на проверку.`),
      markup: rows([btn('Закрыть запись сейчас', 'cl', g.id)], [btn('🔄 Обновить', 'pn', g.id), cancel]),
    }
  }
  if (g.status === 'review') return reviewView(g, list, body, legend, cancel)
  if (g.status === 'drawn') {
    const got = list.filter((p) => p.deliveredAt).length
    const ready = list.filter((p) => p.readyAt).length
    return {
      text: festive('✉️ <b>Пары разосланы</b>', `🔔 Узнали подопечного: ${got} из ${list.length}\n🎁 Подарок готов: ${ready} из ${list.length}`, body, legend),
      markup: rows([btn('🔄 Обновить', 'pn', g.id), btn('Участник выбыл', 'rl', g.id)], [cancel]),
    }
  }
  return { text: festive('🌨 Игра отменена.'), markup: rows() }
}

function reviewView(g: SantaGame, list: SantaParticipant[], body: string, legend: string, cancel: InlineButton): View {
  const paired = list.length > 0 && list.every((p) => p.recipientId)
  const enough = list.length >= MIN_PLAYERS
  const next = !enough
    ? `Для жеребьёвки нужно минимум ${MIN_PLAYERS} участника.`
    : paired
      ? '🎲 Жеребьёвка проведена. Пары видишь только ты: HUB → «Тайный Санта» → «Пары», там же можно их поменять. Всё верно — рассылай, до этого участники ничего не узнают.'
      : 'Проверь список и проводи жеребьёвку. Участникам пока ничего не уйдёт.'
  return {
    text: festive(paired ? '🎲 <b>Проверь пары</b>' : '📜 <b>Проверь список</b>', body, legend, next),
    markup: rows(
      ...(enough && paired ? [[btn('✉️ Разослать всем', 'go', g.id)], [btn('🎲 Перемешать заново', 'dr', g.id)]] : []),
      ...(enough && !paired ? [[btn('🎲 Провести жеребьёвку', 'dr', g.id)]] : []),
      ...(list.length ? [[btn('Убрать участника', 'rl', g.id)]] : []),
      [btn('Продлить запись на день', 'op', g.id)],
      [cancel],
    ),
  }
}

export function removeListView(g: SantaGame, list: SantaParticipant[]): View {
  const buttons = list.slice(0, NAME_BUTTONS).map((p) => [btn(`✕ ${p.name.slice(0, 40)}`, 'rm', p.id)])
  return { text: festive(g.status === 'drawn' ? 'Кто выбыл?' : 'Кого убрать из списка?'), markup: rows(...buttons, [btn('← Назад', 'pn', g.id)]) }
}

export function removeConfirmView(g: SantaGame, p: SantaParticipant): View {
  return {
    text: festive(`Исключить ${personLink(p)}? Его Санта получит нового подопечного, остальные пары почти не изменятся. Если подарок уже куплен, лучше сначала договориться.`),
    markup: rows([btn('Да, исключить', 'rx', p.id)], [btn('← Назад', 'pn', g.id)]),
  }
}

export function cancelConfirmView(g: SantaGame): View {
  return { text: festive('Отменить игру? Список и пары пропадут, вернуть их нельзя.'), markup: rows([btn('Да, отменить', 'cy', g.id)], [btn('← Назад', 'pn', g.id)]) }
}
