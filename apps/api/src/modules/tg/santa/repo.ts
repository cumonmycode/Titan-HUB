/** Хранение Тайного Санты: игра, участники, пары. Правила переходов — в транзакциях. */
import {
  santaGames, santaParticipants, eq, and, asc, inArray, isNull, isNotNull, lt, lte, sql,
  type Database, type SantaAwaiting, type SantaGame, type SantaGameStatus, type SantaParticipant, type SantaPost,
} from '@titan/database'
import { drawCycle, MIN_PLAYERS } from './draw.js'

const ACTIVE: SantaGameStatus[] = ['open', 'review', 'drawn']
/** Сколько бот ждёт текст после нажатия кнопки — дольше это уже обычный разговор с Tai. */
const AWAITING_TTL_MS = 60 * 60_000
const ARCHIVE_AFTER_MS = 60 * 86_400_000

export async function activeGame(db: Database): Promise<SantaGame | null> {
  const [row] = await db.select().from(santaGames).where(inArray(santaGames.status, ACTIVE)).limit(1)
  return row ?? null
}

export async function gameById(db: Database, id: string): Promise<SantaGame | null> {
  const [row] = await db.select().from(santaGames).where(eq(santaGames.id, id)).limit(1)
  return row ?? null
}

/** null — игра уже идёт (уникальный индекс). */
export async function createGame(db: Database, v: { organizerTgId: string; minPrice: number; drawAt: Date }): Promise<SantaGame | null> {
  const [row] = await db.insert(santaGames).values(v).onConflictDoNothing().returning()
  return row ?? null
}

export async function deleteGame(db: Database, id: string): Promise<void> {
  await db.delete(santaGames).where(eq(santaGames.id, id))
}

export async function addPost(db: Database, gameId: string, post: SantaPost): Promise<void> {
  await db.update(santaGames).set({ posts: sql`${santaGames.posts} || ${JSON.stringify([post])}::jsonb` }).where(eq(santaGames.id, gameId))
}

/** Перевести игру из одного состояния в другое; null — уже не в том состоянии. */
export async function moveGame(db: Database, id: string, from: SantaGameStatus[], to: SantaGameStatus, patch: Partial<Pick<SantaGame, 'drawAt' | 'reviewSentAt' | 'remindedAt'>> = {}): Promise<SantaGame | null> {
  const [row] = await db.update(santaGames).set({ ...patch, status: to }).where(and(eq(santaGames.id, id), inArray(santaGames.status, from))).returning()
  return row ?? null
}

export async function markReviewSent(db: Database, id: string): Promise<void> {
  await db.update(santaGames).set({ reviewSentAt: new Date() }).where(eq(santaGames.id, id))
}

/** true — напоминание ещё не отправляли, и теперь оно за нами. */
export async function claimReminder(db: Database, id: string): Promise<boolean> {
  const rows = await db.update(santaGames).set({ remindedAt: new Date() }).where(and(eq(santaGames.id, id), isNull(santaGames.remindedAt))).returning({ id: santaGames.id })
  return rows.length > 0
}

export async function archiveOld(db: Database): Promise<void> {
  await db.update(santaGames).set({ status: 'done' }).where(and(eq(santaGames.status, 'drawn'), lt(santaGames.drawnAt, new Date(Date.now() - ARCHIVE_AFTER_MS))))
}

export async function players(db: Database, gameId: string): Promise<SantaParticipant[]> {
  return db.select().from(santaParticipants).where(and(eq(santaParticipants.gameId, gameId), eq(santaParticipants.status, 'in'))).orderBy(asc(santaParticipants.createdAt))
}

export async function participantByTg(db: Database, gameId: string, tgId: string): Promise<SantaParticipant | null> {
  const [row] = await db.select().from(santaParticipants).where(and(eq(santaParticipants.gameId, gameId), eq(santaParticipants.tgId, tgId))).limit(1)
  return row ?? null
}

export async function participantById(db: Database, id: string): Promise<SantaParticipant | null> {
  const [row] = await db.select().from(santaParticipants).where(eq(santaParticipants.id, id)).limit(1)
  return row ?? null
}

export async function santaOf(db: Database, p: SantaParticipant): Promise<SantaParticipant | null> {
  const [row] = await db.select().from(santaParticipants).where(and(eq(santaParticipants.gameId, p.gameId), eq(santaParticipants.recipientId, p.id))).limit(1)
  return row ?? null
}

export type JoinResult = { kind: 'joined'; participant: SantaParticipant } | { kind: 'already'; participant: SantaParticipant } | { kind: 'closed' } | { kind: 'other_account' }

/** Записать человека. Игра блокируется на чтение: закрытие записи не разминётся с нажатием. */
export async function join(db: Database, gameId: string, v: { tgId: string; profileId: string | null; name: string }): Promise<JoinResult> {
  return db.transaction(async (tx) => {
    const [game] = await tx.select().from(santaGames).where(eq(santaGames.id, gameId)).for('share')
    if (game?.status !== 'open') return { kind: 'closed' }
    const [mine] = await tx.select().from(santaParticipants).where(and(eq(santaParticipants.gameId, gameId), eq(santaParticipants.tgId, v.tgId))).limit(1)
    if (mine?.status === 'in') return { kind: 'already', participant: mine }
    if (v.profileId) {
      const [twin] = await tx.select({ id: santaParticipants.id }).from(santaParticipants)
        .where(and(eq(santaParticipants.gameId, gameId), eq(santaParticipants.profileId, v.profileId), eq(santaParticipants.status, 'in'))).limit(1)
      if (twin) return { kind: 'other_account' }
    }
    const [row] = await tx.insert(santaParticipants).values({ gameId, ...v }).onConflictDoUpdate({
      target: [santaParticipants.gameId, santaParticipants.tgId],
      set: { status: 'in', name: v.name, profileId: v.profileId },
    }).returning()
    return { kind: 'joined', participant: row! }
  })
}

