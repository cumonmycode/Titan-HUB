'use client'
/**
 * Тема оформления экрана-меню (раздел «Экраны»): вид (тёмный, светлый или по
 * расписанию), «праздники сами» и выбор темы из каталога сервера — классические,
 * общие и праздничные. Сохраняется сразу; ТВ сам переключится в течение 20 секунд.
 * Миниатюры — public/tv-themes/<тема>-<вид>.jpg, предпросмотр —
 * /screen/<id>?theme=<тема>&variant=<вид> (не меняя выбор).
 */
import React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { Icon } from '@/components/Icon'
import { useToast } from '@/components/Toast'
import { Chip, INP, LBL, ToggleRow } from '@/components/manage/DesignSystem'
import {
  APPEARANCES, THEME_GROUPS, screenKey, variantNow,
  type Appearance, type Screen, type ScreenSlide, type ScreenTheme, type ThemeVariant,
} from '@/lib/screens'

type Detail = { screen: Screen; slides: ScreenSlide[] }
type Catalog = { themes: ScreenTheme[]; holiday: string | null }
type Patch = Partial<Pick<Screen, 'theme' | 'appearance' | 'lightFrom' | 'darkFrom' | 'holidayAuto'>>

const HM = /^([01]\d|2[0-3]):[0-5]\d$/

