// ─── Подписи для журнала панели и HUB ID ───
import type { AuditRecord } from './panelTypes'

const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10, m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}

export function countLabel(n: number, one: string, few: string, many: string): string {
  return `${n.toLocaleString('ru')} ${plural(n, one, few, many)}`
}

const ROLE_TEXT: Record<string, string> = { owner: 'владелец', staff: 'сотрудник', client: 'клиент' }

/** Строка журнала панели: что сделали, по-человечески. */
export function auditLine(record: AuditRecord): string {
  const d = record.details
  const name = typeof d['name'] === 'string' ? `«${d['name']}»` : ''
  switch (record.action) {
    case 'catalog_published': {
      const n = Number(d['changes'] ?? 0)
      return n ? `Опубликованы игры и Академия MafBoard — ${countLabel(n, 'изменение', 'изменения', 'изменений')}` : 'Опубликованы игры и Академия MafBoard без изменений'
    }
    case 'club_application_approved': return `Одобрен клуб MafBoard ${name}`
    case 'club_application_rejected': return `Отклонена заявка клуба MafBoard ${name}`
    case 'user_access_changed': {
      const n = Number(d['overrides'] ?? 0)
      return n ? `Личный доступ MafBoard для ${name}: ${countLabel(n, 'решение', 'решения', 'решений')}` : `Личный доступ MafBoard для ${name} сброшен — как у всех`
    }
    case 'club_member_set': return `MafBoard: ${name} — ${String(d['role'] ?? '')} в клубе «${String(d['club'] ?? '')}»`
    case 'club_member_removed': return `MafBoard: ${name} больше не в клубе «${String(d['club'] ?? '')}»`
    case 'hub_person_changed': {
      const role = typeof d['role'] === 'string' ? ROLE_TEXT[d['role']] ?? d['role'] : null
      const what = [role ? `роль — ${role}` : '', d['permissions'] ? 'права' : ''].filter(Boolean).join(', ')
      return `MafHUB, ${String(d['club'] ?? 'клуб')}: ${name} — ${what || 'изменения'}`
    }
    default: return record.action
  }
}

export const AREA_LABEL: Record<string, string> = { mafboard: 'MafBoard', mafhub: 'MafHUB', hubid: 'HUB ID' }

/** Действия из журнала HUB ID (hub_id_audit). */
export const HUB_ID_ACTIONS: Record<string, string> = {
  entitlement_granted: 'Открыт платный раздел',
  entitlement_revoked: 'Закрыт платный раздел',
  hub_access_granted: 'Выдан доступ к HUB',
  hub_access_revoked: 'Забран доступ к HUB',
  password_reset: 'Владелец задал пароль',
  blocked: 'Заблокирован',
  unblocked: 'Разблокирован',
  passkey_added: 'Добавлен passkey',
  passkey_removed: 'Удалён passkey',
}

export function fmtWhen(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  const today = new Date()
  const sameDay = date.toDateString() === today.toDateString()
  const time = date.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })
  return sameDay ? `сегодня, ${time}` : `${date.toLocaleDateString('ru', { day: '2-digit', month: '2-digit', year: '2-digit' })}, ${time}`
}
