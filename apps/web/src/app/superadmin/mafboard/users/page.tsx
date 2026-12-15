'use client'
// ─── /superadmin/mafboard/users — все пользователи MafBoard: судьи, владельцы клубов, ведущие ───
//
// В карточке — личный доступ поверх общего каталога («Игры и Академия»): игру, режим или Академию
// можно открыть одному человеку (даже платную или выключенную у всех) или закрыть только ему.
// Приложение берёт свой набор из /v1/me/catalog при запуске. Сохранение — поверх ревизии (409).
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { saApi, saPut, SaApiError } from '@/lib/superadminApi'
import type { MafboardPanelUser, MafboardUserCard, UserAccess } from '../../panelTypes'
import { useSaUnauthorized } from '../../saAuth'
import { countLabel, fmtWhen } from '../../panelText'
import { SaSpinner } from '../../ui'
import { ChoiceSegment, type Choice } from '../../panelControls'
import { AccessEditor, accessEquals, cleanAccess } from './access'
import s from '../../panel.module.css'

const CLUB_ROLE = { owner: 'Владелец клуба', judge: 'Судья' } as const

export default function MafboardUsersPage() {
  return (
    <Suspense fallback={<SaSpinner label="Загружаю пользователей MafBoard…" />}>
      <Users />
    </Suspense>
  )
}

function badges(u: MafboardPanelUser): string[] {
  const out = u.clubs.map((c) => `${CLUB_ROLE[c.role]} · ${c.name}`)
  if (u.gomafiaRole === 'president') out.push('Президент клуба GoMafia')
  if (u.gomafiaRole === 'host') out.push('Ведущий клуба GoMafia')
  return out
}

