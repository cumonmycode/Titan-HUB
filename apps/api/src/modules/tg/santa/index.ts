/**
 * Тайный Санта — только в личке с Tai, в группах бот о нём молчит. Первое «Тайный санта»
 * от владельца открывает запись; дальше любой пишет эту фразу и получает условия с
 * кнопками. В день жеребьёвки запись закрывается, список уходит организатору в личку, и
 * только после его подтверждения участники узнают, кому готовят подарок.
 *
 * Пары и анонимная переписка идут мимо истории диалогов (tai_messages): её читают
 * сотрудники в «Диалогах Tai». Поэтому здесь нет ни appendMessage, ни вызовов ИИ.
 */
import type { SantaAwaiting, SantaGame, SantaParticipant } from '@titan/database'
import { escapeHtml } from '../../../lib/tgBot.js'
import type { TgClub } from '../club.js'
import { displayName, whoIs, type TgPerson } from '../identity.js'
import type { TgCallbackQuery, TgMessage } from '../types.js'
import { isSantaPhrase, MIN_PRICE, nextDrawAt, nextNoon } from './draw.js'
import * as repo from './repo.js'
import { deliverPending, sendPersonal, sendView } from './service.js'
import { cancelConfirmView, cancelInput, organizerView, personalView, removeConfirmView, removeListView, SANTA_START, WISH_PROMPT, type View } from './text.js'

export { santaTick } from './service.js'

const UUID_RE = /^[0-9a-f-]{36}$/i
const TEXT_MAX = 1000

const entry = (person: TgPerson) => ({ tgId: person.tgId, profileId: person.profile?.id ?? null, name: displayName(person).slice(0, 80) })

// ─── Запуск ──────────────────────────────────────────────────────────────────

/** Первое «Тайный санта» от владельца в личке открывает запись. */
async function launch(club: TgClub, person: TgPerson): Promise<SantaGame | null> {
  const game = await repo.createGame(club.db, { organizerTgId: person.tgId, minPrice: MIN_PRICE, drawAt: nextDrawAt(new Date()) })
  return game ?? repo.activeGame(club.db)
}

// ─── Личка: карточка, пожелания, анонимная переписка ─────────────────────────

async function showMine(club: TgClub, game: SantaGame, person: TgPerson): Promise<void> {
  const p = await repo.participantByTg(club.db, game.id, person.tgId)
  if (p?.status === 'in') {
    await sendPersonal(club, game, p)
    if (game.status === 'open' && !p.wish) await askWish(club, game, p)
  } else {
    // Записаться может и тот, чей Telegram не привязан к карточке: список проверяет организатор.
    await sendView(club, person.tgId, personalView(game, p, null))
  }
  if (game.organizerTgId === person.tgId) await sendView(club, person.tgId, organizerView(game, await repo.players(club.db, game.id)))
}

async function askWish(club: TgClub, game: SantaGame, p: SantaParticipant): Promise<void> {
  await repo.setAwaiting(club.db, p.id, 'wish')
  await club.bot.send(p.tgId, WISH_PROMPT, { markup: cancelInput(game, p.wish ? 'Отмена' : 'Пропустить') })
}

async function relay(club: TgClub, game: SantaGame, p: SantaParticipant, kind: 'ask' | 'santa', text: string): Promise<boolean> {
  const target = kind === 'ask' ? (p.recipientId ? await repo.participantById(club.db, p.recipientId) : null) : await repo.santaOf(club.db, p)
  if (!target) return false
  const head = kind === 'ask' ? '🎅 Твой Тайный Санта спрашивает:' : '💌 Сообщение от твоего подопечного:'
  const back = kind === 'ask' ? { text: 'Ответить Санте', op: 'san' } : { text: 'Ответить подопечному', op: 'ask' }
  const sent = await club.bot.send(target.tgId, `${head}\n\n${escapeHtml(text)}`, {
    html: true, markup: { inline_keyboard: [[{ text: back.text, callback_data: `ss:${back.op}:${game.id}` }]] },
  })
  return sent.ok
}

