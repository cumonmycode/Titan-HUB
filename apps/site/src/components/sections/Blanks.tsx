'use client'
/**
 * Бланки ведущего: галочками выбираются листы и вариант файла
 * (обычный цвет · вылеты под обрез · CMYK), одна кнопка скачивает выбранное.
 */
import { useState } from 'react'
import { Download } from 'lucide-react'
import { BLANKS, blankFileName, blankHref, type Blank, type BlankVariant } from '@/content/blanks'

/** Пауза между файлами: браузеры гасят пачку одновременных скачиваний. */
const DOWNLOAD_GAP_MS = 450

function download(b: Blank, v: BlankVariant): void {
  const a = document.createElement('a')
  a.href = blankHref(b.slug, v)
  a.download = blankFileName(b, v)
  document.body.appendChild(a)
  a.click()
  a.remove()
}

function variantLabel(v: BlankVariant): string {
  if (!v.bleed && !v.cmyk) return 'обычный цвет, A4 в край — для принтера'
  return [v.bleed ? 'с вылетами 3 мм под обрез' : 'A4 в край', v.cmyk ? 'CMYK' : 'обычный цвет (RGB)'].join(', ')
}

const pdfCount = (n: number): string => `${n} PDF`

export function Blanks() {
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(BLANKS.map((b) => b.slug)))
  const [variant, setVariant] = useState<BlankVariant>({ bleed: false, cmyk: false })
  const chosen = BLANKS.filter((b) => picked.has(b.slug))

  const toggle = (slug: string) => setPicked((prev) => {
    const next = new Set(prev)
    if (next.has(slug)) next.delete(slug)
    else next.add(slug)
    return next
  })

  const downloadAll = () => {
    chosen.forEach((b, i) => window.setTimeout(() => download(b, variant), i * DOWNLOAD_GAP_MS))
  }

  return (
    <div className="blanks">
      <ul className="blank-list">
        {BLANKS.map((b) => (
          <li key={b.slug}>
            <label className={`blank${picked.has(b.slug) ? ' is-on' : ''}`}>
              <span className={`blank-sheet is-${b.orientation}`}>
                <img src={`/blanks/${b.slug}.webp`} alt={`Бланк: ${b.title}`} loading="lazy" decoding="async" />
              </span>
              <span className="blank-copy">
                <span className="blank-title">
                  <input type="checkbox" checked={picked.has(b.slug)} onChange={() => toggle(b.slug)} />
                  <b>{b.title}</b>
                </span>
                <small>{b.meta}</small>
                <span className="blank-text">{b.text}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>

      <div className="blank-opts">
        <fieldset>
          <legend>Как скачать</legend>
          <label className="rq-check">
            <input type="checkbox" checked={variant.bleed} onChange={(e) => setVariant({ ...variant, bleed: e.target.checked })} />
            <span><b>С вылетами под обрез</b><small>Для типографии: +3 мм с каждой стороны, линия реза размечена в файле (TrimBox). Метки-уголки убраны.</small></span>
          </label>
          <label className="rq-check">
            <input type="checkbox" checked={variant.cmyk} onChange={(e) => setVariant({ ...variant, cmyk: e.target.checked })} />
            <span><b>В CMYK</b><small>Если типография просит макет в CMYK. Для домашнего и офисного принтера не нужно.</small></span>
          </label>
        </fieldset>
        <div className="blank-go">
          <p aria-live="polite">
            {chosen.length ? <>Скачается {pdfCount(chosen.length)}: {variantLabel(variant)}</> : 'Отметьте хотя бы один бланк'}
          </p>
          <button type="button" className="btn btn-primary" disabled={!chosen.length} onClick={downloadAll}>
            <Download size={18} aria-hidden="true" /> Скачать{chosen.length > 1 ? ` ${pdfCount(chosen.length)}` : ''}
          </button>
        </div>
      </div>
    </div>
  )
}
