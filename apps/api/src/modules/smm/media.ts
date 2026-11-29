/**
 * Визуал публикаций: картинки нейросети (Nano Banana 2.1, 1K), фото из архива клуба
 * (как есть — кадр под формат; поправить; новое по мотивам), видео (video.ts — Veo,
 * задача на минуты, доводит крон) и свои фото и видео с телефона. Всё хранится у нас
 * в MinIO: ссылка нейросети живёт 7 дней.
 *
 * Сцена в нашем клубе — только когда её требует сюжет: тогда в референсы идут настоящие
 * фото зоны (вход, кабинки, зал…). Старые шаблоны сторис из архива Tai не использует.
 */
import { sql, type Database } from '@titan/database'
import { readStoredMedia, storeMediaBuffer, storeRemoteMedia } from '../../lib/imageStore.js'
import { generateImage, pollVideo } from './ai.js'
import { insertMedia, loadPost, nextSort, pendingMedia, rows, setPostProgress, unselectSlot, updateMedia, updatePost } from './db.js'
import { pickZoneRefs } from './zone-refs.js'
import { clubLayout, homeZone, listZones, oldVenues, type Zone } from './knowledge.js'
import { peopleRefs } from './people.js'
import { renderScene } from './scene.js'
import { cropUrl, libraryOfKind, libraryPhotos, markUsed, photoUrl, type LibraryPhoto } from './library.js'
import { aspectFor, SmmError, step, type SmmPost } from './types.js'

const VIDEO_GIVE_UP_MS = 40 * 60_000
/** Примерно столько делается одна картинка (режиссёр, генерация, проверка) — для шкалы готовности. */
const IMAGE_ETA_SEC = 60
const MAX_PEOPLE = 2

/** Ключевые слова логотипа направления (в названии файла или папки архива). */
const LOGO_WORDS: Record<string, string[]> = {
  sport: ['спорт', 'sport'],
  city: ['город', 'city'],
  school: ['город', 'city'],
  kids: ['дет', 'kids'],
}
/** Фирменный логотип по умолчанию — спортивный. */
const DEFAULT_LOGO_WORDS = LOGO_WORDS['sport']!

/** Насколько файл подходит: логотип направления, полный, без фона (для наложения на фото). */
function logoScore(logo: LibraryPhoto, words: string[]): number {
  const text = `${logo.path} ${logo.name}`.toLowerCase()
  return (words.some((w) => text.includes(w)) ? 10 : 0) + (text.includes('без фона') || text.includes('no back') ? 3 : 0) + (text.includes('полн') ? 2 : 0) + (logo.quality ?? 3) * 0.1
}

/**
 * Логотип клуба для картинки — по направлению поста (у Titan свой цвет у спортивной,
 * городской, детской), полный и без фона; без случайного выбора из всех файлов архива.
 */
export async function clubLogo(db: Database, direction?: string | null): Promise<string | null> {
  const logos = await libraryOfKind(db, 'logo', 100).catch(() => [])
  if (!logos.length) return null
  const words = (direction && LOGO_WORDS[direction]) || DEFAULT_LOGO_WORDS
  const best = [...logos].sort((a, b) => logoScore(b, words) - logoScore(a, words) || `${a.path}/${a.name}`.localeCompare(`${b.path}/${b.name}`))[0]
  return best ? photoUrl(best.id, 1200) : null
}

export type ArchiveMode = 'as_is' | 'edit' | 'inspire'

/** Где сцена: в клубе (по умолчанию — наш зал), вне клуба или графика без фото-сцены. */
export type ImagePlace = 'club' | 'outside' | 'graphic'

export interface ImageJob {
  prompt: string
  sort: number
  /** Зона клуба, если сцена по сюжету у нас: её фото — в референсы, описание — в промпт. */
  zone?: Zone
  /** Номера ракурсов зоны (фото с 1), с которых сцена видна лучше всего — их фото идут в референсы первыми. */
  views?: number[]
  /** Где сцена; не указано — в клубе. */
  place?: ImagePlace
  /** Имена людей клуба в кадре — их фото идут образцом лиц (только с согласия). */
  people?: string[]
  /** Нужен логотип клуба на картинке. */
  logo?: boolean
  /** Фото из архива: как есть, поправить или новое по мотивам. */
  photo?: LibraryPhoto
  mode?: ArchiveMode
}

