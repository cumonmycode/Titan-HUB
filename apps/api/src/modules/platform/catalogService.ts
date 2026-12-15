import { countCatalogChanges, normalizeCatalog, publicCatalog, type MafboardCatalog } from './mafboardCatalog.js'
import type { PlatformStore } from './store.js'
import { effectiveCatalog } from './userAccess.js'

// Каталог MafBoard поверх хранилища: чтение для панели, публикация с журналом,
// публичный вид для приложения (с коротким кэшем — его спрашивает каждый запуск).

export const CATALOG_KEY = 'mafboard.catalog'
const PUBLIC_TTL_MS = 30_000

export interface CatalogState {
  catalog: MafboardCatalog
  revision: number
  updatedAt: Date | null
  updatedBy: string | null
}

export async function readCatalog(store: PlatformStore): Promise<CatalogState> {
  const saved = await store.getSetting(CATALOG_KEY)
  return { catalog: normalizeCatalog(saved.value), revision: saved.revision, updatedAt: saved.updatedAt, updatedBy: saved.updatedBy }
}

export type PublishResult = { ok: true; state: CatalogState; changes: number } | { ok: false; conflict: CatalogState }

export async function publishCatalog(store: PlatformStore, input: unknown, revision: number, actor: string): Promise<PublishResult> {
  const before = await readCatalog(store)
  const next = normalizeCatalog(input)
  const changes = countCatalogChanges(before.catalog, next)
  const saved = await store.putSetting(CATALOG_KEY, next, revision, actor)
  if (saved === 'conflict') return { ok: false, conflict: await readCatalog(store) }
  publicCache = null
  await store.audit({ actor, area: 'mafboard', action: 'catalog_published', details: { changes, revision: saved.revision } })
  return { ok: true, changes, state: { catalog: next, revision: saved.revision, updatedAt: saved.updatedAt, updatedBy: saved.updatedBy } }
}

let publicCache: { at: number; body: ReturnType<typeof publicCatalog> } | null = null

/** Для приложения MafBoard. now — для тестов. */
export async function readPublicCatalog(store: PlatformStore, now = Date.now()): Promise<ReturnType<typeof publicCatalog>> {
  if (publicCache && now - publicCache.at < PUBLIC_TTL_MS) return publicCache.body
  const state = await readCatalog(store)
  // Гостю (без входа) платные игры не показываем: их открывают лично в панели.
  publicCache = { at: now, body: publicCatalog(effectiveCatalog(state.catalog, null), state.revision) }
  return publicCache.body
}

export function resetPublicCatalogCache(): void {
  publicCache = null
}
