'use client'
// ─── /superadmin/club-people — клиенты, сотрудники и владельцы всех клубов MafHUB ───
//
// У каждого клуба своя база; сервер обходит их все. В карточке — роль и права сотрудника,
// те же, что владелец клуба меняет в «Управлении → Персонал». Изменения действуют сразу.
import { Suspense, useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { saApi, SaApiError } from '@/lib/superadminApi'
import type { HubPeopleResponse, HubPerson, HubPersonResponse, HubRole } from '../panelTypes'
import { useSaUnauthorized } from '../saAuth'
import { countLabel, fmtWhen } from '../panelText'
import { SaSpinner } from '../ui'
import { Switch } from '../panelControls'
import s from '../panel.module.css'

const ROLE_LABEL: Record<HubRole, string> = { owner: 'Владелец', staff: 'Сотрудник', client: 'Клиент', tablet: 'Устройство' }
const ROLE_TONE: Record<HubRole, string> = { owner: s.warn!, staff: s.ok!, client: '', tablet: '' }
const ROLE_FILTERS: Array<[HubRole | '', string]> = [['', 'Все'], ['owner', 'Владельцы'], ['staff', 'Сотрудники'], ['client', 'Клиенты']]

export default function ClubPeoplePage() {
  return (
    <Suspense fallback={<SaSpinner label="Загружаю людей клубов…" />}>
      <ClubPeople />
    </Suspense>
  )
}

const keyOf = (p: { clubId: string; id: string }) => `${p.clubId}/${p.id}`

function initials(name: string): string {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?'
}

function ClubPeople() {
  const signalUnauthorized = useSaUnauthorized()
  const router = useRouter()
  const params = useSearchParams()
  const q = params.get('q') ?? ''
  const club = params.get('club') ?? ''
  const role = (params.get('role') ?? '') as HubRole | ''
  const [query, setQuery] = useState(q)
  const [data, setData] = useState<HubPeopleResponse | null>(null)
  const [selected, setSelected] = useState<string | null>(params.get('p'))
  const [card, setCard] = useState<HubPersonResponse | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const fail = useCallback((e: unknown, fallback: string) => {
    if (e instanceof SaApiError && e.status === 401) return signalUnauthorized()
    setError(e instanceof SaApiError ? e.message : fallback)
  }, [signalUnauthorized])

  const go = useCallback((patch: Record<string, string>) => {
    const next = new URLSearchParams({ q, club, role, ...patch })
    for (const [k, v] of [...next]) if (!v) next.delete(k)
    router.push(`/superadmin/club-people?${next}`)
  }, [q, club, role, router])

  useEffect(() => { setQuery(q) }, [q])

  useEffect(() => {
    setData(null)
    const qs = new URLSearchParams({ q, club, role })
    saApi.get<HubPeopleResponse>(`/panel/hub/people?${qs}`)
      .then((res) => { setData(res); setSelected((cur) => cur ?? (res.people[0] ? keyOf(res.people[0]) : null)) })
      .catch((e) => fail(e, 'Не удалось загрузить людей клубов'))
  }, [q, club, role, fail])

  useEffect(() => {
    setCard(null); setNotice('')
    if (!selected) return
    saApi.get<HubPersonResponse>(`/panel/hub/people/${selected}`).then(setCard).catch((e) => fail(e, 'Не удалось открыть карточку'))
  }, [selected, fail])

  async function save(patch: { role?: 'owner' | 'staff' | 'client'; permissions?: Record<string, boolean> }, done: string) {
    if (!selected) return
    setBusy(true); setError(''); setNotice('')
    try {
      const res = await saApi.patch<HubPersonResponse>(`/panel/hub/people/${selected}`, patch)
      setCard(res)
      setData((d) => (d ? { ...d, people: d.people.map((p) => (keyOf(p) === selected ? { ...p, role: res.person.role } : p)) } : d))
      setNotice(done)
    } catch (e) {
      fail(e, 'Не получилось сохранить')
    } finally {
      setBusy(false)
    }
  }

  const counts = data ? data.people.reduce<Record<string, number>>((acc, p) => ({ ...acc, [p.role]: (acc[p.role] ?? 0) + 1 }), {}) : {}
  const offline = data?.clubs.filter((c) => !c.available) ?? []

  return (
    <>
      <div className={s.row} style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div>
          <h1 className={s.h1}>Люди клубов</h1>
          <div className={s.muted} style={{ marginTop: 6 }}>Клиенты, сотрудники и владельцы всех клубов MafHUB. Роль и права меняются сразу.</div>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); go({ q: query.trim() }) }} style={{ display: 'flex', gap: 8 }}>
          <input className={s.input} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ник, имя, телефон или @telegram" aria-label="Поиск по людям клубов" style={{ minWidth: 260 }} />
          <button type="submit" className={s.btn}>Найти</button>
        </form>
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <div className={s.segment} role="group" aria-label="Роль">
          {ROLE_FILTERS.map(([key, label]) => (
            <button key={label} type="button" className={role === key ? s.segOn : ''} aria-pressed={role === key} onClick={() => go({ role: key })}>{label}</button>
          ))}
        </div>
        <select className={s.select} value={club} onChange={(e) => go({ club: e.target.value })} aria-label="Клуб">
          <option value="">Все клубы</option>
          {data?.clubs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {data && (
          <span className={`${s.small} ${s.muted}`}>
            {[counts.owner && countLabel(counts.owner, 'владелец', 'владельца', 'владельцев'), counts.staff && countLabel(counts.staff, 'сотрудник', 'сотрудника', 'сотрудников'), counts.client && countLabel(counts.client, 'клиент', 'клиента', 'клиентов')].filter(Boolean).join(' · ') || 'Никого'}
            {data.truncated ? ' — показаны первые, уточните поиск' : ''}
          </span>
        )}
      </div>

      {offline.length > 0 && <div className={s.note}>Не ответила база клуба: {offline.map((c) => c.name).join(', ')}. Его людей сейчас нет в списке.</div>}
      {error && <div className={s.banner} role="alert">{error}</div>}

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <section className={s.card} style={{ flex: '1 1 300px', maxWidth: 420, padding: 10, maxHeight: '72vh', overflowY: 'auto' }} aria-label="Список людей клубов">
          {!data && <SaSpinner />}
          {data?.people.length === 0 && <div className={s.muted} style={{ padding: 12 }}>Никого не нашли.</div>}
          {data?.people.map((p) => <PersonRow key={keyOf(p)} p={p} active={keyOf(p) === selected} showClub={!club} onPick={() => setSelected(keyOf(p))} />)}
        </section>

        <div style={{ flex: '999 1 520px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {!selected && <div className={s.muted}>Выберите человека слева.</div>}
          {selected && !card && <SaSpinner label="Открываю карточку…" />}
          {notice && <div className={s.note} role="status">{notice}</div>}
          {card && <PersonCard card={card} busy={busy} save={save} />}
        </div>
      </div>
    </>
  )
}

function PersonRow({ p, active, showClub, onPick }: { p: HubPerson; active: boolean; showClub: boolean; onPick: () => void }) {
  return (
    <button type="button" onClick={onPick} aria-current={active ? 'true' : undefined}
      style={{ display: 'flex', gap: 12, alignItems: 'center', width: '100%', padding: 10, borderRadius: 12, cursor: 'pointer', textAlign: 'left', font: 'inherit', color: 'inherit',
        border: `1px solid ${active ? 'rgba(217,70,239,.45)' : 'transparent'}`, background: active ? 'linear-gradient(90deg, rgba(118,69,243,.22), rgba(217,70,239,.06))' : 'transparent' }}>
      <Avatar name={p.nickname} url={p.photoUrl} size={36} />
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, flex: 1 }}>
        <span style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.nickname}</span>
        <span className={`${s.small} ${s.muted}`} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {[showClub ? p.clubName : '', p.fullName, p.tgUsername ? `@${p.tgUsername}` : ''].filter(Boolean).join(' · ')}
        </span>
      </span>
      {p.role !== 'client' && <span className={`${s.pill} ${ROLE_TONE[p.role]}`}>{ROLE_LABEL[p.role]}</span>}
    </button>
  )
}

