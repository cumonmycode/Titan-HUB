import {
  pgTable,
  uuid,
  text,
  numeric,
  boolean,
  jsonb,
  timestamp,
  integer,
  pgEnum,
} from 'drizzle-orm/pg-core'

export const roleEnum = pgEnum('role', ['owner', 'staff', 'tablet', 'client'])
// client_tier больше НЕ enum: миграция 021 перевела обе колонки, использовавшие
// этот тип (profiles.client_tier и client_discount_rules.client_tier), в text —
// статусы стали управляемым справочником client_tiers (создаются/удаляются).
// pgEnum здесь убран, чтобы drizzle-kit push не видел дрейф (живая БД — text).
// Мёртвый Postgres-тип client_tier дропается миграцией 022.

// Справочник статусов клиента (управляется владельцем: создание/удаление).
export const clientTiers = pgTable('client_tiers', {
  key: text('key').primaryKey(),
  label: text('label').notNull(),
  color: text('color').notNull().default('#8B5CF6'),
  sortOrder: integer('sort_order').notNull().default(0),
  isSystem: boolean('is_system').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/** Подробности появления клиента (profiles.signup_meta). */
export interface SignupMeta {
  by?: string | null
  byName?: string | null
  platform?: string | null
  device?: string | null
  bookingId?: string | null
}

export const profiles = pgTable('profiles', {
  id: uuid('id').primaryKey().defaultRandom(),
  nickname: text('nickname').notNull().unique(),
  fullName: text('full_name'),
  role: roleEnum('role').notNull().default('staff'),
  // text + справочник client_tiers (а не enum) — статусы динамические.
  clientTier: text('client_tier').notNull().default('newbie'),
  balance: numeric('balance', { precision: 12, scale: 2 }).notNull().default('0'),
  bonusPoints: numeric('bonus_points', { precision: 12, scale: 2 }).notNull().default('0'),
  pin: text('pin'),
  passwordHash: text('password_hash'),
  tgId: text('tg_id').unique(),
  tgUsername: text('tg_username'),
  phone: text('phone'),
  birthday: text('birthday'),
  // Фото клиента по приоритету: photoUrl (загружено сотрудником, главный) →
  // tgPhotoUrl (из Telegram) → gomafiaPhotoUrl (из GoMafia). Эффективное фото =
  // первый непустой из этих трёх.
  photoUrl: text('photo_url'),
  tgPhotoUrl: text('tg_photo_url'),
  gomafiaPhotoUrl: text('gomafia_photo_url'),
  permissions: jsonb('permissions').$type<Record<string, boolean>>().default({}),
  linkedSpaceId: uuid('linked_space_id'),
  // Своя формула зарплаты (миграция 088); null — формула клуба по умолчанию.
  salarySchemeId: uuid('salary_scheme_id'),
  searchTags: text('search_tags').array().default([]),
  isResident: boolean('is_resident').notNull().default(false),
  // Ручные («виртуальные») посещения: ± к счётчику визитов (Новичок→Резидент)
  // без влияния на кассу/баланс. См. lib/loyalty.countVisits.
  manualVisits: integer('manual_visits').notNull().default(0),
  needsPinSetup: boolean('needs_pin_setup').notNull().default(false),
  // Клиентские уведомления в Wallet-боте (начисление бонусов, депозит, долг).
  // Клиент может отключить их прямо в боте. По умолчанию включены.
  walletNotifyEnabled: boolean('wallet_notify_enabled').notNull().default(true),
  // Приложение My Titan: push на телефон и новости клуба (рассылки).
  clientPushEnabled: boolean('client_push_enabled').notNull().default(true),
  clientNewsEnabled: boolean('client_news_enabled').notNull().default(true),
  // Push «Мы в эфире» о начале трансляции клуба (миграция 097).
  clientStreamsEnabled: boolean('client_streams_enabled').notNull().default(true),
  // Доступ к Telegram-чатам клуба только вручную (миграция 102): правило «по виду игры»
  // не действует. Новые профили — сразу так; доступ выдают в окне «Доступ к чатам».
  chatAccessManual: boolean('chat_access_manual').notNull().default(true),
  // Регистрация из My Titan (миграция 077): 'pending' — ждёт подтверждения персонала
  // (бонусы не начисляются, оплата в приложении закрыта), 'approved' / 'rejected';
  // NULL — клиент заведён персоналом.
  registrationStatus: text('registration_status'),
  // Удаление аккаунта My Titan (миграция 078): сессии приложения, выданные раньше, недействительны.
  appRevokedAt: timestamp('app_revoked_at', { withTimezone: true }),
  // Пометка «клиент удалил аккаунт My Titan»: 24 ч запрета входа, снимается при следующем входе.
  appDeletedAt: timestamp('app_deleted_at', { withTimezone: true }),
  // Приглашения и подарки (миграция 093): кто пригласил, когда наградили, приветственный бонус.
  referredBy: uuid('referred_by'),
  referralRewardedAt: timestamp('referral_rewarded_at', { withTimezone: true }),
  welcomeBonusAt: timestamp('welcome_bonus_at', { withTimezone: true }),
  // Откуда клиент (миграция 094): hub | app | request; NULL — неизвестно.
  signupSource: text('signup_source'),
  signupMeta: jsonb('signup_meta').$type<SignupMeta>(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
})

export type Profile = typeof profiles.$inferSelect
export type NewProfile = typeof profiles.$inferInsert
export type ClientTier = typeof clientTiers.$inferSelect
