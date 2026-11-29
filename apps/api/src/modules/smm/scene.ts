/**
 * Режиссёр сцены: из замысла Tai («игроки за столом спорят…») делает подробный промпт
 * генератора — кадр и камера, место по настоящим фото зоны, люди, свет, фотореализм,
 * запреты — и проверяет результат глазами: похоже ли на настоящую фотографию нашего
 * помещения. Не похоже — одна перерисовка с конкретными правками.
 *
 * Если ракурс настоящего фото зоны подходит сцене, генератор не рисует зал с нуля, а
 * дописывает людей и действие в это фото («база») — так реалистичнее всего.
 */
import type { Database } from '@titan/database'
import { z } from 'zod'
import { chatJson, generateImage, type ChatPart } from './ai.js'
import { zoneDescription, type Zone, type ZonePhoto } from './knowledge.js'

/** Ниже этой оценки (из 10) картинку перерисовываем — владелец просит качество выше цены. */
const PASS_SCORE = 8
/** Сколько раз максимум перерисовываем с правками проверки. */
const MAX_FIXES = 2
const LAYOUT_LIMIT = 900

/** Номерки игроков на столе — генератор любит повторять одну цифру. */
export const NUMBER_PLATES = 'Player number plates (if any): every player has a different number, 1 to 10 in order around the table, no repeats; if the plates are small in frame, show them turned sideways or out of focus so the digits are not readable rather than wrong.'

/** Фотореализм — общий блок для всех живых сцен. */
export const REALISM = [
  'Photorealistic photograph, indistinguishable from a real photo taken at a live club evening.',
  'Natural available light of the room, accurate white balance, realistic exposure with slight sensor noise in the shadows.',
  'True-to-life skin with pores and small imperfections, natural asymmetric faces, correct anatomy and hands (five fingers), real fabric folds, physically correct shadows and reflections, gentle depth of field.',
].join(' ')

/** Чего не должно быть никогда — в том числе старых залов клуба. */
export const AVOID = [
  'No CGI, 3D render, illustration or painting look; no plastic or airbrushed skin; no HDR glow, no oversaturated colors; no text, captions, watermarks or foreign logos;',
  'no extra or melted fingers, no distorted faces, no duplicated people.',
].join(' ')

const DirectorSchema = z.object({
  prompt: z.string().min(200).max(6000),
  base: z.boolean().optional(),
  photoreal: z.boolean().optional(),
})

const ReviewSchema = z.object({
  score: z.number().min(0).max(10),
  issues: z.array(z.string().max(300)).max(8).optional(),
})

export interface SceneInput {
  /** Замысел сцены от Tai — по-русски, как в посте. */
  intent: string
  aspect: string
  zone?: Zone
  /** Фото зоны, выбранные под сцену (с описанием ракурса). */
  refs: ZonePhoto[]
  layout: string
  /** Людей взять с этого фото (архив); место — всё равно наш зал. */
  peoplePhoto?: { url: string; description: string; oldVenue: boolean }
  /** Логотип последним референсом. */
  logo?: string | null
  /** Старые залы клуба словами владельца — их стены, фон и свет запрещены. */
  oldVenues?: string
  /** Люди клуба в кадре: имя и их настоящие фото — образец лица и внешности. */
  people?: { name: string; urls: string[] }[]
}

export interface ScenePlan {
  prompt: string
  references: string[]
  /** Сцена живая (фотореализм) — её проверяем глазами; графику — нет. */
  photoreal: boolean
}

function refsBlock(input: SceneInput): { lines: string[]; references: string[] } {
  const references: string[] = []
  const lines: string[] = []
  if (input.peoplePhoto) {
    references.push(input.peoplePhoto.url)
    lines.push(`Изображение ${references.length} — настоящее фото людей клуба (${input.peoplePhoto.description || 'люди клуба'}). Бери с него только людей: лица, причёски, одежду.${input.peoplePhoto.oldVenue ? ' Фон на нём — старый зал, которого больше нет: стены, свет и обстановку НЕ переносить.' : ''}`)
  }
  for (const person of input.people ?? []) {
    for (const url of person.urls) {
      references.push(url)
      lines.push(`Изображение ${references.length} — настоящее фото человека по имени ${person.name}: в кадре он(а) должен быть узнаваем — то же лицо, причёска, телосложение. Фон этого фото не брать.`)
    }
  }
  for (const p of input.refs) {
    references.push(p.url)
    lines.push(`Изображение ${references.length} — настоящее фото помещения «${input.zone?.title ?? 'клуб'}»${p.view ? `, ракурс: ${p.view}` : ''}.`)
  }
  if (input.logo) {
    references.push(input.logo)
    lines.push(`Изображение ${references.length} — фирменный логотип клуба: если он нужен в кадре — точно как на изображении, допускается только монохромный серый вариант; других цветов и версий логотипа нет.`)
  }
  return { lines, references }
}

