'use client'
// ─── Личный доступ к играм и режимам: решение на игру и на каждый режим ───
import type { GameModeId, MafboardUserCard, UserAccess } from '../../panelTypes'
import { ChoiceSegment, type Choice } from '../../panelControls'
import s from '../../panel.module.css'

type GameAccess = NonNullable<UserAccess['games'][string]>

/** Без пустых записей: «как у всех» не храним. */
export function cleanAccess(a: UserAccess): UserAccess {
  const games: UserAccess['games'] = {}
  for (const [id, g] of Object.entries(a.games)) {
    const modes = Object.fromEntries(Object.entries(g?.modes ?? {}).filter(([, v]) => v !== undefined))
    const hasModes = Object.keys(modes).length > 0
    if (g?.enabled === undefined && !hasModes) continue
    games[id] = { ...(g?.enabled === undefined ? {} : { enabled: g.enabled }), ...(hasModes ? { modes } : {}) }
  }
  return { games, academy: a.academy.enabled === undefined ? {} : { enabled: a.academy.enabled }, ...(a.note ? { note: a.note } : {}) }
}

export function accessEquals(a: UserAccess, b: UserAccess): boolean {
  return JSON.stringify(sorted(cleanAccess(a))) === JSON.stringify(sorted(cleanAccess(b)))
}

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([x], [y]) => x.localeCompare(y)).map(([k, v]) => [k, sorted(v)]))
  return value
}

/** Режим: undefined → у всех; true → открыт ему; false → закрыт ему. Клик по кругу. */
const nextMode = (v: Choice): Choice => (v === undefined ? true : v === true ? false : undefined)

export function AccessEditor({ card, draft, setDraft }: { card: MafboardUserCard; draft: UserAccess; setDraft: (a: UserAccess) => void }) {
  const setGame = (id: string, patch: (g: GameAccess) => GameAccess) =>
    setDraft({ ...draft, games: { ...draft.games, [id]: patch(draft.games[id] ?? {}) } })

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {card.meta.games.map((meta) => {
        const base = card.catalog.games[meta.id]!
        const own = draft.games[meta.id] ?? {}
        const baseLabel = !base.enabled ? 'у всех выключена' : base.paid ? 'платная — у всех скрыта' : 'у всех открыта'
        const on = own.enabled ?? (base.enabled && !base.paid)
        return (
          <div key={meta.id} className={s.line} style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 0' }}>
            <div className={s.row} style={{ flexWrap: 'wrap' }}>
              <span>
                <span style={{ fontWeight: 500, opacity: on ? 1 : 0.6 }}>{meta.title}</span>
                <span className={`${s.small} ${s.muted}`}> · {baseLabel}</span>
              </span>
              <ChoiceSegment value={own.enabled} label={`${meta.title} для этого человека`} onChange={(v) => setGame(meta.id, (g) => ({ ...g, enabled: v }))} />
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', opacity: on ? 1 : 0.5 }} role="group" aria-label={`Режимы ${meta.title}`}>
              <span className={`${s.small} ${s.muted}`} style={{ marginRight: 4 }}>Режимы:</span>
              {card.meta.modes.map((m) => <ModeChip key={m.id} title={m.title} base={base.modes[m.id]} own={own.modes?.[m.id]} onClick={() => setGame(meta.id, (g) => ({ ...g, modes: { ...g.modes, [m.id]: nextMode(g.modes?.[m.id as GameModeId]) } }))} />)}
            </div>
          </div>
        )
      })}
      <div className={`${s.small} ${s.muted}`} style={{ paddingTop: 10 }}>Режим: нажатие по кругу — как у всех → открыть → закрыть. Рамка — личное решение.</div>
    </div>
  )
}

function ModeChip({ title, base, own, onClick }: { title: string; base: boolean; own: Choice; onClick: () => void }) {
  const on = own ?? base
  const state = own === undefined ? (base ? 'открыт, как у всех' : 'закрыт, как у всех') : own ? 'открыт лично' : 'закрыт лично'
  return (
    <button type="button" className={s.chip} aria-pressed={on} onClick={onClick} title={state} aria-label={`${title}: ${state}`}
      style={own === undefined ? undefined : { borderStyle: 'solid', borderWidth: 2, borderColor: own ? '#34d399' : '#f472b6' }}>
      {title}
    </button>
  )
}
