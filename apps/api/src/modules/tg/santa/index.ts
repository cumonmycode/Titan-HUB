/**
 * Тайный Санта в Telegram. Владелец пишет в чате «Тайный санта» — Tai публикует правила
 * с кнопками. В день жеребьёвки запись закрывается, список уходит организатору в личку, и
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
import { announceDrawn, deliverPending, publishPost, refreshPosts, refreshSoon, sendPersonal, sendView } from './service.js'
import { botLink, cancelConfirmView, cancelInput, organizerView, personalView, removeConfirmView, removeListView, SANTA_START, WISH_PROMPT, type View } from './text.js'

export { santaTick } from './service.js'

const UUID_RE = /^[0-9a-f-]{36}$/i
const TEXT_MAX = 1000
const REPOST_GAP_MS = 10 * 60_000
const lastRepost = new Map<string, number>()

const entry = (person: TgPerson) => ({ tgId: person.tgId, profileId: person.profile?.id ?? null, name: displayName(person).slice(0, 80) })

// ─── Чат: фраза-активатор ────────────────────────────────────────────────────

async function launch(club: TgClub, msg: TgMessage): Promise<void> {
  const reply = { threadId: msg.message_thread_id ?? null, replyTo: msg.message_id }
  const organizer = String(msg.from!.id)
  const game = await repo.createGame(club.db, { organizerTgId: organizer, minPrice: MIN_PRICE, drawAt: nextDrawAt(new Date()) })
  if (!game) return
  // Список на подтверждение придёт в личку — убеждаемся, что туда можно писать.
  const dm = await sendView(club, organizer, organizerView(game, []))
  if (!dm.ok) {
    await repo.deleteGame(club.db, game.id)
    const username = await club.bot.username()
    await club.bot.send(msg.chat.id, 'Сначала открой со мной личку — туда я пришлю список перед жеребьёвкой. Потом напиши «Тайный санта» ещё раз.', {
      ...reply, markup: username ? { inline_keyboard: [[{ text: 'Открыть личку', url: botLink(username) }]] } : undefined,
    })
    return
  }
  if (!(await publishPost(club, game, msg.chat.id, reply.threadId))) {
    await repo.deleteGame(club.db, game.id)
    await club.bot.send(organizer, 'Не получилось опубликовать Тайного Санту в чате — проверь, что мне можно там писать, и попробуй ещё раз.')
  }
}

/** «Тайный санта» в группе. true — сообщение обработано. */
export async function handleSantaGroup(club: TgClub, msg: TgMessage): Promise<boolean> {
  if (!msg.from || !isSantaPhrase(msg.text)) return false
  const game = await repo.activeGame(club.db)
  const person = await whoIs(club.db, msg.from)
  const owner = person.profile?.role === 'owner'
  if (!game) {
    if (!owner) return false
    await launch(club, msg)
    return true
  }
  // Игра уже идёт: показываем карточку ещё раз, но участникам — не чаще раза в 10 минут.
  const key = String(msg.chat.id)
  const known = game.posts.some((p) => p.chatId === key)
  if (!owner && (!known || Date.now() - (lastRepost.get(key) ?? 0) < REPOST_GAP_MS)) return true
  lastRepost.set(key, Date.now())
  await publishPost(club, game, msg.chat.id, msg.message_thread_id ?? null)
  return true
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
  const game = await repo.activeGame(club.db)
  if (!game) {
    if (!asked) return false
    await club.bot.send(msg.chat.id, person.profile?.role === 'owner'
      ? '🎅 Чтобы запустить Тайного Санту, напиши «Тайный санта» в чате клуба — там появится сообщение с кнопками.'
      : '🎅 Тайный Санта сейчас не идёт.')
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
  if (r.kind === 'joined') refreshSoon(club, game.id)
  if (r.kind === 'already' && r.participant.dmOpen) return club.bot.answerCallback(cq.id, 'Ты уже участвуешь 🎅')
  const sent = await sendPersonal(club, game, r.participant)
  if (!sent.ok) {
    // Писать первым нельзя — открываем личку с ботом прямо из нажатия.
    const username = await club.bot.username()
    return club.bot.answerCallback(cq.id, undefined, username ? { url: botLink(username) } : {})
  }
  await club.bot.answerCallback(cq.id, 'Ты участвуешь! Написал тебе в личку 🎅')
  if (!r.participant.wish) await askWish(club, game, r.participant)
}

async function onLeave(club: TgClub, cq: TgCallbackQuery, game: SantaGame, person: TgPerson): Promise<void> {
  const r = await repo.leave(club.db, game.id, entry(person))
  if (r === 'closed') return club.bot.answerCallback(cq.id, 'Запись закрыта — напиши организатору', { alert: true })
  refreshSoon(club, game.id)
  await club.bot.answerCallback(cq.id, 'Понял, не участвуешь. Передумаешь — нажми «Участвую»')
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
  await refreshPosts(club, gameId)
  await announceDrawn(club, game, r.count)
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
  refreshSoon(club, game.id)
}

async function cancelGame(club: TgClub, cq: TgCallbackQuery, game: SantaGame): Promise<void> {
  const list = await repo.players(club.db, game.id)
  const cancelled = await repo.moveGame(club.db, game.id, ['open', 'review', 'drawn'], 'cancelled')
  await club.bot.answerCallback(cq.id, cancelled ? 'Игра отменена' : 'Игра уже закончилась')
  if (!cancelled) return
  await showPanel(club, cq, game.id)
  await refreshPosts(club, game.id)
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
      await showPanel(club, cq, game.id)
      return refreshPosts(club, game.id)
    }
    case 'op': {
      const opened = await repo.moveGame(club.db, game.id, ['review'], 'open', { drawAt: new Date(Math.max(nextNoon(new Date(), 1).getTime(), game.drawAt.getTime())), reviewSentAt: null })
      await club.bot.answerCallback(cq.id, opened ? 'Запись снова открыта' : 'Уже нельзя')
      await showPanel(club, cq, game.id)
      return refreshPosts(club, game.id)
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
