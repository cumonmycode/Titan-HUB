'use client'
// ─── /superadmin/mafboard — какие игры и уроки Академии видит приложение MafBoard ───
//
// Правки копятся в черновике; «Опубликовать» сохраняет поверх ревизии, которую видела
// страница (409 — кто-то опубликовал раньше: показываем свежую версию). Приложение
// читает api.mafboard.com/v1/catalog при запуске.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { saApi, saPut, SaApiError } from '@/lib/superadminApi'
import type { CatalogResponse, GameModeId, MafboardCatalog } from '../panelTypes'
import { useSaUnauthorized } from '../saAuth'
import { countLabel, fmtWhen } from '../panelText'
import { SaSpinner } from '../ui'
import s from '../panel.module.css'

type Filter = 'all' | 'on' | 'off'

function Switch({ on, label, onToggle, small }: { on: boolean; label: string; onToggle: () => void; small?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onToggle} className={`${s.switch} ${small ? s.switchSmall : ''}`}>
      <span />
    </button>
  )
}

/** Сколько переключателей отличается — как countCatalogChanges на сервере. */
function diffCount(a: MafboardCatalog, b: MafboardCatalog): number {
  let n = 0
  for (const id of Object.keys(a.games)) {
    const x = a.games[id]!, y = b.games[id]
    if (!y) continue
    if (x.enabled !== y.enabled) n++
    if (x.paid !== y.paid) n++
    for (const m of Object.keys(x.modes) as GameModeId[]) if (x.modes[m] !== y.modes[m]) n++
  }
  if (a.academy.enabled !== b.academy.enabled) n++
  for (const id of Object.keys(a.academy.tracks)) {
    const x = a.academy.tracks[id]!, y = b.academy.tracks[id]
    if (!y) continue
    if (x.enabled !== y.enabled) n++
    x.lessons.forEach((on, i) => { if (on !== y.lessons[i]) n++ })
  }
  return n
}