/** Подробный промпт сцены. Не вышло — простой промпт из замысла и описания зоны. */
export async function directScene(db: Database, input: SceneInput): Promise<ScenePlan> {
  const { lines, references } = refsBlock(input)
  const zone = input.zone
  try {
    const r = await chatJson(db, {
      note: 'режиссёр сцены',
      maxTokens: 3000,
      temperature: 0.5,
      schema: DirectorSchema,
      system: 'Ты — фотограф-постановщик и промпт-инженер. Пишешь для генератора изображений промпт, по которому получается настоящая фотография в настоящем помещении клуба. Ответ — один JSON.',
      user: [
        `Замысел кадра: ${input.intent}`,
        `Формат: ${input.aspect}.`,
        zone ? `Место — наше помещение «${zone.title}»: ${zoneDescription(zone)}` : 'Место — по замыслу (сцена не в клубе).',
        input.layout ? `Планировка клуба (что за дверями и вокруг): ${input.layout.slice(0, LAYOUT_LIMIT)}` : '',
        lines.length ? `Референсы, которые получит генератор:\n${lines.join('\n')}` : 'Референсов нет.',
        '',
        'Напиши промпт ПО-АНГЛИЙСКИ, 150–320 слов, абзацами в таком порядке:',
        '1) Shot — тип кадра (репортаж с вечера, портрет, деталь), где стоит камера и на какой высоте, куда смотрит, объектив (24/35/50/85mm) и диафрагма, крупность, композиция под формат.',
        '2) Location — помещение точно как на референсах: стены, пол, мебель, двери, декор, источники света; укажи, с какого изображения брать геометрию («match image N exactly»). Ничего не выдумывай вместо настоящего.',
        '3) People — сколько, возраст, одежда (как на вечерах клуба: casual, smart casual), позы, действия, эмоции, куда смотрят, руки и предметы (карточки ролей, маски, бокалы). Лица естественные, не позируют в камеру, если замысел не требует. Если среди референсов есть фото конкретных людей — назови их в кадре по номеру изображения («the man from image 1, same face, hairstyle and build») и сделай их узнаваемыми и на переднем плане.',
        `   ${NUMBER_PLATES}`,
        '4) Light & color — реальный свет этого помещения точно как на его фото: тёмная комната остаётся тёмной (свет только от её ламп), светлая — светлой; не высветляй и не меняй цвет стен.',
        `5) Realism — включи дословно: ${REALISM}`,
        `6) Avoid — включи дословно: ${AVOID}${input.oldVenues ? ` И отдельной фразой по-английски запрети приметы старых залов клуба (их больше нет): ${input.oldVenues}` : ''}`,
        'base: true — если камера в замысле стоит примерно там же, где снят один из референсов помещения, и сцена — общий или средний план комнаты. Тогда промпт начни так: «Edit image N, a real photograph of our club room: keep the room, camera position, perspective, furniture, walls and lighting exactly as they are; only add/change:» — и дальше люди и действие.',
        'photoreal: false — только для графики (инфографика, правила, мем-шаблон, открытка); тогда Realism не нужен, Avoid оставь.',
        'Ответ — JSON: {"prompt": "...", "base": true|false, "photoreal": true|false}',
      ].filter(Boolean).join('\n'),
    })
    return { prompt: r.prompt.trim(), references, photoreal: r.photoreal !== false }
  } catch (error) {
    console.warn('[smm] режиссёр сцены', error instanceof Error ? error.message : error)
    const place = zone ? `Место — настоящее помещение клуба «${zone.title}» (как на референсах, ничего не выдумывать): ${zoneDescription(zone).slice(0, 800)}\n` : ''
    const old = input.oldVenues ? `\nНе рисовать старые залы клуба: ${input.oldVenues}` : ''
    return { prompt: `${place}${lines.join('\n')}\nСцена: ${input.intent}\n${REALISM}\n${AVOID}${old}`, references, photoreal: true }
  }
}

/** Картинки для проверки — данными прямо в запросе: ссылки Google Диска модель проверки сама не загружает. */
const REVIEW_FETCH_MS = 20_000

