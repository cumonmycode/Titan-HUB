'use client'
// ─── /superadmin/inbox — всё, что ждёт решения владельца ───
import { useCallback, useEffect, useState } from 'react'
import { saApi, SaApiError } from '@/lib/superadminApi'
import type { MafboardApplication, PanelInbox } from '../panelTypes'
import { useSaUnauthorized } from '../saAuth'
import { fmtWhen } from '../panelText'
import { SaSpinner } from '../ui'
import s from '../panel.module.css'

export default function InboxPage() {
  const signalUnauthorized = useSaUnauthorized()
  const [inbox, setInbox] = useState<PanelInbox | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const fail = useCallback((e: unknown, fallback: string) => {
    if (e instanceof SaApiError && e.status === 401) return signalUnauthorized()
    setError(e instanceof SaApiError ? e.message : fallback)
  }, [signalUnauthorized])

  const load = useCallback(() => {
    saApi.get<PanelInbox>('/panel/inbox').then(setInbox).catch((e) => fail(e, 'Не удалось загрузить заявки'))
  }, [fail])

  useEffect(load, [load])

  async function decide(app: MafboardApplication, decision: 'approve' | 'reject') {
    setBusyId(app.id); setError(''); setNotice('')
    try {
      await saApi.post(`/panel/inbox/mafboard/${app.id}`, { decision })
      setNotice(decision === 'approve'
        ? `Клуб «${app.name}» создан в MafBoard. Заявителю ушло сообщение в бота.`
        : `Заявка «${app.name}» отклонена. Заявителю ушло сообщение в бота.`)
    } catch (e) {
      fail(e, 'Не удалось решить заявку')
    } finally {
      setBusyId(null)
      load()
    }
  }

  if (!inbox) return error ? <div className={s.banner}>{error}</div> : <SaSpinner label="Загружаю заявки…" />
  const apps = inbox.mafboard.applications

  return (
    <>
      <div>
        <h1 className={s.h1}>Заявки</h1>
        <div className={s.muted} style={{ marginTop: 6 }}>Всё, что ждёт вашего решения</div>
      </div>
      {error && <div className={s.banner} role="alert">{error}</div>}
      {notice && <div className={s.note} role="status">{notice}</div>}

      <section className={s.card} aria-labelledby="mb-apps">
        <h2 id="mb-apps" className={s.h2}>Клуб в MafBoard без подключений</h2>
        <div className={`${s.small} ${s.muted}`} style={{ margin: '6px 0 8px' }}>
          Заявки из приложения MafBoard. Одобрили — клуб создаётся без GoMafia и MafHUB, заявитель становится владельцем. Те же кнопки остаются и в боте.
        </div>
        {!inbox.mafboard.available && <div className={s.note}>MafBoard на сервере выключен — заявок не видно.</div>}
        {inbox.mafboard.available && apps.length === 0 && <div className={s.muted} style={{ padding: '14px 0' }}>Новых заявок нет.</div>}
        {apps.map((a) => (
          <div key={a.id} className={s.line} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 260px', display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ fontWeight: 600 }}>{a.name}{a.city ? ` · ${a.city}` : ''}</span>
              <span className={`${s.small} ${s.muted}`}>
                {a.applicant ? a.applicant.name : 'Игрок MafBoard'}{a.applicant?.username ? ` · @${a.applicant.username}` : ''} · {fmtWhen(a.createdAt)}
              </span>
            </div>
            <button type="button" className={s.neon} disabled={busyId !== null} onClick={() => decide(a, 'approve')}>Одобрить</button>
            <button type="button" className={s.danger} disabled={busyId !== null} onClick={() => decide(a, 'reject')}>Отклонить</button>
          </div>
        ))}
      </section>

      <section className={s.card} aria-labelledby="site-leads">
        <h2 id="site-leads" className={s.h2}>Подключить клуб к MafHUB</h2>
        <div className={s.muted} style={{ marginTop: 6 }}>
          Заявки с главной mafhub.pro пока приходят только вам в Telegram. Договорились с клубом — создайте его в разделе «Клубы».
        </div>
      </section>
    </>
  )
}
