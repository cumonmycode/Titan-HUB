import { z } from 'zod'
import { deckById, HAND_TITLES } from './decks.js'
import type { HandCard, ShelterGame, ShelterPlayer } from './types.js'

// ─────────────────────────────────────────────────────────────────────────────
// Итог партии: после того как двери убежища закрылись, модель разбирает, кто с
// какими картами оказался внутри, и пишет короткий рассказ — как они пережили
// катастрофу (или нет), чем помог каждый и выполнены ли условия выживания.
// Факты собираем сами (epilogueFacts), модель только рассказывает и оценивает.
// ─────────────────────────────────────────────────────────────────────────────

export type EpilogueOutcome = 'survived' | 'partial' | 'lost'

export interface EpilogueStory {
  outcome: EpilogueOutcome
  /** Заголовок итога: «Выжили и вышли через два года». */
  headline: string
  /** Выполнены ли условия катастрофы — одной-двумя фразами. */
  verdict: string
  /** Короткий общий рассказ — 2–3 абзаца. */
  story: string[]
  /** Личная история каждого игрока — и тех, кто внутри, и тех, кто остался снаружи. */
  people: EpiloguePerson[]
}

export type EpilogueFate = 'survived' | 'died' | 'outside'

export interface EpiloguePerson {
  /** id игрока — сервер находит его по имени из ответа модели. */
  playerId?: string
  name: string
  fate: EpilogueFate
  /** Одна строка: чем помог или помешал. */
  role: string
  /** 2–3 предложения: что случилось именно с ним. */
  story: string
}

export type Epilogue =
  | { status: 'writing'; key: string }
  | { status: 'failed'; key: string }
  | ({ status: 'ready'; key: string } & EpilogueStory)

