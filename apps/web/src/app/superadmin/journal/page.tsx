'use client'
// ─── /superadmin/journal — кто, что и когда менял в панели ───
import { useEffect, useState } from 'react'
import { saApi, SaApiError } from '@/lib/superadminApi'
import type { AuditRecord } from '../panelTypes'
import { useSaUnauthorized } from '../saAuth'
import { AREA_LABEL, auditLine, fmtWhen } from '../panelText'
import { SaSpinner } from '../ui'
import s from '../panel.module.css'

export default function JournalPage() {
  const signalUnauthorized = useSaUnauthorized()
  const [audit, setAudit] = useState<AuditRecord[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    saApi.get<{ audit: AuditRecord[] }>('/panel/audit?limit=200')
      .then((res) => setAudit(res.audit))
      .catch((e) => {
        if (e instanceof SaApiError && e.status === 401) return signalUnauthorized()
        setError(e instanceof SaApiError ? e.message : 'Не удалось загрузить журнал')
      })
  }, [signalUnauthorized])

  if (!audit) return error ? <div className={s.banner}>{error}</div> : <SaSpinner label="Загружаю журнал…" />

  return (
    <>
      <div>
        <h1 className={s.h1}>Журнал</h1>
        <div className={s.muted} style={{ marginTop: 6 }}>Изменения из панели. Вход и платные разделы HUB ID — в карточке человека в «Люди · HUB ID».</div>
      </div>
      <section className={s.card}>
        {audit.length === 0 && <div className={s.muted} style={{ padding: '14px 0' }}>Пока пусто.</div>}
        {audit.map((r, i) => (
          <div key={i} className={s.line} style={{ display: 'grid', gridTemplateColumns: '130px minmax(0,1fr) 110px auto', gap: 12, alignItems: 'baseline' }}>
            <span className={`${s.small} ${s.muted}`}>{fmtWhen(r.at)}</span>
            <span>{auditLine(r)}</span>
            <span className={`${s.small} ${s.muted}`}>{r.actor}</span>
            <span className={`${s.pill} ${s.ok}`}>{AREA_LABEL[r.area] ?? r.area}</span>
          </div>
        ))}
      </section>
    </>
  )
}
