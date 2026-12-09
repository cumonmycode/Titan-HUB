#!/usr/bin/env node
/**
 * Сборка бланков-протоколов для сайта (раздел «О клубе», src/content/blanks.ts).
 *
 * Источник — HTML-генераторы в blanks/src (рисуются в headless Chrome, шрифты с Google Fonts).
 * На каждый бланк — четыре PDF в public/blanks:
 *   <slug>.pdf              обычный цвет (RGB), лист A4 в край — для офисного принтера;
 *   <slug>-bleed.pdf        с вылетами 3 мм под обрез, TrimBox/BleedBox — для типографии;
 *   <slug>-cmyk.pdf         обычный лист в CMYK;
 *   <slug>-bleed-cmyk.pdf   вылеты + CMYK.
 *
 * И превью <slug>.webp для карточки.
 *
 * Нужны Google Chrome, Ghostscript, poppler и webp (brew install ghostscript poppler webp).
 * Запуск: node apps/site/blanks/build.mjs
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** slug совпадает с файлом в blanks/src и с src/content/blanks.ts. */
const BLANKS = [
  { slug: 'protokol-igry', orientation: 'landscape' },
  { slug: 'protokol-gorodskaya', orientation: 'landscape' },
  { slug: 'protokol-vyezdnaya', orientation: 'landscape' },
  { slug: 'protokol-bunker', orientation: 'portrait' },
]
const BLEED_MM = 3

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = join(HERE, '..', 'public', 'blanks')
const CHROME = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const GS = process.env.GS_BIN ?? 'gs'
const MM_TO_PT = 72 / 25.4
const FONT_WAIT_MS = 15000
const MIN_PDF_BYTES = 10_000
const PREVIEW_PX = 800

const size = (b) => (b.orientation === 'landscape' ? { w: 297, h: 210 } : { w: 210, h: 297 })

/** Лист под обрез: страница больше на вылет с каждой стороны, лист по центру, декоративные уголки-метки убраны. */
function withBleed(html, b) {
  const { w, h } = size(b)
  const W = w + 2 * BLEED_MM, H = h + 2 * BLEED_MM
  const css = `<style>
  @page { size: ${W}mm ${H}mm; margin: 0; }
  html, body { width: ${W}mm !important; height: ${H}mm !important; }
  body { padding: ${BLEED_MM}mm !important; }
  .crop { display: none !important; }
</style>`
  return html.replace('</head>', `${css}\n</head>`)
}

function printPdf(htmlPath, pdfPath, profileDir) {
  execFileSync(CHROME, [
    '--headless', '--disable-gpu', '--no-pdf-header-footer', '--hide-scrollbars',
    `--user-data-dir=${profileDir}`, `--virtual-time-budget=${FONT_WAIT_MS}`,
    `--print-to-pdf=${pdfPath}`, `file://${htmlPath}`,
  ], { stdio: 'pipe' })
  if (!existsSync(pdfPath) || statSync(pdfPath).size < MIN_PDF_BYTES) throw new Error(`Chrome не напечатал ${pdfPath}`)
}

/** Ghostscript: перевод в CMYK и/или разметка TrimBox/BleedBox. */
function ghostscript(input, output, b, { cmyk, bleed }) {
  const args = ['-dSAFER', '-dBATCH', '-dNOPAUSE', '-dQUIET', '-sDEVICE=pdfwrite', '-dCompatibilityLevel=1.6', '-dPDFSETTINGS=/prepress']
  if (cmyk) args.push('-sColorConversionStrategy=CMYK', '-sProcessColorModel=DeviceCMYK')
  else args.push('-sColorConversionStrategy=LeaveColorUnchanged')
  args.push(`-sOutputFile=${output}`)
  if (bleed) {
    const { w, h } = size(b)
    const pt = (mm) => (mm * MM_TO_PT).toFixed(2)
    const trim = `[${pt(BLEED_MM)} ${pt(BLEED_MM)} ${pt(w + BLEED_MM)} ${pt(h + BLEED_MM)}]`
    const full = `[0 0 ${pt(w + 2 * BLEED_MM)} ${pt(h + 2 * BLEED_MM)}]`
    // /PAGES pdfmark новый интерпретатор gs игнорирует — ставим поля на каждую страницу в EndPage
    args.push('-c', `<< /EndPage { exch pop 2 ne dup { [/TrimBox ${trim} /BleedBox ${full} /PAGE pdfmark } if } >> setpagedevice`, '-f')
  }
  args.push(input)
  execFileSync(GS, args, { stdio: 'pipe' })
}

function buildOne(b, work, profile) {
  const srcPath = join(HERE, 'src', `${b.slug}.html`)
  const bleedPath = join(HERE, 'src', `.${b.slug}.bleed.html`)   // рядом с исходником — те же относительные пути
  writeFileSync(bleedPath, withBleed(readFileSync(srcPath, 'utf8'), b))
  const flat = join(work, `${b.slug}.pdf`)
  const bleed = join(work, `${b.slug}-bleed.pdf`)
  try {
    printPdf(srcPath, flat, profile)
    printPdf(bleedPath, bleed, profile)
  } finally {
    rmSync(bleedPath, { force: true })
  }
  writeFileSync(join(OUT, `${b.slug}.pdf`), readFileSync(flat))
  ghostscript(bleed, join(OUT, `${b.slug}-bleed.pdf`), b, { cmyk: false, bleed: true })
  ghostscript(flat, join(OUT, `${b.slug}-cmyk.pdf`), b, { cmyk: true, bleed: false })
  ghostscript(bleed, join(OUT, `${b.slug}-bleed-cmyk.pdf`), b, { cmyk: true, bleed: true })
  preview(flat, join(work, b.slug), join(OUT, `${b.slug}.webp`))
}

/** Превью для карточки на сайте: PNG из обычной версии → webp по длинной стороне 800 px. */
function preview(pdf, pngBase, webp) {
  execFileSync('pdftocairo', ['-png', '-singlefile', '-scale-to', String(PREVIEW_PX), pdf, pngBase], { stdio: 'pipe' })
  execFileSync('cwebp', ['-quiet', '-q', '82', `${pngBase}.png`, '-o', webp], { stdio: 'pipe' })
}

function main() {
  const only = process.argv.slice(2)
  const work = mkdtempSync(join(process.env.BLANKS_TMP ?? tmpdir(), 'titan-blanks-'))
  try {
    for (const b of BLANKS.filter((x) => !only.length || only.includes(x.slug))) {
      buildOne(b, work, join(work, 'chrome'))
      console.log(`✓ ${b.slug}`)
    }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

main()
