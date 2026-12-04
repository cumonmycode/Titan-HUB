/** Отправки Тайного Санты — только в личку: карточки участников и список организатору. */
import type { Database, SantaGame, SantaParticipant } from '@titan/database'
import { isBlocked, type SendResult } from '../../../lib/tgBot.js'
import { clubForDb, type TgClub } from '../club.js'
import * as repo from './repo.js'
import { organizerView, personalView, type View } from './text.js'

const SEND_PAUSE_MS = 60
const REVIEW_REPEAT_MS = 20 * 3600_000

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export const sendView = (club: TgClub, chatId: string | number, view: View): Promise<SendResult> =>
  club.bot.send(chatId, view.text, { html: true, markup: view.markup })

/** Прислать участнику его карточку; после жеребьёвки это и есть доставка подопечного. */
export async function sendPersonal(club: TgClub, game: SantaGame, p: SantaParticipant): Promise<SendResult> {
  const recipient = p.recipientId ? await repo.participantById(club.db, p.recipientId) : null
  const sent = await sendView(club, p.tgId, personalView(game, p, recipient))
  if (sent.ok) await repo.patchParticipant(club.db, p.id, { dmOpen: true, ...(recipient && !p.deliveredAt ? { deliveredAt: new Date() } : {}) })
  else if (isBlocked(sent)) await repo.patchParticipant(club.db, p.id, { dmOpen: false })
  return sent
}

/** Разослать подопечных тем, кто их ещё не получил. Повторный вызов дублей не создаёт. */
export async function deliverPending(club: TgClub, game: SantaGame): Promise<void> {
  for (const p of await repo.undelivered(club.db, game.id)) {
    if (!(await repo.claimDelivery(club.db, p.id))) continue
    const sent = await sendPersonal(club, game, { ...p, deliveredAt: new Date() })
    // Не ушло — снимаем отметку: повторит тик, а заблокировавший бота откроет карточку сам.
    if (!sent.ok) await repo.patchParticipant(club.db, p.id, { deliveredAt: null })
    await pause(SEND_PAUSE_MS)
  }
}

export async function sendReview(club: TgClub, game: SantaGame): Promise<void> {
  const sent = await sendView(club, game.organizerTgId, organizerView(game, await repo.players(club.db, game.id)))
  if (sent.ok) await repo.markReviewSent(club.db, game.id)
  else console.error(`[santa] список организатору не отправлен: ${sent.code} ${sent.error}`)
}

/** Тик раз в минуту: закрытие записи, список организатору, досылка. */
export async function santaTick(db: Database, clubId: string | null): Promise<void> {
  const game = await repo.activeGame(db)
  if (!game) return
  const club = await clubForDb(db, clubId)
  if (!club) return
  if (game.status === 'open') {
    const closed = await repo.closeIfDue(db, game.id)
    if (closed) await sendReview(club, closed)
  } else if (game.status === 'review') {
    if (!game.reviewSentAt || Date.now() - game.reviewSentAt.getTime() > REVIEW_REPEAT_MS) await sendReview(club, game)
  } else {
    await deliverPending(club, game)
    await repo.archiveOld(db)
  }
}
