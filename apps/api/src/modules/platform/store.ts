import { getControlDb, sql } from '../../../../../packages/database/dist/control/index.js'

// ─────────────────────────────────────────────────────────────────────────────
// Настройки платформы и журнал панели владельца — в control-БД.
//   platform_settings — значение по ключу с ревизией: панель сохраняет поверх
//                       ревизии, которую видела, и не затирает чужую правку;
//   platform_audit    — кто, что и когда поменял в панели (экран «Журнал»).
// Таблицы создаются при первом обращении (CREATE … IF NOT EXISTS).
// ─────────────────────────────────────────────────────────────────────────────

export interface StoredSetting {
  value: unknown
  /** 0 — ключ ещё ни разу не сохраняли. */
  revision: number
  updatedAt: Date | null
  updatedBy: string | null
}

export interface AuditRecord {
  at: Date
  actor: string
  area: string
  action: string
  details: Record<string, unknown>
}

export interface PlatformStore {
  getSetting(key: string): Promise<StoredSetting>
  /** Сохранить поверх `expectedRevision`. 'conflict' — за это время сохранил кто-то другой. */
  putSetting(key: string, value: unknown, expectedRevision: number, actor: string): Promise<StoredSetting | 'conflict'>
  /** Все ключи с префиксом — например, личные доступы всех пользователей MafBoard. */
  listSettings(prefix: string): Promise<Array<{ key: string; value: unknown }>>
  audit(entry: Omit<AuditRecord, 'at'>): Promise<void>
  recentAudit(limit: number): Promise<AuditRecord[]>
}

type Row = Record<string, unknown>
type Db = ReturnType<typeof getControlDb>
const rows = (res: unknown): Row[] => (Array.isArray(res) ? res : ((res as { rows?: Row[] }).rows ?? [])) as Row[]
const date = (value: unknown): Date | null => (value == null ? null : new Date(value as string))

function toSetting(row: Row | undefined): StoredSetting {
  if (!row) return { value: null, revision: 0, updatedAt: null, updatedBy: null }
  return {
    value: row['value'],
    revision: Number(row['revision']),
    updatedAt: date(row['updated_at']),
    updatedBy: (row['updated_by'] as string | null) ?? null,
  }
}

export class PgPlatformStore implements PlatformStore {
  private ready: Promise<void> | null = null

  constructor(private readonly db: () => Db = getControlDb) {}

  private ensure(): Promise<void> {
    this.ready ??= (async () => {
      await this.db().execute(sql`
        CREATE TABLE IF NOT EXISTS platform_settings (
          key text PRIMARY KEY,
          value jsonb NOT NULL,
          revision integer NOT NULL,
          updated_at timestamptz NOT NULL DEFAULT now(),
          updated_by text
        )`)
      await this.db().execute(sql`
        CREATE TABLE IF NOT EXISTS platform_audit (
          id bigserial PRIMARY KEY,
          at timestamptz NOT NULL DEFAULT now(),
          actor text NOT NULL,
          area text NOT NULL,
          action text NOT NULL,
          details jsonb NOT NULL DEFAULT '{}'::jsonb
        )`)
      await this.db().execute(sql`CREATE INDEX IF NOT EXISTS platform_audit_at ON platform_audit (at DESC)`)
    })().catch((error) => {
      this.ready = null // следующая попытка создаст таблицы заново
      throw error
    })
    return this.ready
  }

  async getSetting(key: string): Promise<StoredSetting> {
    await this.ensure()
    return toSetting(rows(await this.db().execute(sql`SELECT * FROM platform_settings WHERE key = ${key}`))[0])
  }

  async putSetting(key: string, value: unknown, expectedRevision: number, actor: string): Promise<StoredSetting | 'conflict'> {
    await this.ensure()
    const json = JSON.stringify(value)
    const res = expectedRevision === 0
      ? await this.db().execute(sql`
          INSERT INTO platform_settings (key, value, revision, updated_at, updated_by)
          VALUES (${key}, ${json}::jsonb, 1, now(), ${actor})
          ON CONFLICT (key) DO NOTHING RETURNING *`)
      : await this.db().execute(sql`
          UPDATE platform_settings SET value = ${json}::jsonb, revision = revision + 1, updated_at = now(), updated_by = ${actor}
          WHERE key = ${key} AND revision = ${expectedRevision} RETURNING *`)
    const row = rows(res)[0]
    return row ? toSetting(row) : 'conflict'
  }

  async listSettings(prefix: string): Promise<Array<{ key: string; value: unknown }>> {
    await this.ensure()
    const like = `${prefix.replace(/[%_\\]/g, (m) => `\\${m}`)}%`
    const found = rows(await this.db().execute(sql`SELECT key, value FROM platform_settings WHERE key LIKE ${like} ORDER BY key`))
    return found.map((row) => ({ key: String(row['key']), value: row['value'] }))
  }

  async audit(entry: Omit<AuditRecord, 'at'>): Promise<void> {
    await this.ensure()
    await this.db().execute(sql`
      INSERT INTO platform_audit (actor, area, action, details)
      VALUES (${entry.actor}, ${entry.area}, ${entry.action}, ${JSON.stringify(entry.details)}::jsonb)`)
  }

  async recentAudit(limit: number): Promise<AuditRecord[]> {
    await this.ensure()
    const found = rows(await this.db().execute(sql`SELECT * FROM platform_audit ORDER BY at DESC, id DESC LIMIT ${limit}`))
    return found.map((row) => ({
      at: new Date(row['at'] as string),
      actor: String(row['actor']),
      area: String(row['area']),
      action: String(row['action']),
      details: (row['details'] as Record<string, unknown>) ?? {},
    }))
  }
}

let shared: PlatformStore | null = null
/** Общее хранилище платформы процесса. */
export const platformStore = (): PlatformStore => (shared ??= new PgPlatformStore())