async function saveWish(club: TgClub, game: SantaGame, p: SantaParticipant, wish: string): Promise<void> {
  await repo.patchParticipant(club.db, p.id, { wish })
  await club.bot.send(p.tgId, `Записал 🎁\n\n«${escapeHtml(wish)}»`, { html: true, markup: { inline_keyboard: [[{ text: '✍️ Изменить', callback_data: `ss:w:${game.id}` }]] } })
  if (game.status !== 'drawn') return
  const santa = await repo.santaOf(club.db, p)
  if (santa) await club.bot.send(santa.tgId, `✍️ Твой подопечный обновил пожелания:\n\n«${escapeHtml(wish)}»`, { html: true })
}

async function onAwaited(club: TgClub, game: SantaGame, p: SantaParticipant, awaiting: SantaAwaiting, text: string): Promise<void> {
  if (!text) {
    await club.bot.send(p.tgId, 'Пришли, пожалуйста, текстом — так сообщение останется анонимным.', { markup: cancelInput(game) })
    return
  }
  if (text.length > TEXT_MAX) {
    await club.bot.send(p.tgId, `Слишком длинно — уложись в ${TEXT_MAX} символов.`, { markup: cancelInput(game) })
    return
  }
  await repo.setAwaiting(club.db, p.id, null)
  if (awaiting === 'wish') {
    await saveWish(club, game, p, text)
    return
  }
  const ok = await relay(club, game, p, awaiting, text)
  await club.bot.send(p.tgId, ok ? 'Передал анонимно 🤫' : 'Не получилось передать: похоже, человек закрыл личку со мной. Попробуй позже.')
}

/** Личные сообщения Тайного Санты. true — обработано, в разговор с Tai не идёт. */
export async function handleSantaPrivate(club: TgClub, person: TgPerson, msg: TgMessage, text: string): Promise<boolean> {
  const asked = text === `/start ${SANTA_START}` || isSantaPhrase(text)
  const active = await repo.activeGame(club.db)
  const game = active ?? (asked && person.profile?.role === 'owner' ? await launch(club, person) : null)
  if (!game) {
    if (!asked) return false
    await club.bot.send(msg.chat.id, '🎅 Запись на Тайного Санту сейчас не идёт.')
    return true
  }
  if (asked) {
    await showMine(club, game, person)
    return true
  }
  if (text.startsWith('/')) return false
  const p = await repo.participantByTg(club.db, game.id, person.tgId)
  const awaiting = p && repo.awaitingOf(p)
  if (!p || !awaiting) return false
  await onAwaited(club, game, p, awaiting, text)
  return true
}

// ─── Кнопки ──────────────────────────────────────────────────────────────────

async function onJoin(club: TgClub, cq: TgCallbackQuery, game: SantaGame, person: TgPerson): Promise<void> {
  const r = await repo.join(club.db, game.id, entry(person))
  if (r.kind === 'closed') return club.bot.answerCallback(cq.id, 'Запись уже закрыта', { alert: true })
  if (r.kind === 'other_account') return club.bot.answerCallback(cq.id, 'Ты уже участвуешь с другого аккаунта', { alert: true })
  if (r.kind === 'already' && r.participant.dmOpen) return club.bot.answerCallback(cq.id, 'Ты уже участвуешь 🎅')
  const sent = await sendPersonal(club, game, r.participant)
  if (!sent.ok) return club.bot.answerCallback(cq.id, 'Не получилось ответить — попробуй ещё раз', { alert: true })
  await club.bot.answerCallback(cq.id, 'Ты участвуешь! 🎅')
  if (!r.participant.wish) await askWish(club, game, r.participant)
}

async function onLeave(club: TgClub, cq: TgCallbackQuery, game: SantaGame, person: TgPerson): Promise<void> {
  const r = await repo.leave(club.db, game.id, entry(person))
  if (r === 'closed') return club.bot.answerCallback(cq.id, 'Запись закрыта — напиши организатору', { alert: true })
  await club.bot.answerCallback(cq.id, 'Понял')
  await showView(club, cq, {
    text: '🎅 Понял, в Тайном Санте ты не участвуешь. Передумаешь до жеребьёвки — нажми кнопку.',
    markup: { inline_keyboard: [[{ text: '🎅 Участвую', callback_data: `ss:in:${game.id}` }]] },
  })
}