// Ключ — тот же, что у Tai (интеграция ai_api_key основного домена, иначе POLZA_API_KEY).
// Модель — попроще и дешевле, чем у Tai: рассказ на пару минут чтения ей по силам.
const MODEL = (process.env['SHELTER_EPILOGUE_MODEL'] ?? '').trim() || 'anthropic/claude-haiku-5.5'
const POLZA_BASE = (process.env['POLZA_BASE_URL'] ?? '').trim().replace(/^["']|["']$/g, '') || 'https://polza.ai/api/v1'

/** Ключ Tai основного домена. База и клиент Tai подгружаются только здесь, чтобы модуль не тянул их при старте. */
async function taiApiKey(): Promise<string> {
  const [{ db }, { resolveApiKey }] = await Promise.all([import('@titan/database'), import('../../ai/tai/llm.js')])
  return resolveApiKey(db)
}
const REQUEST_TIMEOUT_MS = 90_000
const MAX_TOKENS = 3_200
const ATTEMPTS = 2

/** По ключу понятно, к какому составу убежища относится итог: вернули игрока — итог пишется заново. */
export function epilogueKey(game: ShelterGame): string {
  const inside = game.players.filter((p) => p.status === 'alive').map((p) => p.id).sort()
  return `${game.catastrophe}:${game.shelter.join(',')}:${inside.join(',')}`
}

function cardText(game: ShelterGame, c: HandCard): string {
  if (c.text !== undefined) return c.text
  const deckCard = deckById(game.deckId).cards[c.kind][c.index]
  if (!deckCard) return '—'
  return deckCard.title ? `${deckCard.title} — ${deckCard.text}` : deckCard.text
}

function describe(game: ShelterGame, p: ShelterPlayer): string {
  const lines = p.cards.filter((c) => c.kind !== 'SPECIAL').map((c) => `  · ${HAND_TITLES[c.kind]}: ${cardText(game, c)}`)
  // Пол и возраст персонажа — прямо у имени: иначе модель угадывает их по имени игрока.
  const bio = p.cards.find((c) => c.kind === 'BIO')
  return [bio ? `${p.name} — персонаж: ${cardText(game, bio)}` : p.name, ...lines].join('\n')
}

const STATE_LABEL = { broken: 'сломано', destroyed: 'уничтожено', fixed: 'починено' } as const

/** Всё, что модель должна знать о партии, — простым текстом. */
export function epilogueFacts(game: ShelterGame): string {
  const deck = deckById(game.deckId)
  const cat = deck.cards.CATASTROPHE[game.catastrophe]!
  const shelterItems = [...game.shelter.map((i) => deck.cards.SHELTER[i]!.text), ...game.shelterExtra].map((text, i) => {
    const state = game.shelterState[String(i)]
    return `- ${text}${state ? ` (${STATE_LABEL[state]})` : ''}`
  })
  const inside = game.players.filter((p) => p.status === 'alive')
  const outside = game.players.filter((p) => p.status === 'exiled')
  return [
    `КАТАСТРОФА: ${cat.title}`,
    `Срок в убежище: ${cat.term}`,
    `Что случилось: ${cat.host}`,
    '',
    'УБЕЖИЩЕ (что в нём есть):',
    ...(shelterItems.length ? shelterItems : ['- ничего не известно']),
    '',
    `ВНУТРИ УБЕЖИЩА (${inside.length}):`,
    ...(inside.length ? inside.map((p) => describe(game, p)) : ['никого']),
    '',
    `ОСТАЛИСЬ СНАРУЖИ (${outside.length}):`,
    ...(outside.length ? outside.map((p) => describe(game, p)) : ['никто']),
  ].join('\n')
}

const SYSTEM = [
  'Ты — рассказчик настольной игры «Убежище» (по мотивам «Бункера»). Партия окончена: двери убежища закрылись.',
  'Твоя задача — честно разобрать, справится ли именно эта группа людей с именно этой катастрофой и тем, что есть в убежище, и рассказать, что с ними было.',
  'Как оценивать:',
  '- Что нужно, чтобы пережить срок: еда, вода, медицина, ремонт, защита, психологическая устойчивость; если срок долгий — возможность продолжить род (пол, возраст, здоровье, бесплодие).',
  '- Смотри на каждого: профессия, здоровье, возраст и пол, хобби, багаж, факты. Болезни и слабости — реальные проблемы, полезные навыки и предметы — реальные решения.',
  '- Учитывай вещи убежища и их состояние (сломано, уничтожено).',
  '- Не будь добрым по умолчанию: если группа не тянет — так и скажи, она может погибнуть целиком или частично. Если тянет — покажи, благодаря кому.',
  'Как писать:',
  '- По-русски, живо и КОРОТКО: общий рассказ — 2–3 абзаца по 2–3 предложения, весь вместе не длиннее 700 символов.',
  '- Обязательно используй имена игроков и их конкретные карты (профессии, болезни, предметы) — смешно и неожиданно, где уместно.',
  '- Хронология: первые дни → трудности за срок катастрофы → чем закончилось (вышли наружу, выжили не все, погибли).',
  '- Для КАЖДОГО игрока из обоих списков (и внутри, и снаружи) — своя маленькая история в 2–3 предложения (до 280 символов): что случилось именно с ним, опираясь на его карты. Для оставшихся снаружи — как он пытался выжить за дверью и чем кончилось.',
  '- Пол и возраст героя бери ТОЛЬКО из его карты «Биология», а не из имени: «Марат» с картой «Женщина, 54 года» — женщина, пиши о ней в женском роде.',
  '- Концовка рассказа, headline, verdict и outcome должны совпадать: если кто-то вышел живым — это не lost.',
  'Ответь ТОЛЬКО JSON, без пояснений и markdown:',
  '{"outcome":"survived|partial|lost","headline":"заголовок до 60 символов","verdict":"1 фраза: выполнены ли условия выживания и почему","story":["абзац","абзац"],"people":[{"name":"имя игрока точно как в списке","fate":"survived|died|outside","role":"до 8 слов: чем помог или помешал","story":"2–3 предложения о его судьбе"}]}',
  'fate: survived — был внутри и выжил; died — был внутри и погиб; outside — остался снаружи (выжил он там или нет — расскажи в story).',
  'outcome: survived — выжили все и вышли; partial — выжили не все или ценой больших потерь; lost — не выжил никто.',
].join('\n')

const storySchema = z.object({
  outcome: z.enum(['survived', 'partial', 'lost']),
  headline: z.string().trim().min(1).max(120),
  verdict: z.string().trim().min(1).max(400),
  story: z.array(z.string().trim().min(1).max(900)).min(1).max(4),
  people: z.array(z.object({
    name: z.string().trim().min(1).max(60),
    fate: z.enum(['survived', 'died', 'outside']).catch('outside'),
    role: z.string().trim().max(160).catch(''),
    story: z.string().trim().max(700).catch(''),
  })).max(16),
})

/** Привязать истории к игрокам по имени (регистр и лишние пробелы не важны). */
export function linkPeople(story: EpilogueStory, game: ShelterGame): EpilogueStory {
  const norm = (s: string) => s.trim().toLocaleLowerCase('ru')
  const people = story.people.map((person) => {
    const player = game.players.find((p) => norm(p.name) === norm(person.name))
    return player ? { ...person, playerId: player.id, name: player.name } : person
  })
  return { ...story, people }
}

/** Ответ модели → итог. Терпит обёртку ```json и текст вокруг JSON. */
export function parseEpilogue(raw: string): EpilogueStory | null {
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    const parsed = storySchema.safeParse(JSON.parse(raw.slice(start, end + 1)))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>

async function askModel(apiKey: string, facts: string, fetchImpl: FetchLike): Promise<EpilogueStory | null> {
  const res = await fetchImpl(`${POLZA_BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: MODEL,
      ...(MODEL.startsWith('anthropic/') ? { reasoning: { enabled: false } } : {}),
      max_tokens: MAX_TOKENS,
      temperature: 0.8,
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: facts },
      ],
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (!res.ok) {
    console.error('[mafboard] убежище: модель итога ответила', res.status)
    return null
  }
  const body = (await res.json()) as { choices?: { message?: { content?: string | null } }[] }
  const story = parseEpilogue(body.choices?.[0]?.message?.content ?? '')
  if (!story) console.error('[mafboard] убежище: ответ модели с итогом не разобран')
  return story
}

/** Пишет итог партии. null — ключа нет или модель так и не ответила как надо. */
export async function writeEpilogue(
  game: ShelterGame,
  fetchImpl: FetchLike = fetch,
  apiKeyOf: () => Promise<string> = taiApiKey,
): Promise<EpilogueStory | null> {
  const apiKey = await apiKeyOf().catch((error: unknown) => {
    console.error('[mafboard] убежище: итог не написан —', error instanceof Error ? error.message : error)
    return ''
  })
  if (!apiKey) return null
  const facts = epilogueFacts(game)
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    try {
      const story = await askModel(apiKey, facts, fetchImpl)
      if (story) return linkPeople(story, game)
    } catch (error) {
      console.error('[mafboard] убежище: итог не написан', error instanceof Error ? error.message : error)
    }
  }
  return null
}
