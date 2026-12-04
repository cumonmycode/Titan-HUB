import { pgTable, uuid, text, boolean, timestamp, integer } from 'drizzle-orm/pg-core'
import { profiles } from './profiles.js'

export type SantaGameStatus = 'open' | 'review' | 'drawn' | 'done' | 'cancelled'
export type SantaAwaiting = 'ask' | 'santa'

// Тайный Санта (миграции 108–110). Кто кому дарит, знают только сам Санта и управляющий
// (santaManagers): имена таблиц с «secret» закрыты для вопросов к базе (modules/ai/sql.ts).
export const santaGames = pgTable('secret_santa_games', {
  id: uuid('id').primaryKey().defaultRandom(),
  status: text('status').$type<SantaGameStatus>().notNull().default('open'),
  organizerTgId: text('organizer_tg_id').notNull(),
  minPrice: integer('min_price').notNull(),
  drawAt: timestamp('draw_at', { withTimezone: true }).notNull(),
  reviewSentAt: timestamp('review_sent_at', { withTimezone: true }),
  drawnAt: timestamp('drawn_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const santaParticipants = pgTable('secret_santa_participants', {
  id: uuid('id').primaryKey().defaultRandom(),
  gameId: uuid('game_id').notNull().references(() => santaGames.id, { onDelete: 'cascade' }),
  tgId: text('tg_id').notNull(),
  profileId: uuid('profile_id').references(() => profiles.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  status: text('status').$type<'in' | 'out'>().notNull().default('in'),
  // Бот уже смог написать человеку в личку.
  dmOpen: boolean('dm_open').notNull().default(false),
  awaiting: text('awaiting').$type<SantaAwaiting>(),
  awaitingAt: timestamp('awaiting_at', { withTimezone: true }),
  recipientId: uuid('recipient_id'),
  deliveredAt: timestamp('delivered_at', { withTimezone: true }),
  readyAt: timestamp('ready_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

// Кто запускает игру, видит и переставляет пары. Из HUB не меняется — роли «владелец» мало.
export const santaManagers = pgTable('secret_santa_managers', {
  profileId: uuid('profile_id').primaryKey().references(() => profiles.id, { onDelete: 'cascade' }),
})

export type SantaGame = typeof santaGames.$inferSelect
export type SantaParticipant = typeof santaParticipants.$inferSelect