function Users() {
  const signalUnauthorized = useSaUnauthorized()
  const router = useRouter()
  const params = useSearchParams()
  const q = params.get('q') ?? ''
  const [query, setQuery] = useState(q)
  const [users, setUsers] = useState<MafboardPanelUser[] | null>(null)
  const [onlyJudges, setOnlyJudges] = useState(false)
  const [selected, setSelected] = useState<string | null>(params.get('id'))
  const [card, setCard] = useState<MafboardUserCard | null>(null)
  const [draft, setDraft] = useState<UserAccess | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const fail = useCallback((e: unknown, fallback: string) => {
    if (e instanceof SaApiError && e.status === 401) return signalUnauthorized()
    setError(e instanceof SaApiError ? e.message : fallback)
  }, [signalUnauthorized])

  useEffect(() => { setQuery(q) }, [q])

  useEffect(() => {
    setUsers(null)
    saApi.get<{ users: MafboardPanelUser[] }>(`/panel/mafboard/users?q=${encodeURIComponent(q)}`)
      .then((res) => { setUsers(res.users); setSelected((cur) => cur ?? res.users[0]?.id ?? null) })
      .catch((e) => { setUsers([]); fail(e, 'Не удалось загрузить пользователей MafBoard') })
  }, [q, fail])

  const show = useCallback((next: MafboardUserCard) => {
    setCard(next)
    setDraft(next.access)
    setUsers((list) => list?.map((u) => (u.id === next.user.id ? { ...next.user, overrides: u.overrides } : u)) ?? list)
  }, [])

  useEffect(() => {
    setCard(null); setDraft(null); setNotice('')
    if (selected) saApi.get<MafboardUserCard>(`/panel/mafboard/users/${selected}`).then(show).catch((e) => fail(e, 'Не удалось открыть карточку'))
  }, [selected, show, fail])

  const dirty = useMemo(() => Boolean(card && draft && !accessEquals(card.access, draft)), [card, draft])

  async function run(action: () => Promise<MafboardUserCard>, done: string) {
    setBusy(true); setError(''); setNotice('')
    try {
      show(await action())
      setNotice(done)
    } catch (e) {
      if (e instanceof SaApiError && e.status === 409) {
        const current = (e.data as { current?: MafboardUserCard } | undefined)?.current
        if (current) show(current)
      }
      fail(e, 'Не получилось')
    } finally {
      setBusy(false)
    }
  }

  function saveAccess() {
    if (!card || !draft) return
    const access = cleanAccess(draft)
    void run(() => saPut<MafboardUserCard>(`/panel/mafboard/users/${card.user.id}/access`, { revision: card.revision, access }), 'Доступ сохранён. Приложение применит его при следующем запуске.')
      .then(() => setUsers((list) => list?.map((u) => (u.id === card.user.id ? { ...u, overrides: overridesOf(access) } : u)) ?? list))
  }

  const shown = users?.filter((u) => !onlyJudges || u.clubs.length > 0 || u.gomafiaRole) ?? null

  return (
    <>
      <div className={s.row} style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div>
          <h1 className={s.h1}>Пользователи MafBoard</h1>
          <div className={s.muted} style={{ marginTop: 6 }}>Все, кто вошёл в MafBoard. Судьи, клубы и личный доступ к играм, режимам и Академии.</div>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); router.push(`/superadmin/mafboard/users?q=${encodeURIComponent(query.trim())}`) }} style={{ display: 'flex', gap: 8 }}>
          <input className={s.input} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Имя, @telegram, ник GoMafia, телефон" aria-label="Поиск пользователя MafBoard" style={{ minWidth: 280 }} />
          <button type="submit" className={s.btn}>Найти</button>
        </form>
      </div>

      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <div className={s.segment} role="group" aria-label="Кого показать">
          <button type="button" className={!onlyJudges ? s.segOn : ''} aria-pressed={!onlyJudges} onClick={() => setOnlyJudges(false)}>Все</button>
          <button type="button" className={onlyJudges ? s.segOn : ''} aria-pressed={onlyJudges} onClick={() => setOnlyJudges(true)}>Судьи и клубы</button>
        </div>
        {shown && <span className={`${s.small} ${s.muted}`}>{countLabel(shown.length, 'человек', 'человека', 'человек')}</span>}
      </div>

      {error && <div className={s.banner} role="alert">{error}</div>}

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <section className={s.card} style={{ flex: '1 1 300px', maxWidth: 420, padding: 10, maxHeight: '72vh', overflowY: 'auto' }} aria-label="Список пользователей MafBoard">
          {shown === null && <SaSpinner />}
          {shown?.length === 0 && <div className={s.muted} style={{ padding: 12 }}>Никого не нашли.</div>}
          {shown?.map((u) => {
            const active = u.id === selected
            const tags = badges(u)
            return (
              <button key={u.id} type="button" onClick={() => setSelected(u.id)} aria-current={active ? 'true' : undefined}
                style={{ display: 'flex', flexDirection: 'column', gap: 4, width: '100%', padding: 10, borderRadius: 12, cursor: 'pointer', textAlign: 'left', font: 'inherit', color: 'inherit',
                  border: `1px solid ${active ? 'rgba(217,70,239,.45)' : 'transparent'}`, background: active ? 'linear-gradient(90deg, rgba(118,69,243,.22), rgba(217,70,239,.06))' : 'transparent' }}>
                <span className={s.row} style={{ gap: 8 }}>
                  <span style={{ fontWeight: 500 }}>{u.name}</span>
                  {Boolean(u.overrides) && <span className={`${s.pill} ${s.warn}`}>личный доступ</span>}
                </span>
                <span className={`${s.small} ${s.muted}`}>{[u.username ? `@${u.username}` : '', u.gomafia ? `GoMafia: ${u.gomafia.nickname}` : ''].filter(Boolean).join(' · ') || 'без GoMafia'}</span>
                {tags.length > 0 && <span className={s.small} style={{ color: '#C4B5FD' }}>{tags.join(' · ')}</span>}
              </button>
            )
          })}
        </section>

        <div style={{ flex: '999 1 560px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {!selected && <div className={s.muted}>Выберите человека слева.</div>}
          {selected && !card && <SaSpinner label="Открываю карточку…" />}
          {notice && <div className={s.note} role="status">{notice}</div>}
          {card && draft && (
            <>
              <UserHeader card={card} />
              <ClubsCard card={card} busy={busy} run={run} />
              <section className={s.card} aria-label="Личный доступ">
                <div className={s.row} style={{ flexWrap: 'wrap' }}>
                  <div>
                    <h3 className={s.h2}>Личный доступ</h3>
                    <div className={`${s.small} ${s.muted}`} style={{ marginTop: 4 }}>«Как у всех» — по общему каталогу. «Открыть» — даже платное или выключенное. «Закрыть» — только ему.</div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className={s.btn} disabled={!dirty || busy} onClick={() => setDraft(card.access)}>Отменить</button>
                    <button type="button" className={s.neon} disabled={!dirty || busy} onClick={saveAccess}>{busy ? 'Сохраняю…' : 'Сохранить'}</button>
                  </div>
                </div>
                <AcademyRow card={card} value={draft.academy.enabled} onChange={(v) => setDraft({ ...draft, academy: v === undefined ? {} : { enabled: v } })} />
                <AccessEditor card={card} draft={draft} setDraft={setDraft} />
                {card.updatedAt && <div className={`${s.small} ${s.muted}`} style={{ marginTop: 10 }}>Последнее изменение: {fmtWhen(card.updatedAt)} · {card.updatedBy}</div>}
              </section>
            </>
          )}
        </div>
      </div>
    </>
  )
}

function overridesOf(a: UserAccess): number {
  let n = a.academy.enabled === undefined ? 0 : 1
  for (const g of Object.values(a.games)) n += (g?.enabled === undefined ? 0 : 1) + Object.keys(g?.modes ?? {}).length
  return n
}

