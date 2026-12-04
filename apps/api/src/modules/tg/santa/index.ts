/**
 * Тайный Санта — только в личке с Tai, в группах бот о нём молчит. Первое «Тайный санта»
 * от управляющего открывает запись; дальше любой пишет эту фразу и получает условия с
 * кнопками. В день жеребьёвки запись закрывается, список уходит организатору в личку: он
 * проводит жеребьёвку, смотрит и правит пары в HUB и только потом рассылает их участникам.
 *
 * Пары и анонимная переписка идут мимо истории диалогов (tai_messages): её читают
 * сотрудники в «Диалогах Tai». Поэтому здесь нет ни appendMessage, ни вызовов ИИ.
 */
import type { SantaAwaiting, SantaGame, SantaParticipant } from '@titan/database'
import type { TgClub } from '../club.js'
import { displayName, whoIs, type TgPerson } from '../identity.js'
import type { TgCallbackQuery, TgMessage } from '../types.js'
import { isSantaPhrase, MIN_PRICE, nextDrawAt, nextNoon } from './draw.js'
import * as repo from './repo.js'
import { approveAndSend, notifyChanged, sendPersonal, sendView } from './service.js'
import { cancelConfirmView, cancelInput, declinedView, MSG, organizerView, personalView, relayView, removeConfirmView, removeListView, SANTA_START, type View } from './text.js'

export { santaTick } from './service.js'

const UUID_RE = /^[0-9a-f-]{36}$/i
const TEXT_MAX = 1000

const entry = (person: TgPerson) => ({ tgId: person.tgId, profileId: person.profile?.id ?? null, name: displayName(person).slice(0, 80) })

// ─── Запуск ──────────────────────────────────────────────────────────────────

/** Первое «Тайный санта» от управляющего в личке открывает запись. */
async function launch(club: TgClub, person: TgPerson): Promise<SantaGame | null> {
  const game = await repo.createGame(club.db, { organizerTgId: person.tgId, minPrice: MIN_PRICE, drawAt: nextDrawAt(new Date()) })
  return game ?? repo.activeGame(club.db)
}

// ─── Личка: карточка и анонимная переписка ───────────────────────────────────

async function showMine(club: TgClub, game: SantaGame, person: TgPerson): Promise<void> {
  const p = await repo.participantByTg(club.db, game.id, person.tgId)
  if (p?.status === 'in') {
    await sendPersonal(club, game, p)
  } else {
    // Записаться может и тот, чей Telegram не привязан к карточке: список проверяет организатор.
    await sendView(club, person.tgId, personalView(game, p, null))
  }
  if (game.organizerTgId === person.tgId) await sendView(club, person.tgId, organizerView(game, await repo.players(club.db, game.id)))
}

async function relay(club: TgClub, game: SantaGame, p: SantaParticipant, kind: 'ask' | 'santa', text: string): Promise<boolean> {
  const target = kind === 'ask' ? (p.recipientId ? await repo.participantById(club.db, p.recipientId) : null) : await repo.santaOf(club.db, p)
  if (!target) return false
  const sent = await sendView(club, target.tgId, relayView(game, kind, text))
  return sent.ok
}

async function onAwaited(club: TgClub, game: SantaGame, p: SantaParticipant, awaiting: SantaAwaiting, text: string): Promise<void> {
  if (!text) {
    await club.bot.send(p.tgId, MSG.textOnly, { html: true, markup: cancelInput(game) })
    return
  }
  if (text.length > TEXT_MAX) {
    await club.bot.send(p.tgId, MSG.tooLong(TEXT_MAX), { html: true, markup: cancelInput(game) })
    return
  }
  await repo.setAwaiting(club.db, p.id, null)
  const ok = await relay(club, game, p, awaiting, text)
  await club.bot.send(p.tgId, ok ? MSG.relayed : MSG.relayFailed, { html: true })
}

