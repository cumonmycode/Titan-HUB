'use client'
// ─── Переключатели панели: вкл/выкл и «как у всех / открыть / закрыть» ───
import s from './panel.module.css'

export function Switch({ on, label, onToggle, small, disabled }: { on: boolean; label: string; onToggle: () => void; small?: boolean; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onToggle} disabled={disabled} className={`${s.switch} ${small ? s.switchSmall : ''}`}>
      <span />
    </button>
  )
}

/** Личное решение поверх общего: undefined — как у всех. */
export type Choice = boolean | undefined

export function ChoiceSegment({ value, label, onChange, inheritLabel = 'Как у всех' }: { value: Choice; label: string; onChange: (v: Choice) => void; inheritLabel?: string }) {
  const options: Array<[Choice, string]> = [[undefined, inheritLabel], [true, 'Открыть'], [false, 'Закрыть']]
  return (
    <div className={s.segment} role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={text} type="button" className={value === v ? s.segOn : ''} aria-pressed={value === v} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  )
}