const EDIT_PREFIX = 'Отредактируй настоящее фото клуба (первое изображение). Сохрани людей, лица, позы и обстановку такими, как есть, ничего не выдумывай вместо них. Правки: '

/** Положить фото архива в публикацию как есть: Google отдаёт кадр под формат. */
async function archiveInto(db: Database, post: Pick<SmmPost, 'id' | 'format'>, photo: LibraryPhoto, sort: number): Promise<void> {
  const aspect = aspectFor(post.format)
  const mediaId = await insertMedia(db, { postId: post.id, kind: 'image', source: 'archive', status: 'pending', aspect, prompt: photo.description || photo.name, model: 'google-drive', sort })
  const stored = await storeRemoteMedia(cropUrl(photo.id, aspect), 60_000)
  if (!stored.ok) {
    await updateMedia(db, mediaId, { status: 'failed', error: stored.error, selected: false })
    throw new SmmError(`Фото из архива не скачалось: ${stored.error}`, 502)
  }
  await updateMedia(db, mediaId, { status: 'done', url: stored.url, error: null })
  await unselectSlot(db, post.id, 'image', sort, mediaId)
}

interface ImageEnv {
  logo: string | null
  layout: string
  /** Старые залы клуба словами владельца — не рисовать. */
  oldVenues: string
  /** Наш зал по умолчанию — для сцен в клубе без выбранной зоны (и по мотивам фото старого зала). */
  homeZone?: Zone
}

/** Поправить фото архива как есть — без режиссёра: люди и обстановка остаются настоящими. */
async function editArchive(db: Database, job: ImageJob & { photo: LibraryPhoto }, aspect: string, logo: string | null, note: string) {
  const prompt = `${EDIT_PREFIX}${job.prompt}${job.logo && logo ? '\nЛоготип клуба — как на последнем референсе, без искажений.' : ''}`
  const generated = await generateImage(db, { prompt, aspect, references: [photoUrl(job.photo.id, 1600), ...(job.logo && logo ? [logo] : [])], note })
  return { ...generated, prompt }
}

/** Сцена через режиссёра: подробный промпт, наши фото помещения, проверка и одна правка. */
async function sceneArt(db: Database, job: ImageJob, aspect: string, env: ImageEnv, note: string) {
  const place = job.place ?? 'club'
  // Сцена в клубе без зоны (и по мотивам фото старого зала) — в нашем основном зале, не в выдуманном.
  const zone = place === 'club' || job.photo?.oldVenue ? (job.zone ?? env.homeZone) : undefined
  const refs = pickZoneRefs(zone, { views: job.views, scene: job.prompt })
  // Генератор берёт до 8 референсов: людей не больше двух (по 2 фото), чтобы хватило места помещению и логотипу.
  const people = place === 'graphic' ? [] : (await peopleRefs(db, job.people ?? [])).slice(0, MAX_PEOPLE)
  return renderScene(db, {
    intent: job.prompt,
    aspect,
    zone,
    refs,
    layout: zone ? env.layout : '',
    peoplePhoto: job.photo ? { url: photoUrl(job.photo.id, 1600), description: job.photo.description, oldVenue: job.photo.oldVenue } : undefined,
    logo: job.logo ? env.logo : null,
    oldVenues: env.oldVenues,
    people,
  }, note)
}