/** Отказаться можно, пока идёт запись. */
export async function leave(db: Database, gameId: string, v: { tgId: string; profileId: string | null; name: string }): Promise<'left' | 'closed'> {
  return db.transaction(async (tx) => {
    const [game] = await tx.select().from(santaGames).where(eq(santaGames.id, gameId)).for('share')
    if (game?.status !== 'open') return 'closed'
    await tx.insert(santaParticipants).values({ gameId, ...v, status: 'out' }).onConflictDoUpdate({
      target: [santaParticipants.gameId, santaParticipants.tgId],
      set: { status: 'out', awaiting: null },
    })
    return 'left'
  })
}

export async function patchParticipant(db: Database, id: string, patch: Partial<Pick<SantaParticipant, 'dmOpen' | 'wish' | 'deliveredAt' | 'readyAt'>>): Promise<void> {
  await db.update(santaParticipants).set(patch).where(eq(santaParticipants.id, id))
}

export async function setAwaiting(db: Database, id: string, awaiting: SantaAwaiting | null): Promise<void> {
  await db.update(santaParticipants).set({ awaiting, awaitingAt: awaiting ? new Date() : null }).where(eq(santaParticipants.id, id))
}

/** Чего бот сейчас ждёт от участника; просроченное ожидание не считается. */
export function awaitingOf(p: SantaParticipant): SantaAwaiting | null {
  return p.status === 'in' && p.awaiting && p.awaitingAt && Date.now() - p.awaitingAt.getTime() < AWAITING_TTL_MS ? p.awaiting : null
}

export type DrawResult = { ok: true; count: number } | { ok: false; reason: 'state' | 'few' }

/** Жеребьёвка: только из подтверждаемого списка, один раз. */
export async function draw(db: Database, gameId: string): Promise<DrawResult> {
  return db.transaction(async (tx) => {
    const [game] = await tx.select().from(santaGames).where(eq(santaGames.id, gameId)).for('update')
    if (game?.status !== 'review') return { ok: false, reason: 'state' }
    const rows = await tx.select({ id: santaParticipants.id }).from(santaParticipants)
      .where(and(eq(santaParticipants.gameId, gameId), eq(santaParticipants.status, 'in')))
    if (rows.length < MIN_PLAYERS) return { ok: false, reason: 'few' }
    for (const [from, to] of drawCycle(rows.map((r) => r.id))) {
      await tx.update(santaParticipants).set({ recipientId: to, awaiting: null }).where(eq(santaParticipants.id, from))
    }
    await tx.update(santaGames).set({ status: 'drawn', drawnAt: new Date() }).where(eq(santaGames.id, gameId))
    return { ok: true, count: rows.length }
  })
}

export type RemoveResult = { ok: true; newSanta: SantaParticipant | null } | { ok: false; reason: 'state' | 'few' }

/**
 * Организатор убрал участника. До жеребьёвки — просто из списка. После — его Санта
 * получает его подопечного, остальные пары не меняются.
 */
export async function removePlayer(db: Database, gameId: string, participantId: string): Promise<RemoveResult> {
  return db.transaction(async (tx) => {
    const [game] = await tx.select().from(santaGames).where(eq(santaGames.id, gameId)).for('update')
    const rows = await tx.select().from(santaParticipants).where(and(eq(santaParticipants.gameId, gameId), eq(santaParticipants.status, 'in')))
    const gone = rows.find((r) => r.id === participantId)
    if (!game || !gone || !ACTIVE.includes(game.status)) return { ok: false, reason: 'state' }
    const drawn = game.status === 'drawn'
    if (drawn && rows.length <= MIN_PLAYERS) return { ok: false, reason: 'few' }
    await tx.update(santaParticipants).set({ status: 'out', recipientId: null, awaiting: null }).where(eq(santaParticipants.id, gone.id))
    if (!drawn) return { ok: true, newSanta: null }
    const santa = rows.find((r) => r.recipientId === gone.id)!
    const [updated] = await tx.update(santaParticipants).set({ recipientId: gone.recipientId, deliveredAt: null, readyAt: null })
      .where(eq(santaParticipants.id, santa.id)).returning()
    return { ok: true, newSanta: updated! }
  })
}

/** Кому ещё не отправили подопечного, хотя личка открыта. */
export async function undelivered(db: Database, gameId: string): Promise<SantaParticipant[]> {
  return db.select().from(santaParticipants).where(and(
    eq(santaParticipants.gameId, gameId), eq(santaParticipants.status, 'in'), eq(santaParticipants.dmOpen, true),
    isNotNull(santaParticipants.recipientId), isNull(santaParticipants.deliveredAt),
  ))
}

/** true — эта отправка наша (повторный тик или вторая копия API не продублируют сообщение). */
export async function claimDelivery(db: Database, id: string): Promise<boolean> {
  const rows = await db.update(santaParticipants).set({ deliveredAt: new Date() })
    .where(and(eq(santaParticipants.id, id), isNull(santaParticipants.deliveredAt))).returning({ id: santaParticipants.id })
  return rows.length > 0
}

/** Срок записи вышел — закрываем, список уйдёт организатору. */
export async function closeIfDue(db: Database, id: string): Promise<SantaGame | null> {
  const [row] = await db.update(santaGames).set({ status: 'review', reviewSentAt: null })
    .where(and(eq(santaGames.id, id), eq(santaGames.status, 'open'), lte(santaGames.drawAt, new Date()))).returning()
  return row ?? null
}
