import { getControlDb, sql } from '../../../../../packages/database/dist/control/index.js'
import { mafboardDepsForPanel } from '../mafboard/index.js'
import type { PanelDeps } from '../superadmin/panel.router.js'
import { PgPlatformStore, type PlatformStore } from './store.js'

// Боевые зависимости панели владельца и публичного каталога MafBoard.

let store: PlatformStore | null = null
export const platformStore = (): PlatformStore => (store ??= new PgPlatformStore())

type Row = Record<string, unknown>
const rows = (res: unknown): Row[] => (Array.isArray(res) ? res : ((res as { rows?: Row[] }).rows ?? [])) as Row[]

/** Люди HUB ID. null — HUB ID ещё не развёрнут (таблицы нет). */
async function hubIdCounts(): Promise<{ accounts: number; blocked: number } | null> {
  try {
    const row = rows(await getControlDb().execute(sql`
      SELECT count(*)::int AS accounts, count(*) FILTER (WHERE status = 'blocked')::int AS blocked FROM hub_id_accounts`))[0]
    return row ? { accounts: Number(row['accounts']), blocked: Number(row['blocked']) } : null
  } catch {
    return null
  }
}

export const panelDeps: PanelDeps = {
  store: platformStore,
  mafboard: mafboardDepsForPanel,
  hubIdCounts,
  now: () => new Date(),
}
