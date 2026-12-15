import { sql, type Database } from '@titan/database'

// ─────────────────────────────────────────────────────────────────────────────
// Таблицы HUB ID в control-БД (titan_control), рядом с реестром клубов.
// Только добавляются, существующие таблицы (clubs, club_modules, subscriptions,
// superadmins) не меняются. Свой учёт применённых — `_hub_id_migrations`.
// Применённые миграции не правим: новая правка — новая миграция в конце списка.
// ─────────────────────────────────────────────────────────────────────────────

export const HUB_ID_MIGRATIONS: readonly { id: string; sql: string }[] = [
  {
    id: '001_hub_id_core',
    sql: `
      CREATE EXTENSION IF NOT EXISTS pgcrypto;

      -- Человек. Логин — номер телефона; phone_key (последние 10 цифр) не даёт завести
      -- один номер дважды в разных записях («8 999…» и «+7 999…»).
      CREATE TABLE IF NOT EXISTS hub_id_accounts (
        id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        phone              text NOT NULL,
        phone_key          text NOT NULL UNIQUE,
        display_name       text,
        password_hash      text,
        tg_id              bigint UNIQUE,
        tg_username        text,
        status             text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'blocked')),
        phone_confirmed_at timestamptz,
        consent_at         timestamptz,
        created_at         timestamptz NOT NULL DEFAULT now(),
        updated_at         timestamptz NOT NULL DEFAULT now()
      );

      -- Passkey свои у каждого контура: mafhub.pro для HUB и приложений клубов, mafboard.com — для MafBoard и Studio.
      CREATE TABLE IF NOT EXISTS hub_id_passkeys (
        id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        account_id    uuid NOT NULL REFERENCES hub_id_accounts(id) ON DELETE CASCADE,
        contour       text NOT NULL CHECK (contour IN ('mafhub', 'mafboard')),
        credential_id text NOT NULL UNIQUE,
        public_key    text NOT NULL,
        counter       bigint NOT NULL DEFAULT 0,
        transports    text,
        name          text NOT NULL DEFAULT '',
        created_at    timestamptz NOT NULL DEFAULT now(),
        last_used_at  timestamptz
      );
      CREATE INDEX IF NOT EXISTS hub_id_passkeys_account ON hub_id_passkeys (account_id, contour);

      -- Вход на устройстве. Refresh хранится только SHA-256 и меняется при каждом обновлении.
      CREATE TABLE IF NOT EXISTS hub_id_sessions (
        id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        account_id   uuid NOT NULL REFERENCES hub_id_accounts(id) ON DELETE CASCADE,
        contour      text NOT NULL CHECK (contour IN ('mafhub', 'mafboard')),
        app          text NOT NULL,
        device_name  text NOT NULL DEFAULT '',
        method       text NOT NULL,
        refresh_hash text NOT NULL UNIQUE,
        created_at   timestamptz NOT NULL DEFAULT now(),
        last_used_at timestamptz NOT NULL DEFAULT now(),
        expires_at   timestamptz NOT NULL,
        revoked_at   timestamptz
      );
      CREATE INDEX IF NOT EXISTS hub_id_sessions_account ON hub_id_sessions (account_id) WHERE revoked_at IS NULL;

      -- Подтверждение в боте контура: регистрация, вход через Telegram, сброс пароля.
      -- code — в ссылке t.me/<бот>?start=hid_<code>; poll_hash — секрет страницы, которая ждёт ответа.
      CREATE TABLE IF NOT EXISTS hub_id_tickets (
        id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        code         text NOT NULL UNIQUE,
        poll_hash    text NOT NULL,
        kind         text NOT NULL CHECK (kind IN ('register', 'telegram', 'reset')),
        contour      text NOT NULL CHECK (contour IN ('mafhub', 'mafboard')),
        app          text NOT NULL,
        device_name  text NOT NULL DEFAULT '',
        account_id   uuid REFERENCES hub_id_accounts(id) ON DELETE CASCADE,
        status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'rejected', 'claimed')),
        tg_id        bigint,
        created_at   timestamptz NOT NULL DEFAULT now(),
        expires_at   timestamptz NOT NULL,
        confirmed_at timestamptz,
        claimed_at   timestamptz
      );

      -- Доступ к HUB выдаёт только владелец платформы, вместе с клубом.
      CREATE TABLE IF NOT EXISTS hub_id_hub_access (
        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        account_id uuid NOT NULL REFERENCES hub_id_accounts(id) ON DELETE CASCADE,
        club_id    uuid NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
        role       text NOT NULL CHECK (role IN ('owner', 'staff')),
        granted_by text NOT NULL,
        granted_at timestamptz NOT NULL DEFAULT now(),
        revoked_at timestamptz
      );
      CREATE UNIQUE INDEX IF NOT EXISTS hub_id_hub_access_live
        ON hub_id_hub_access (account_id, club_id) WHERE revoked_at IS NULL;

      -- Платные разделы MafBoard и Studio: подписка до даты или навсегда. Оплата вне приложений —
      -- наличными или по счёту; здесь только запись, кто, когда и за сколько открыл.
      CREATE TABLE IF NOT EXISTS hub_id_entitlements (
        id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        account_id     uuid NOT NULL REFERENCES hub_id_accounts(id) ON DELETE CASCADE,
        product        text NOT NULL CHECK (product IN ('mafboard', 'studio')),
        feature        text NOT NULL,
        kind           text NOT NULL CHECK (kind IN ('subscription', 'lifetime')),
        ends_at        timestamptz,
        payment_method text NOT NULL CHECK (payment_method IN ('cash', 'invoice', 'gift')),
        amount         numeric(12, 2),
        note           text,
        granted_by     text NOT NULL,
        granted_at     timestamptz NOT NULL DEFAULT now(),
        revoked_at     timestamptz,
        revoked_by     text,
        CHECK (kind = 'lifetime' OR ends_at IS NOT NULL)
      );
      CREATE INDEX IF NOT EXISTS hub_id_entitlements_account ON hub_id_entitlements (account_id);

      -- Склейка: профили человека в клубах и в MafBoard, привязанные к HUB ID с его согласия.
      CREATE TABLE IF NOT EXISTS hub_id_links (
        id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        account_id  uuid NOT NULL REFERENCES hub_id_accounts(id) ON DELETE CASCADE,
        kind        text NOT NULL CHECK (kind IN ('club_profile', 'mafboard_user')),
        club_id     uuid REFERENCES clubs(id) ON DELETE CASCADE,
        external_id text NOT NULL,
        consent_at  timestamptz NOT NULL,
        created_at  timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS hub_id_links_target
        ON hub_id_links (kind, coalesce(club_id::text, ''), external_id);

      -- Журнал: входы, выдача и отзыв доступов, сброс пароля владельцем.
      CREATE TABLE IF NOT EXISTS hub_id_audit (
        id         bigserial PRIMARY KEY,
        account_id uuid REFERENCES hub_id_accounts(id) ON DELETE SET NULL,
        actor      text NOT NULL,
        action     text NOT NULL,
        details    jsonb NOT NULL DEFAULT '{}'::jsonb,
        at         timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS hub_id_audit_account ON hub_id_audit (account_id, at DESC);
    `,
  },
  {
    id: '002_hub_id_platform_owner',
    sql: `
      -- Владелец платформы входит в панель admin.mafhub.pro своим HUB ID. Привязка к суперадмину
      -- делается один раз, пока владелец вошёл старым способом; после первого входа по HUB ID
      -- старый вход суперадмина (пароль и passkey) выключается.
      CREATE TABLE IF NOT EXISTS hub_id_platform_owners (
        account_id    uuid PRIMARY KEY REFERENCES hub_id_accounts(id) ON DELETE CASCADE,
        superadmin_id uuid NOT NULL REFERENCES superadmins(id) ON DELETE CASCADE,
        bound_at      timestamptz NOT NULL DEFAULT now(),
        last_login_at timestamptz
      );

      -- Билет закрепляется за Telegram, открывшим ссылку: по нему бот находит билет, когда приходит номер.
      CREATE INDEX IF NOT EXISTS hub_id_tickets_tg ON hub_id_tickets (tg_id, contour) WHERE status = 'pending';
    `,
  },
  {
    id: '003_hub_id_unclaimed_home_club',
    sql: `
      -- Сквозные клиенты: у каждого профиля клуба с номером — HUB ID. Заведённые по данным клуба
      -- записи «незабранные» (без пароля и Telegram), человек забирает свою, подтвердив номер в боте.
      ALTER TABLE hub_id_accounts DROP CONSTRAINT IF EXISTS hub_id_accounts_status_check;
      ALTER TABLE hub_id_accounts ADD CONSTRAINT hub_id_accounts_status_check
        CHECK (status IN ('pending', 'active', 'blocked', 'unclaimed'));
      -- Домашний клуб: где человек зарегистрировался или где его завели первым.
      ALTER TABLE hub_id_accounts ADD COLUMN IF NOT EXISTS home_club_id uuid REFERENCES clubs(id) ON DELETE SET NULL;
    `,
  },
  {
    // Один passkey на оба контура: новые ключи создаются на mafhub.pro. Старые ключи
    // mafboard.com остаются в списке как устаревшие — вход ими больше не проходит.
    id: '004_hub_id_shared_passkey',
    sql: `
      ALTER TABLE hub_id_passkeys ADD COLUMN IF NOT EXISTS rp_id text;
      UPDATE hub_id_passkeys SET rp_id = CASE contour WHEN 'mafboard' THEN 'mafboard.com' ELSE 'mafhub.pro' END WHERE rp_id IS NULL;
      ALTER TABLE hub_id_passkeys ALTER COLUMN rp_id SET NOT NULL;
      CREATE INDEX IF NOT EXISTS hub_id_passkeys_account_all ON hub_id_passkeys (account_id);
    `,
  },
]

function rows<T>(res: unknown): T[] {
  return (Array.isArray(res) ? res : ((res as { rows?: T[] }).rows ?? [])) as T[]
}

/** Применить новые миграции HUB ID, каждую — в своей транзакции. */
export async function runHubIdMigrations(target: Database): Promise<void> {
  await target.execute(sql`
    CREATE TABLE IF NOT EXISTS _hub_id_migrations (
      id text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `)
  const applied = new Set(rows<{ id: string }>(await target.execute(sql`SELECT id FROM _hub_id_migrations`)).map((r) => r.id))
  for (const migration of HUB_ID_MIGRATIONS) {
    if (applied.has(migration.id)) continue
    console.log(`[hub-id] применяю миграцию ${migration.id}…`)
    await target.transaction(async (tx) => {
      await tx.execute(sql.raw(migration.sql))
      await tx.execute(sql`INSERT INTO _hub_id_migrations (id) VALUES (${migration.id})`)
    })
  }
}
