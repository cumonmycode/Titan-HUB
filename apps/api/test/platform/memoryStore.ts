import type { AuditRecord, PlatformStore, StoredSetting } from '../../src/modules/platform/store.js'

/** Хранилище платформы в памяти — те же правила ревизий, что у PgPlatformStore. */
export class MemoryPlatformStore implements PlatformStore {
  settings = new Map<string, StoredSetting>()
  log: AuditRecord[] = []

  async getSetting(key: string): Promise<StoredSetting> {
    return this.settings.get(key) ?? { value: null, revision: 0, updatedAt: null, updatedBy: null }
  }

  async putSetting(key: string, value: unknown, expectedRevision: number, actor: string) {
    const current = await this.getSetting(key)
    if (current.revision !== expectedRevision) return 'conflict' as const
    const next = { value: structuredClone(value), revision: current.revision + 1, updatedAt: new Date(), updatedBy: actor }
    this.settings.set(key, next)
    return next
  }

  async listSettings(prefix: string) {
    return [...this.settings].filter(([key]) => key.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b)).map(([key, setting]) => ({ key, value: setting.value }))
  }

  async audit(entry: Omit<AuditRecord, 'at'>) {
    this.log.unshift({ ...entry, at: new Date() })
  }

  async recentAudit(limit: number) {
    return this.log.slice(0, limit)
  }
}