function Avatar({ name, url, size }: { name: string; url: string | null; size: number }) {
  const [broken, setBroken] = useState(false)
  const box = { width: size, height: size, borderRadius: '50%', flex: 'none' } as const
  // eslint-disable-next-line @next/next/no-img-element
  if (url && !broken) return <img src={url} alt="" style={{ ...box, objectFit: 'cover' }} onError={() => setBroken(true)} />
  return <span style={{ ...box, background: '#221D33', color: '#CFC9FF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, fontSize: size / 2.6 }}>{initials(name)}</span>
}

type Save = (patch: { role?: 'owner' | 'staff' | 'client'; permissions?: Record<string, boolean> }, done: string) => Promise<void>

function PersonCard({ card, busy, save }: { card: HubPersonResponse; busy: boolean; save: Save }) {
  const p = card.person
  const [perms, setPerms] = useState(p.permissions)
  useEffect(() => { setPerms(p.permissions) }, [p])
  const changed = card.permissions.some((x) => perms[x.key] !== p.permissions[x.key])
  const isStaff = p.role === 'staff'

  function setRole(role: 'owner' | 'staff' | 'client') {
    if (role === p.role) return
    const text = role === 'client'
      ? `Убрать у ${p.nickname} доступ к HUB клуба «${p.clubName}»? Останется клиентом.`
      : `Сделать ${p.nickname} ${role === 'owner' ? 'владельцем' : 'сотрудником'} клуба «${p.clubName}»?`
    if (window.confirm(text)) void save({ role }, `«${p.nickname}» теперь ${ROLE_LABEL[role].toLowerCase()}.`)
  }

  return (
    <>
      <section className={s.card}>
        <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <Avatar name={p.nickname} url={p.photoUrl} size={56} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
            <h2 className={s.h2} style={{ fontSize: 22 }}>{p.nickname}</h2>
            <div className={s.muted}>{[p.fullName, p.phone, p.tgUsername ? `@${p.tgUsername}` : ''].filter(Boolean).join(' · ') || 'Контактов нет'}</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <span className={`${s.pill} ${ROLE_TONE[p.role]}`}>{ROLE_LABEL[p.role]}</span>
              <span className={s.pill}>{p.clubName}</span>
              {p.isResident && <span className={`${s.pill} ${s.ok}`}>резидент</span>}
              {p.registrationStatus === 'pending' && <span className={`${s.pill} ${s.warn}`}>ждёт подтверждения в клубе</span>}
            </div>
          </div>
        </div>
        <div className={s.grid4} style={{ marginTop: 16 }}>
          {[
            ['Баланс', `${p.balance.toLocaleString('ru')} ₽`],
            ['Бонусы', p.bonusPoints.toLocaleString('ru')],
            ['Чеков', p.checks.toLocaleString('ru')],
            ['Последний чек', fmtWhen(p.lastCheckAt)],
          ].map(([k, v]) => (
            <div key={k}><div className={`${s.small} ${s.muted}`}>{k}</div><div style={{ marginTop: 4, fontWeight: 500 }}>{v}</div></div>
          ))}
        </div>
      </section>

      {p.role === 'tablet' ? (
        <div className={s.note}>Это устройство клуба (планшет кассы) — роль и права у него не меняются.</div>
      ) : (
        <section className={s.card} aria-label="Роль в клубе">
          <h3 className={s.h2}>Роль в клубе</h3>
          <div className={`${s.small} ${s.muted}`} style={{ margin: '6px 0 12px' }}>Владелец видит и меняет всё. Сотрудник — то, что включено ниже. Клиент в HUB не входит.</div>
          <div className={s.segment} role="group" aria-label="Роль">
            {(['owner', 'staff', 'client'] as const).map((r) => (
              <button key={r} type="button" disabled={busy} className={p.role === r ? s.segOn : ''} aria-pressed={p.role === r} onClick={() => setRole(r)}>{ROLE_LABEL[r]}</button>
            ))}
          </div>
        </section>
      )}

      {isStaff && (
        <section className={s.card} aria-label="Права сотрудника">
          <div className={s.row}>
            <h3 className={s.h2}>Права сотрудника</h3>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className={s.btn} disabled={!changed || busy} onClick={() => setPerms(p.permissions)}>Отменить</button>
              <button type="button" className={s.neon} disabled={!changed || busy} onClick={() => void save({ permissions: perms }, `Права «${p.nickname}» сохранены.`)}>{busy ? 'Сохраняю…' : 'Сохранить'}</button>
            </div>
          </div>
          <div className={s.grid2} style={{ marginTop: 10, gap: '0 24px' }}>
            {card.permissions.map((x) => (
              <div key={x.key} className={`${s.row} ${s.line}`} style={{ padding: '9px 0' }}>
                <span>
                  {x.label}
                  {!(x.key in p.permissionsSet) && <span className={`${s.small} ${s.muted}`}> · по умолчанию</span>}
                </span>
                <Switch small on={Boolean(perms[x.key])} label={`${x.label} для ${p.nickname}`} disabled={busy} onToggle={() => setPerms((cur) => ({ ...cur, [x.key]: !cur[x.key] }))} />
              </div>
            ))}
          </div>
        </section>
      )}
      {p.role === 'owner' && <div className={s.note}>У владельца клуба все права — отдельно их не настраивают.</div>}
    </>
  )
}