async function inlineImage(url: string): Promise<ChatPart | null> {
  try {
    // Превью Диска хватает 800 px — проверке не нужен полный размер.
    const res = await fetch(url.replace(/=s\d+$/, '=s800'), { signal: AbortSignal.timeout(REVIEW_FETCH_MS) })
    if (!res.ok) return null
    const type = res.headers.get('content-type')?.split(';')[0] || 'image/jpeg'
    return { type: 'image_url', image_url: { url: `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}` } }
  } catch {
    return null
  }
}

/** Оценка готовой картинки: фотореализм, совпадение с помещением, руки и лица, лишний текст. */
export async function reviewImage(db: Database, url: string, plan: ScenePlan, input: Pick<SceneInput, 'intent' | 'oldVenues' | 'people'>): Promise<{ score: number; issues: string[] }> {
  const content: ChatPart[] = [
    {
      type: 'text',
      text: [
        `Замысел: ${input.intent}`,
        input.oldVenues ? `Старые залы клуба (их больше нет, на картинке их быть не должно): ${input.oldVenues}` : '',
        'Первое изображение — результат генерации. Остальные — настоящие фото, на которые он должен опираться (помещение, люди, логотип).',
        'Оцени от 0 до 10, насколько результат — настоящая фотография этого помещения: геометрия и материалы как на настоящих фото, свет, кожа и лица, руки, нет мусора и текста, нет примет старых залов, люди с фото-референсов узнаваемы, замысел выполнен.',
        'Номерки игроков: если на картинке читаются одинаковые номера (1 1 1) или номера не по порядку — это грубая ошибка, оценка не выше 5, и в issues — как исправить.',
        input.people?.length ? `Люди с фото-референсов (${input.people.map((p) => p.name).join(', ')}): сравни лицо каждого на результате с его настоящими фото — черты лица, причёска и длина волос, телосложение. Не похож хоть один — оценка не выше 5, в issues — кто именно и что не совпадает.` : '',
        'issues — конкретные правки по-английски для генератора (что исправить), не больше 5. Ответ — JSON: {"score": 0–10, "issues": ["..."]}',
      ].filter(Boolean).join('\n'),
    },
  ]
  const [result, ...refs] = await Promise.all([url, ...plan.references.slice(0, 6)].map(inlineImage))
  if (!result) {
    console.warn('[smm] проверка картинки: результат не скачался — пропускаю без оценки')
    return { score: PASS_SCORE, issues: [] }
  }
  content.push(result, ...refs.filter((r): r is ChatPart => !!r))
  try {
    const r = await chatJson(db, { kind: 'vision', note: 'проверка картинки', maxTokens: 800, temperature: 0, schema: ReviewSchema, system: 'Ты — строгий фоторедактор. Ответ — один JSON.', user: content })
    return { score: r.score, issues: r.issues ?? [] }
  } catch (error) {
    // Проверка не удалась — не «отлично», а проходной балл без правок: картинку не теряем, но и не хвалим.
    console.warn('[smm] проверка картинки не удалась', error instanceof Error ? error.message : error)
    return { score: PASS_SCORE, issues: [] }
  }
}

export interface RenderedScene {
  url: string
  cost: number
  model: string
  prompt: string
}

/** Режиссёр → генерация → проверка; не прошла — до MAX_FIXES перерисовок с правками, берём лучшую по оценке. */
export async function renderScene(db: Database, input: SceneInput, note: string): Promise<RenderedScene> {
  const plan = await directScene(db, input)
  const first = await generateImage(db, { prompt: plan.prompt, aspect: input.aspect, references: plan.references, note })
  if (!plan.photoreal) return { ...first, prompt: plan.prompt }
  let review = await reviewImage(db, first.url, plan, input)
  let best = { ...first, prompt: plan.prompt, score: review.score }
  let cost = first.cost
  for (let attempt = 1; attempt <= MAX_FIXES && review.score < PASS_SCORE && review.issues.length; attempt += 1) {
    const fixed = `${plan.prompt}\n\nFix these problems of the previous attempt: ${review.issues.join('; ')}`
    try {
      const next = await generateImage(db, { prompt: fixed, aspect: input.aspect, references: plan.references, note: `${note}, правка ${attempt}` })
      cost += next.cost
      review = await reviewImage(db, next.url, plan, input)
      if (review.score >= best.score) best = { ...next, prompt: fixed, score: review.score }
    } catch (error) {
      console.warn('[smm] перерисовка не вышла, оставляю лучшую', error instanceof Error ? error.message : error)
      break
    }
  }
  return { url: best.url, model: best.model, prompt: best.prompt, cost }
}