function UserHeader({ card }: { card: MafboardUserCard }) {
  const u = card.user
  const visible = card.effective.games.length
  return (
    <section className={s.card}>
      <h2 className={s.h2} style={{ fontSize: 22 }}>{u.name}</h2>
      <div className={s.muted} style={{ marginTop: 4 }}>
        {[u.username ? `@${u.username}` : '', u.phone, u.gomafia ? `GoMafia: ${u.gomafia.nickname}${u.gomafia.club ? ` (${u.gomafia.club})` : ''}` : ''].filter(Boolean).join(' · ')}
      </div>
      <div className={s.grid4} style={{ marginTop: 16 }}>
        {[
          ['Провёл игр', u.gamesHosted.toLocaleString('ru')],
          ['Последняя игра', fmtWhen(u.lastGameAt)],
          ['Был в приложении', fmtWhen(u.lastSeenAt)],
          ['Видит игр', `${visible} из ${card.meta.games.length}${card.effective.academy.enabled ? ' + Академия' : ''}`],
        ].map(([k, v]) => (
          <div key={k}><div className={`${s.small} ${s.muted}`}>{k}</div><div style={{ marginTop: 4, fontWeight: 500 }}>{v}</div></div>
        ))}
      </div>
    </section>
  )
}

type Run = (action: () => Promise<MafboardUserCard>, done: string) => Promise<void>

function ClubsCard({ card, busy, run }: { card: MafboardUserCard; busy: boolean; run: Run }) {
  const u = card.user
  const free = card.clubs.filter((c) => !u.clubs.some((m) => m.id === c.id))
  const [clubId, setClubId] = useState('')
  const [role, setRole] = useState<'judge' | 'owner'>('judge')
  return (
    <section className={s.card} aria-label="Клубы и судейство">
      <h3 className={s.h2}>Клубы и судейство</h3>
      <div className={`${s.small} ${s.muted}`} style={{ margin: '6px 0 8px' }}>
        {u.gomafiaRole === 'president' ? 'Президент своего клуба GoMafia — права в нём берутся из GoMafia. ' : u.gomafiaRole === 'host' ? 'В пуле ведущих клуба GoMafia. ' : ''}
        Судья ведёт игры клуба и видит его историю; владелец ещё и управляет клубом.
      </div>
      {u.clubs.length === 0 && <div className={s.muted} style={{ padding: '8px 0' }}>Ни в одном клубе MafBoard.</div>}
      {u.clubs.map((m) => (
        <div key={m.id} className={s.line} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.3fr) auto auto', gap: 12, alignItems: 'center' }}>
          <span style={{ fontWeight: 500 }}>{m.name}</span>
          <ChoiceRole value={m.role} disabled={busy} onChange={(r) => void run(() => saApi.post(`/panel/mafboard/users/${u.id}/clubs`, { clubId: m.id, role: r }), `${u.name}: ${CLUB_ROLE[r].toLowerCase()} в «${m.name}».`)} />
          <button type="button" className={s.danger} disabled={busy} onClick={() => { if (window.confirm(`Убрать ${u.name} из клуба «${m.name}»?`)) void run(() => saApi.delete(`/panel/mafboard/users/${u.id}/clubs/${m.id}`), `${u.name} больше не в «${m.name}».`) }}>Убрать</button>
        </div>
      ))}
      {free.length > 0 && (
        <form className={s.line} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}
          onSubmit={(e) => { e.preventDefault(); if (!clubId) return; const name = card.clubs.find((c) => c.id === clubId)?.name ?? ''; void run(() => saApi.post(`/panel/mafboard/users/${u.id}/clubs`, { clubId, role }), `${u.name}: ${CLUB_ROLE[role].toLowerCase()} в «${name}».`).then(() => setClubId('')) }}>
          <select className={s.select} value={clubId} onChange={(e) => setClubId(e.target.value)} aria-label="Клуб MafBoard">
            <option value="">Клуб MafBoard…</option>
            {free.map((c) => <option key={c.id} value={c.id}>{c.name}{c.city ? `, ${c.city}` : ''}</option>)}
          </select>
          <select className={s.select} value={role} onChange={(e) => setRole(e.target.value as 'judge' | 'owner')} aria-label="Роль в клубе">
            <option value="judge">Судья</option>
            <option value="owner">Владелец клуба</option>
          </select>
          <button type="submit" className={s.neon} disabled={!clubId || busy}>Добавить</button>
        </form>
      )}
    </section>
  )
}

function ChoiceRole({ value, disabled, onChange }: { value: 'owner' | 'judge'; disabled: boolean; onChange: (r: 'owner' | 'judge') => void }) {
  return (
    <div className={s.segment} role="group" aria-label="Роль в клубе">
      {(['judge', 'owner'] as const).map((r) => (
        <button key={r} type="button" disabled={disabled} className={value === r ? s.segOn : ''} aria-pressed={value === r} onClick={() => value !== r && onChange(r)}>{r === 'judge' ? 'Судья' : 'Владелец'}</button>
      ))}
    </div>
  )
}

function AcademyRow({ card, value, onChange }: { card: MafboardUserCard; value: Choice; onChange: (v: Choice) => void }) {
  return (
    <div className={`${s.row} ${s.line}`} style={{ flexWrap: 'wrap', marginTop: 10 }}>
      <span>
        <span style={{ fontWeight: 500 }}>Академия мафии</span>
        <span className={`${s.small} ${s.muted}`}> · у всех {card.catalog.academy.enabled ? 'открыта' : 'закрыта'}</span>
      </span>
      <ChoiceSegment value={value} label="Академия мафии для этого человека" onChange={onChange} />
    </div>
  )
}