/** Сгенерировать картинку в позицию sort (карусель — несколько позиций); прежний вариант позиции снимается. */
async function imageInto(db: Database, post: Pick<SmmPost, 'id' | 'format'>, job: ImageJob, env: ImageEnv): Promise<void> {
  if (job.photo && job.mode === 'as_is') return archiveInto(db, post, job.photo, job.sort)
  const aspect = aspectFor(post.format)
  const note = `пост ${post.id}`
  // Править фото старого зала нельзя — там осталось бы старое место; берём людей в новую сцену.
  const asEdit = job.photo && job.mode === 'edit' && !job.photo.oldVenue
  const mediaId = await insertMedia(db, { postId: post.id, kind: 'image', source: 'ai', status: 'pending', aspect, prompt: job.prompt, sort: job.sort })
  await db.execute(sql`UPDATE smm_media SET job = ${JSON.stringify(jobSpec(job))}::jsonb WHERE id = ${mediaId}::uuid`)
  try {
    const generated = asEdit && job.photo ? await editArchive(db, { ...job, photo: job.photo }, aspect, env.logo, note) : await sceneArt(db, job, aspect, env, note)
    await db.execute(sql`UPDATE smm_media SET prompt = ${generated.prompt} WHERE id = ${mediaId}::uuid`)
    const stored = await storeRemoteMedia(generated.url)
    if (!stored.ok) throw new SmmError(stored.error, 502)
    await db.execute(sql`UPDATE smm_media SET model = ${generated.model} WHERE id = ${mediaId}::uuid`)
    await updateMedia(db, mediaId, { status: 'done', url: stored.url, costRub: generated.cost, error: null })
    await unselectSlot(db, post.id, 'image', job.sort, mediaId)
  } catch (error) {
    await updateMedia(db, mediaId, { status: 'failed', error: error instanceof Error ? error.message.slice(0, 200) : 'ошибка', selected: false })
    throw error
  }
}

/** Сколько картинок генерировать одновременно (карусель — до 8 слайдов). */
const IMAGE_CONCURRENCY = 3

/**
 * Картинки поста пачками по три; шкала готовности идёт от `from` до `to` процентов.
 * Хоть одна получилась — успех; иначе бросаем последнюю ошибку.
 */
export async function generateImages(db: Database, post: Pick<SmmPost, 'id' | 'format'> & { direction?: string | null }, jobs: ImageJob[], range: { from: number; to: number } = { from: 5, to: 95 }): Promise<void> {
  const needsHome = jobs.some((j) => !j.zone && ((j.place ?? 'club') === 'club' || j.photo?.oldVenue))
  const [logo, layout, old, zones] = await Promise.all([
    jobs.some((j) => j.logo) ? clubLogo(db, post.direction) : null,
    jobs.some((j) => j.zone || needsHome) ? clubLayout(db) : '',
    oldVenues(db),
    needsHome ? listZones(db) : Promise.resolve([] as Zone[]),
  ])
  const env: ImageEnv = { logo, layout, oldVenues: old, homeZone: homeZone(zones) }
  let lastError: unknown = null
  let done = 0
  let finished = 0
  const label = (n: number) => (jobs.length > 1 ? `Рисую картинки: ${n} из ${jobs.length}` : 'Рисую картинку')
  const span = range.to - range.from
  for (let i = 0; i < jobs.length; i += IMAGE_CONCURRENCY) {
    const chunk = jobs.slice(i, i + IMAGE_CONCURRENCY)
    const at = range.from + Math.round((span * finished) / jobs.length)
    const next = range.from + Math.round((span * (finished + chunk.length)) / jobs.length)
    await setPostProgress(db, post.id, step(label(finished), at, next, IMAGE_ETA_SEC))
    const results = await Promise.allSettled(chunk.map((job) => imageInto(db, post, job, env)))
    for (const r of results) {
      finished += 1
      if (r.status === 'fulfilled') done += 1
      else lastError = r.reason
    }
    if (lastError instanceof SmmError && lastError.status === 402) break
  }
  await markUsed(db, jobs.map((j) => j.photo?.id).filter((id): id is string => !!id)).catch(() => undefined)
  if (!done && lastError) throw lastError
}

/** Задание картинки — хранится рядом с ней, чтобы «Перерисовать» повторило то же самое. */
interface JobSpec {
  intent: string
  zoneId?: string
  views?: number[]
  people?: string[]
  place?: ImagePlace
  logo?: boolean
  photoId?: string
  mode?: ArchiveMode
}

const jobSpec = (job: ImageJob): JobSpec => ({
  intent: job.prompt,
  zoneId: job.zone?.id,
  views: job.views,
  people: job.people,
  place: job.place,
  logo: job.logo,
  photoId: job.photo?.id,
  mode: job.mode,
})