const INPUT_PROMPT: Record<'ask' | 'santa', string> = {
  ask: '❓ Напиши вопрос подопечному — передам без твоего имени.',
  santa: '💌 Напиши сообщение своему Санте — передам. Кто он, останется секретом.',
}

/** Кнопки участника в личке. */
async function onParticipant(club: TgClub, cq: TgCallbackQuery, game: SantaGame, p: SantaParticipant, op: string): Promise<void> {
  if (op === 'w') {
    await club.bot.answerCallback(cq.id)
    await askWish(club, game, p)
    return
  }
  if (op === 'wk') {
    await repo.setAwaiting(club.db, p.id, null)
    await club.bot.answerCallback(cq.id, 'Хорошо')
    if (cq.message) await club.bot.edit(cq.message.chat.id, cq.message.message_id, 'Хорошо. Вернуться можно в любой момент — напиши мне «Тайный санта».')
    return
  }
  if (game.status !== 'drawn' || !p.recipientId) return club.bot.answerCallback(cq.id, 'Это будет доступно после жеребьёвки')
  if (op === 'rd') {
    const readyAt = p.readyAt ? null : new Date()
    await repo.patchParticipant(club.db, p.id, { readyAt })
    await club.bot.answerCallback(cq.id, readyAt ? 'Отлично, подарок готов! 🎁' : 'Отметку снял')
    await showView(club, cq, personalView(game, { ...p, readyAt }, await repo.participantById(club.db, p.recipientId)))
    return
  }
  const kind = op === 'ask' ? 'ask' : 'santa'
  await repo.setAwaiting(club.db, p.id, kind)
  await club.bot.answerCallback(cq.id)
  await club.bot.send(p.tgId, INPUT_PROMPT[kind], { markup: cancelInput(game) })
}

async function showView(club: TgClub, cq: TgCallbackQuery, view: View): Promise<void> {
  if (cq.message) await club.bot.edit(cq.message.chat.id, cq.message.message_id, view.text, { html: true, markup: view.markup })
}

async function showPanel(club: TgClub, cq: TgCallbackQuery, gameId: string): Promise<void> {
  const game = await repo.gameById(club.db, gameId)
  if (game) await showView(club, cq, organizerView(game, await repo.players(club.db, gameId)))
}

async function confirmDraw(club: TgClub, cq: TgCallbackQuery, gameId: string): Promise<void> {
  const r = await repo.draw(club.db, gameId)
  if (!r.ok) {
    await club.bot.answerCallback(cq.id, r.reason === 'few' ? 'Участников слишком мало' : 'Жеребьёвка уже проведена или список изменился', { alert: true })
    return showPanel(club, cq, gameId)
  }
  await club.bot.answerCallback(cq.id, 'Жеребьёвка проведена, рассылаю 🎲')
  const game = (await repo.gameById(club.db, gameId))!
  await deliverPending(club, game)
  await showPanel(club, cq, gameId)
}

async function removeOne(club: TgClub, cq: TgCallbackQuery, game: SantaGame, p: SantaParticipant): Promise<void> {
  const r = await repo.removePlayer(club.db, game.id, p.id)
  if (!r.ok) {
    await club.bot.answerCallback(cq.id, r.reason === 'few' ? 'Останется слишком мало участников — можно только отменить игру' : 'Список уже изменился', { alert: true })
    return showPanel(club, cq, game.id)
  }
  await club.bot.answerCallback(cq.id, 'Убрал из списка')
  if (p.dmOpen) await club.bot.send(p.tgId, '🎅 Организатор убрал тебя из списка Тайного Санты. Если это ошибка — напиши ему.')
  if (r.newSanta) {
    if (r.newSanta.dmOpen) await club.bot.send(r.newSanta.tgId, '🔄 Твой подопечный выбыл из игры. Теперь у тебя другой — смотри ниже.')
    await deliverPending(club, game)
  }
  await showPanel(club, cq, game.id)
}