export function ScreenThemePicker({ screen, isOwner }: { screen: Screen; isOwner: boolean }) {
  const qc = useQueryClient()
  const { show } = useToast()
  const key = screenKey(screen.id)
  const catalog = useQuery({
    queryKey: ['screen-themes'],
    queryFn: () => api.get<Catalog>('/screens/themes'),
    staleTime: 10 * 60_000,
  })
  const themes = catalog.data?.themes ?? []
  const nameOf = (k: string) => themes.find((t) => t.key === k)?.name ?? k

  const save = useMutation({
    mutationFn: (patch: Patch) => api.patch(`/screens/${screen.id}`, patch),
    onMutate: (patch) => {
      const prev = qc.getQueryData<Detail>(key)
      qc.setQueryData<Detail>(key, (old) => (old ? { ...old, screen: { ...old.screen, ...patch } } : old))
      return { prev }
    },
    onSuccess: (_d, patch) => {
      if (patch.theme) show(`Тема «${nameOf(patch.theme)}» — ТВ переключится в течение 20 секунд`, 'success')
    },
    onError: (_e, _p, ctx) => {
      qc.setQueryData(key, ctx?.prev)
      show('Не удалось сохранить оформление', 'error')
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['screens'] }),
  })

  const appearance: Appearance = screen.appearance ?? 'dark'
  const lightFrom = screen.lightFrom ?? '10:00'
  const darkFrom = screen.darkFrom ?? '18:00'
  const shown = variantNow(appearance, lightFrom, darkFrom)
  const holidayNow = catalog.data?.holiday ?? null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <span style={LBL}>Вид</span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          {APPEARANCES.map((a) => (
            <Chip key={a.key} active={appearance === a.key} onClick={() => { if (isOwner && appearance !== a.key) save.mutate({ appearance: a.key }) }}>
              {a.label}
            </Chip>
          ))}
        </div>
        {appearance === 'auto' && (
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 10 }}>
            <TimeField label="Светлая с" value={lightFrom} disabled={!isOwner} onSave={(v) => save.mutate({ lightFrom: v })} />
            <TimeField label="Тёмная с" value={darkFrom} disabled={!isOwner} onSave={(v) => save.mutate({ darkFrom: v })} />
          </div>
        )}
        <p style={{ fontSize: 12, color: 'var(--on-surface-variant)', margin: '8px 0 0', lineHeight: 1.45 }}>
          {appearance === 'auto'
            ? `Время клуба. Сейчас на экране — ${shown === 'light' ? 'светлая' : 'тёмная'}.`
            : 'У каждой темы есть светлый и тёмный вид.'}
        </p>
      </div>

      <ToggleRow
        label="Праздники сами"
        subtitle={screen.holidayAuto && holidayNow
          ? `Сейчас «${nameOf(holidayNow)}» — пока он идёт, экран показывает его тему`
          : 'В дни праздника экран сам показывает его тему, потом возвращается к выбранной'}
        value={!!screen.holidayAuto}
        onChange={(v) => { if (isOwner) save.mutate({ holidayAuto: v }) }}
      />

      {catalog.isLoading && <p style={{ fontSize: 13, color: 'var(--on-surface-variant)', margin: 0 }}>Загружаем темы…</p>}
      {catalog.isError && <p style={{ fontSize: 13, color: '#f87171', margin: 0 }}>Не удалось загрузить темы</p>}

      {THEME_GROUPS.map((g) => {
        const list = themes.filter((t) => t.group === g.key)
        if (!list.length) return null
        return (
          <div key={g.key}>
            <span style={LBL}>{g.label}</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(112px, 1fr))', gap: 12, marginTop: 10 }}>
              {list.map((t) => (
                <ThemeTile
                  key={t.key}
                  theme={t}
                  variant={shown}
                  active={screen.theme === t.key}
                  isOwner={isOwner}
                  screenId={screen.id}
                  onChoose={() => save.mutate({ theme: t.key })}
                />
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function ThemeTile({ theme: t, variant, active, isOwner, screenId, onChoose }: {
  theme: ScreenTheme
  variant: ThemeVariant
  active: boolean
  isOwner: boolean
  screenId: string
  onChoose: () => void
}) {
  const sw = t.swatch[variant]
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ position: 'relative' }}>
        <button
          onClick={() => { if (isOwner && !active) onChoose() }}
          disabled={!isOwner}
          aria-pressed={active}
          aria-label={`Тема «${t.name}»`}
          style={{
            position: 'relative', display: 'block', width: '100%', padding: 0, borderRadius: 14, overflow: 'hidden', cursor: isOwner ? 'pointer' : 'default',
            border: active ? '2px solid #a78bfa' : '2px solid rgba(255,255,255,0.08)',
            boxShadow: active ? '0 6px 22px rgba(139,92,246,0.35)' : 'none',
            // Пока картинка грузится — цвета темы.
            background: `linear-gradient(180deg, ${sw.bg} 0%, ${sw.bg2} 78%, ${sw.band} 78%, ${sw.band2} 100%)`,
            aspectRatio: '9 / 16', transition: 'border-color .15s, box-shadow .15s',
          }}
        >
          <img src={`/tv-themes/${t.key}-${variant}.jpg`} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
          {active && (
            <span style={{ position: 'absolute', top: 8, right: 8, width: 24, height: 24, borderRadius: 12, background: '#8B5CF6', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.4)' }}>
              <Icon name="check" size={15} color="#fff" />
            </span>
          )}
        </button>
        <a
          href={`/screen/${screenId}?theme=${t.key}&variant=${variant}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Предпросмотр «${t.name}»`}
          title="Предпросмотр"
          style={{ position: 'absolute', right: 8, bottom: 8, width: 28, height: 28, borderRadius: 9, background: 'rgba(15,11,23,0.78)', border: '1px solid rgba(255,255,255,0.18)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="open_in_new" size={14} />
        </a>
      </div>
      <div>
        <p style={{ fontSize: 12.5, fontWeight: 700, margin: 0, color: active ? '#c4b5fd' : 'var(--on-surface)', overflowWrap: 'anywhere' }}>{t.name}</p>
        <p style={{ fontSize: 11, color: 'var(--on-surface-variant)', margin: '1px 0 0', lineHeight: 1.3 }}>{t.dates ?? t.note}</p>
      </div>
    </div>
  )
}

/** Время ЧЧ:ММ; сохраняется, когда введено целиком и изменилось. */
function TimeField({ label, value, disabled, onSave }: { label: string; value: string; disabled: boolean; onSave: (v: string) => void }) {
  const [draft, setDraft] = React.useState(value)
  React.useEffect(() => { setDraft(value) }, [value])
  const commit = () => { if (HM.test(draft) && draft !== value) onSave(draft); else setDraft(value) }
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--on-surface-variant)' }}>
      {label}
      <input
        type="time"
        value={draft}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') commit() }}
        style={{ ...INP, width: 130 }}
      />
    </label>
  )
}