/** Задание по сохранённому: зона и фото архива — заново из базы (могли поменяться). */
async function jobFromSpec(db: Database, spec: JobSpec, prompt: string, sort: number): Promise<ImageJob> {
  const [zones, photos] = await Promise.all([spec.zoneId ? listZones(db) : Promise.resolve([] as Zone[]), spec.photoId ? libraryPhotos(db, [spec.photoId]) : Promise.resolve([])])
  return {
    prompt,
    sort,
    zone: zones.find((z) => z.id === spec.zoneId),
    views: spec.views,
    people: spec.people,
    place: spec.place,
    logo: spec.logo,
    photo: photos[0],
    mode: photos[0] ? spec.mode : undefined,
  }
}

/** Новый вариант одной картинки (по умолчанию — первой): то же задание (зал, люди), замысел — прежний или новый. */
export async function regenerateImage(db: Database, postId: string, opts: { mediaId?: string; prompt?: string }): Promise<void> {
  const post = await loadPost(db, postId, true)
  if (!post) throw new SmmError('Публикация не найдена', 404)
  const images = post.media.filter((m) => m.kind === 'image')
  const target = opts.mediaId ? images.find((m) => m.id === opts.mediaId) : images.find((m) => m.selected) ?? images[0]
  const [row] = target ? rows<{ job: JobSpec | null }>(await db.execute(sql`SELECT job FROM smm_media WHERE id = ${target.id}::uuid`)) : []
  const spec = row?.job ?? null
  const prompt = opts.prompt?.trim() || spec?.intent || (target?.source === 'ai' ? target.prompt : null) || post.visual
  if (!prompt) throw new SmmError('Нечего рисовать — опишите картинку', 400)
  const sort = target?.sort ?? 0
  await generateImages(db, post, [spec ? await jobFromSpec(db, spec, prompt, sort) : { prompt, sort }])
}

/** Фото из архива — в публикацию вручную: встаёт последним (или заменяет позицию). */
export async function addArchivePhoto(db: Database, postId: string, photoId: string, sort?: number): Promise<void> {
  const post = await loadPost(db, postId)
  if (!post) throw new SmmError('Публикация не найдена', 404)
  const [photo] = await libraryPhotos(db, [photoId])
  if (!photo) throw new SmmError('Фото нет в архиве', 404)
  await archiveInto(db, post, photo, sort ?? (await nextSort(db, postId)))
  await markUsed(db, [photo.id])
}

/** Довести видео, которые делает нейросеть: готовое — к себе, зависшее — в ошибку. */
export async function pollVideos(db: Database): Promise<string[]> {
  const finished: string[] = []
  for (const job of await pendingMedia(db)) {
    try {
      const state = await pollVideo(db, job.polzaId)
      if (state.status === 'pending') {
        if (Date.now() - Date.parse(job.createdAt) > VIDEO_GIVE_UP_MS) {
          await updateMedia(db, job.id, { status: 'failed', error: 'нейросеть не успела за 40 минут', selected: false })
          await updatePost(db, job.postId, { busy: null, error: 'Видео не получилось: нейросеть не успела за 40 минут' })
          finished.push(job.postId)
        }
        continue
      }
      if (state.status === 'failed') {
        await updateMedia(db, job.id, { status: 'failed', error: state.error, selected: false })
        await updatePost(db, job.postId, { busy: null, error: `Видео не получилось: ${state.error}`.slice(0, 300) })
      } else {
        const stored = await storeRemoteMedia(state.url, 300_000)
        if (stored.ok) await updateMedia(db, job.id, { status: 'done', url: stored.url, costRub: state.cost, error: null })
        else await updateMedia(db, job.id, { status: 'failed', error: stored.error, selected: false })
        await updatePost(db, job.postId, { busy: null })
      }
      finished.push(job.postId)
    } catch (error) {
      console.warn('[smm] опрос видео', job.polzaId, error instanceof Error ? error.message : error)
    }
  }
  return finished
}

/** Свой файл с телефона: фото или видео, встаёт последним. */
export async function addUpload(db: Database, postId: string, buffer: Buffer): Promise<void> {
  const stored = await storeMediaBuffer(buffer)
  if (!stored.ok) throw new SmmError(stored.error, 400)
  await insertMedia(db, {
    postId,
    kind: stored.mime?.startsWith('video/') ? 'video' : 'image',
    source: 'upload',
    status: 'done',
    url: stored.url,
    sort: await nextSort(db, postId),
  })
}

export { readStoredMedia }