async function cancelGame(club: TgClub, cq: TgCallbackQuery, game: SantaGame): Promise<void> {
  const list = await repo.players(club.db, game.id)
  const cancelled = await repo.moveGame(club.db, game.id, ['open', 'review', 'drawn'], 'cancelled')
  await club.bot.answerCallback(cq.id, cancelled ? 'Игра отменена' : 'Игра уже закончилась')
  if (!cancelled) return
  await showPanel(club, cq, game.id)
  for (const p of list) if (p.dmOpen) await club.bot.send(p.tgId, '🎅 Организатор отменил Тайного Санту.')
}

/** Кнопки организатора (список, подтверждение, отмена). */
async function onOrganizer(club: TgClub, cq: TgCallbackQuery, game: SantaGame, op: string): Promise<void> {
  switch (op) {
    case 'go':
      return confirmDraw(club, cq, game.id)
    case 'cl': {
      const closed = await repo.moveGame(club.db, game.id, ['open'], 'review', { reviewSentAt: new Date() })
      await club.bot.answerCallback(cq.id, closed ? 'Запись закрыта — проверь список' : 'Запись уже закрыта')
      return showPanel(club, cq, game.id)
    }
    case 'op': {
      const opened = await repo.moveGame(club.db, game.id, ['review'], 'open', { drawAt: new Date(Math.max(nextNoon(new Date(), 1).getTime(), game.drawAt.getTime())), reviewSentAt: null })
      await club.bot.answerCallback(cq.id, opened ? 'Запись снова открыта' : 'Уже нельзя')
      return showPanel(club, cq, game.id)
    }
    case 'rl':
      await club.bot.answerCallback(cq.id)
      return showView(club, cq, removeListView(game, await repo.players(club.db, game.id)))
    case 'cx':
      await club.bot.answerCallback(cq.id)
      return showView(club, cq, cancelConfirmView(game))
    case 'cy':
      return cancelGame(club, cq, game)
    default:
      await club.bot.answerCallback(cq.id)
      return showPanel(club, cq, game.id)
  }
}

const PARTICIPANT_OPS = new Set(['w', 'wk', 'ask', 'san', 'rd'])
const REMOVE_OPS = new Set(['rm', 'rx'])

/** Кнопки «ss:…». */
export async function onSantaCallback(club: TgClub, cq: TgCallbackQuery, op: string, id: string): Promise<void> {
  const target = UUID_RE.test(id) && REMOVE_OPS.has(op) ? await repo.participantById(club.db, id) : null
  const gameId = REMOVE_OPS.has(op) ? target?.gameId : id
  const game = gameId && UUID_RE.test(gameId) ? await repo.gameById(club.db, gameId) : null
  if (!game || game.status === 'cancelled' || game.status === 'done') return club.bot.answerCallback(cq.id, 'Эта игра уже закончилась')

  if (op === 'in' || op === 'out') {
    const person = await whoIs(club.db, cq.from)
    return op === 'in' ? onJoin(club, cq, game, person) : onLeave(club, cq, game, person)
  }
  const tgId = String(cq.from.id)
  if (PARTICIPANT_OPS.has(op)) {
    const p = await repo.participantByTg(club.db, game.id, tgId)
    if (p?.status !== 'in') return club.bot.answerCallback(cq.id, 'Ты не участвуешь в игре')
    return onParticipant(club, cq, game, p, op)
  }
  if (game.organizerTgId !== tgId) return club.bot.answerCallback(cq.id, 'Это кнопка организатора')
  if (!target) return onOrganizer(club, cq, game, op)
  // После жеребьёвки исключение меняет пару — переспрашиваем.
  if (op === 'rm' && game.status === 'drawn') {
    await club.bot.answerCallback(cq.id)
    return showView(club, cq, removeConfirmView(game, target))
  }
  return removeOne(club, cq, game, target)
}