export default function MafboardPage() {
  const signalUnauthorized = useSaUnauthorized()
  const [saved, setSaved] = useState<CatalogResponse | null>(null)
  const [draft, setDraft] = useState<MafboardCatalog | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const fail = useCallback((e: unknown, fallback: string) => {
    if (e instanceof SaApiError && e.status === 401) return signalUnauthorized()
    setError(e instanceof SaApiError ? e.message : fallback)
  }, [signalUnauthorized])

  useEffect(() => {
    saApi.get<CatalogResponse>('/panel/mafboard/catalog')
      .then((res) => { setSaved(res); setDraft(res.catalog) })
      .catch((e) => fail(e, 'Не удалось загрузить игры MafBoard'))
  }, [fail])

  const changes = useMemo(() => (saved && draft ? diffCount(saved.catalog, draft) : 0), [saved, draft])

  if (!saved || !draft) return error ? <div className={s.banner}>{error}</div> : <SaSpinner label="Загружаю игры MafBoard…" />

  const meta = saved.meta
  const setGame = (id: string, patch: (g: MafboardCatalog['games'][string]) => MafboardCatalog['games'][string]) =>
    setDraft((d) => (d ? { ...d, games: { ...d.games, [id]: patch(d.games[id]!) } } : d))
  const setTrack = (id: string, patch: (t: MafboardCatalog['academy']['tracks'][string]) => MafboardCatalog['academy']['tracks'][string]) =>
    setDraft((d) => (d ? { ...d, academy: { ...d.academy, tracks: { ...d.academy.tracks, [id]: patch(d.academy.tracks[id]!) } } } : d))

  async function publish() {
    if (!saved || !draft) return
    setBusy(true); setError(''); setNotice('')
    try {
      const res = await saPut<CatalogResponse>('/panel/mafboard/catalog', { revision: saved.revision, catalog: draft })
      setSaved(res); setDraft(res.catalog)
      setNotice(res.changes ? `Опубликовано: ${countLabel(res.changes, 'изменение', 'изменения', 'изменений')}. Приложения увидят его при следующем запуске.` : 'Опубликовано.')
    } catch (e) {
      if (e instanceof SaApiError && e.status === 409) {
        const current = (e.data as { current?: CatalogResponse } | undefined)?.current
        if (current) { setSaved(current); setDraft(current.catalog) }
        setError('Пока вы правили, игры опубликовали в другом окне. Показана свежая версия — повторите свои изменения.')
      } else fail(e, 'Не удалось опубликовать')
    } finally {
      setBusy(false)
    }
  }

  const enabledGames = meta.games.filter((g) => draft.games[g.id]?.enabled).length
  const visibleGames = meta.games.filter((g) => {
    const on = draft.games[g.id]?.enabled
    return filter === 'all' || (filter === 'on' ? on : !on)
  })

  return (
    <>
      <div className={s.row} style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div>
          <h1 className={s.h1}>MafBoard</h1>
          <div className={s.muted} style={{ marginTop: 6 }}>Игры и Академия. Выключили здесь — пропало из приложения у всех.</div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className={`${s.pill} ${changes ? s.warn : s.ok}`}>{changes ? `Не опубликовано: ${changes}` : 'Всё опубликовано'}</span>
          <button type="button" className={s.btn} disabled={!changes || busy} onClick={() => { setDraft(saved.catalog); setNotice(''); setError('') }}>Отменить</button>
          <button type="button" className={s.neon} disabled={!changes || busy} onClick={publish}>{busy ? 'Публикую…' : 'Опубликовать'}</button>
        </div>
      </div>

      {error && <div className={s.banner} role="alert">{error}</div>}
      {notice && <div className={s.note} role="status">{notice}</div>}

      <div className={s.card} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16 }}>
        <div><div className={`${s.small} ${s.muted}`}>Игр включено</div><div className={s.h2} style={{ marginTop: 4 }}>{enabledGames} из {meta.games.length}</div></div>
        <div><div className={`${s.small} ${s.muted}`}>Версия каталога</div><div className={s.h2} style={{ marginTop: 4 }}>{saved.revision || 'ещё не публиковали'}</div></div>
        <div><div className={`${s.small} ${s.muted}`}>Последняя публикация</div><div className={s.h2} style={{ marginTop: 4 }}>{saved.updatedAt ? `${fmtWhen(saved.updatedAt)} · ${saved.updatedBy ?? ''}` : '—'}</div></div>
        <div><div className={`${s.small} ${s.muted}`}>Приложение читает</div><div className={s.h2} style={{ marginTop: 4, fontSize: 14 }}>api.mafboard.com/v1/catalog</div></div>
      </div>

      <div className={s.row} style={{ flexWrap: 'wrap' }}>
        <h2 className={s.h2} style={{ fontSize: 20 }}>Другие игры</h2>
        <div className={s.segment} role="group" aria-label="Показать игры">
          {([['all', 'Все'], ['on', 'Включены'], ['off', 'Выключены']] as const).map(([key, label]) => (
            <button key={key} type="button" className={filter === key ? s.segOn : ''} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>
          ))}
        </div>
      </div>

      <div className={s.grid3}>
        {visibleGames.map((g) => {
          const game = draft.games[g.id]!
          return (
            <article key={g.id} className={s.card} style={{ display: 'flex', flexDirection: 'column', gap: 10, opacity: game.enabled ? 1 : 0.6 }}>
              <div className={s.row}>
                <h3 className={s.h2}>{g.title}</h3>
                <Switch on={game.enabled} label={`${g.title}: показывать в приложении`} onToggle={() => setGame(g.id, (x) => ({ ...x, enabled: !x.enabled }))} />
              </div>
              <div className={`${s.muted}`} style={{ fontSize: 13, lineHeight: 1.45 }}>{g.blurb}</div>
              <div className={s.small} style={{ color: '#C4B5FD' }}>{g.content}</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label={`Режимы игры ${g.title}`}>
                {meta.modes.map((m) => (
                  <button key={m.id} type="button" className={s.chip} aria-pressed={game.modes[m.id]} onClick={() => setGame(g.id, (x) => ({ ...x, modes: { ...x.modes, [m.id]: !x.modes[m.id] } }))}>{m.title}</button>
                ))}
              </div>
              <div className={`${s.row} ${s.line}`} style={{ marginTop: 'auto', paddingBottom: 0 }}>
                <span className={`${s.small} ${s.muted}`}>Доступ</span>
                <div className={s.segment} role="group" aria-label={`Кому доступна игра ${g.title}`}>
                  <button type="button" className={!game.paid ? s.segOn : ''} aria-pressed={!game.paid} onClick={() => setGame(g.id, (x) => ({ ...x, paid: false }))}>Всем</button>
                  <button type="button" className={game.paid ? s.segOn : ''} aria-pressed={game.paid} onClick={() => setGame(g.id, (x) => ({ ...x, paid: true }))}>Платно</button>
                </div>
              </div>
            </article>
          )
        })}
        {visibleGames.length === 0 && <div className={s.muted}>Таких игр нет.</div>}
      </div>

      <div className={s.row} style={{ flexWrap: 'wrap', marginTop: 8 }}>
        <div>
          <h2 className={s.h2} style={{ fontSize: 20 }}>Академия мафии</h2>
          <div className={`${s.small} ${s.muted}`} style={{ marginTop: 4 }}>Платный раздел: кому открыт — в карточке человека, раздел «Люди». Устройства только у тренера.</div>
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className={s.muted}>Академия видна в приложении</span>
          <Switch on={draft.academy.enabled} label="Академия мафии видна в приложении" onToggle={() => setDraft((d) => (d ? { ...d, academy: { ...d.academy, enabled: !d.academy.enabled } } : d))} />
        </label>
      </div>

      <div className={s.grid2}>
        {meta.tracks.map((t) => {
          const track = draft.academy.tracks[t.id]!
          const on = track.enabled && draft.academy.enabled
          return (
            <section key={t.id} className={s.card} style={{ opacity: on ? 1 : 0.6 }} aria-label={t.title}>
              <div className={s.row} style={{ marginBottom: 8 }}>
                <div>
                  <h3 className={s.h2}>{t.title}</h3>
                  <div className={`${s.small} ${s.muted}`} style={{ marginTop: 3 }}>{countLabel(track.lessons.filter(Boolean).length, 'урок открыт', 'урока открыто', 'уроков открыто')} из {t.lessons.length}</div>
                </div>
                <Switch on={track.enabled} label={`${t.title}: показывать`} onToggle={() => setTrack(t.id, (x) => ({ ...x, enabled: !x.enabled }))} />
              </div>
              {t.lessons.map((title, i) => (
                <div key={title} className={`${s.row} ${s.line}`} style={{ padding: '7px 0' }}>
                  <span style={{ display: 'flex', gap: 12, alignItems: 'center', color: track.lessons[i] ? '#EDEAF7' : '#6F6A82' }}>
                    <span style={{ width: 22, color: '#8B85A0', fontVariantNumeric: 'tabular-nums' }}>{String(i + 1).padStart(2, '0')}</span>{title}
                  </span>
                  <Switch small on={Boolean(track.lessons[i])} label={`Урок ${i + 1} «${title}»`} onToggle={() => setTrack(t.id, (x) => ({ ...x, lessons: x.lessons.map((v, j) => (j === i ? !v : v)) }))} />
                </div>
              ))}
            </section>
          )
        })}
      </div>
    </>
  )
}