/** Личные сообщения Тайного Санты. true — обработано, в разговор с Tai не идёт. */
export async function handleSantaPrivate(club: TgClub, person: TgPerson, msg: TgMessage, text: string): Promise<boolean> {
  const asked = text === `/start ${SANTA_START}` || isSantaPhrase(text)
  const active = await repo.activeGame(club.db)
  const game = active ?? (asked && (await repo.isManager(club.db, person.profile?.id)) ? await launch(club, person) : null)
  if (!game) {
    if (!asked) return false
    await club.bot.send(msg.chat.id, MSG.noGame, { html: true })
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
}

async function onLeave(club: TgClub, cq: TgCallbackQuery, game: SantaGame, person: TgPerson): Promise<void> {
  const r = await repo.leave(club.db, game.id, entry(person))
  if (r === 'closed') return club.bot.answerCallback(cq.id, 'Запись закрыта — напиши организатору', { alert: true })
  await club.bot.answerCallback(cq.id, 'Понял')
  await showView(club, cq, declinedView(game))
}

/** Кнопки участника в личке. */
async function onParticipant(club: TgClub, cq: TgCallbackQuery, game: SantaGame, p: SantaParticipant, op: string): Promise<void> {
  if (op === 'wk') {
    await repo.setAwaiting(club.db, p.id, null)
    await club.bot.answerCallback(cq.id, 'Хорошо')
    await showView(club, cq, { text: MSG.inputCancelled })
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
  await club.bot.send(p.tgId, kind === 'ask' ? MSG.askPrompt : MSG.santaPrompt, { html: true, markup: cancelInput(game) })
}

async function showView(club: TgClub, cq: TgCallbackQuery, view: View): Promise<void> {
  if (cq.message) await club.bot.edit(cq.message.chat.id, cq.message.message_id, view.text, { html: true, markup: view.markup })
}

async function showPanel(club: TgClub, cq: TgCallbackQuery, gameId: string): Promise<void> {
  const game = await repo.gameById(club.db, gameId)
  if (game) await showView(club, cq, organizerView(game, await repo.players(club.db, gameId)))
}

const DRAW_ERROR: Record<'state' | 'few', string> = { state: 'Список уже изменился', few: 'Сначала нужна жеребьёвка и минимум трое участников' }

async function runDraw(club: TgClub, cq: TgCallbackQuery, gameId: string): Promise<void> {
  const r = await repo.drawPairs(club.db, gameId)
  await club.bot.answerCallback(cq.id, r === 'ok' ? '🎲 Жеребьёвка проведена — пары в HUB' : DRAW_ERROR[r], { alert: r !== 'ok' })
  return showPanel(club, cq, gameId)
}

async function sendAll(club: TgClub, cq: TgCallbackQuery, gameId: string): Promise<void> {
  const r = await approveAndSend(club, gameId)
  await club.bot.answerCallback(cq.id, r === 'ok' ? '✉️ Разослал всем' : DRAW_ERROR[r], { alert: r !== 'ok' })
  return showPanel(club, cq, gameId)
}

async function removeOne(club: TgClub, cq: TgCallbackQuery, game: SantaGame, p: SantaParticipant): Promise<void> {
  const r = await repo.removePlayer(club.db, game.id, p.id)
  if (!r.ok) {
    await club.bot.answerCallback(cq.id, r.reason === 'few' ? 'Останется слишком мало участников — можно только отменить игру' : 'Список уже изменился', { alert: true })
    return showPanel(club, cq, game.id)
  }
  await club.bot.answerCallback(cq.id, 'Убрал из списка')
  if (p.dmOpen) await club.bot.send(p.tgId, MSG.removed, { html: true })
  await notifyChanged(club, r.game, r.changed)
  await showPanel(club, cq, game.id)
}

async function cancelGame(club: TgClub, cq: TgCallbackQuery, game: SantaGame): Promise<void> {
  const list = await repo.players(club.db, game.id)
  const cancelled = await repo.cancelGame(club.db, game.id)
  await club.bot.answerCallback(cq.id, cancelled ? 'Игра отменена' : 'Игра уже закончилась')
  if (!cancelled) return
  await showPanel(club, cq, game.id)
  for (const p of list) if (p.dmOpen) await club.bot.send(p.tgId, MSG.cancelled, { html: true })
}

/** Кнопки организатора (список, подтверждение, отмена). */
async function onOrganizer(club: TgClub, cq: TgCallbackQuery, game: SantaGame, op: string): Promise<void> {
  switch (op) {
    case 'go':
      return sendAll(club, cq, game.id)
    case 'dr':
      return runDraw(club, cq, game.id)
    case 'cl': {
      const closed = await repo.closeEntry(club.db, game.id, { onlyIfDue: false })
      if (closed) await repo.markReviewSent(club.db, game.id)
      await club.bot.answerCallback(cq.id, closed ? 'Запись закрыта — проверь список' : 'Запись уже закрыта')
      return showPanel(club, cq, game.id)
    }
    case 'op': {
      const opened = await repo.reopenEntry(club.db, game.id, new Date(Math.max(nextNoon(new Date(), 1).getTime(), game.drawAt.getTime())))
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

const PARTICIPANT_OPS = new Set(['wk', 'ask', 'san', 'rd'])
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
