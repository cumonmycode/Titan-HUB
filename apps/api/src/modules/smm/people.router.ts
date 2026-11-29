/**
 * Раздел «Люди» в фотоархиве: папки с фото одного человека, имя, согласие на генерацию,
 * объединение двух папок одного человека и удаление чужого фото из папки.
 * Подключается внутрь smmRouter — проверки входа и права «СММ» уже стоят там.
 */
import { Hono, type Context } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import type { AppEnv } from '../../types.js'
import { requireRole } from '../../middleware/auth.js'
import { listPeople, mergePeople, personOr404, personPhotos, removePerson, removePersonPhoto, setPersonClient, updatePerson } from './people.js'
import { SmmError } from './types.js'

export const peopleRouter = new Hono<AppEnv>()
const ownerOnly = requireRole('owner')

function fail(c: Context<AppEnv>, error: unknown) {
  if (error instanceof SmmError) return c.json({ error: error.message }, error.status)
  console.error('[smm] люди', error)
  return c.json({ error: 'Не получилось — попробуйте ещё раз' }, 500)
}

const people = async (c: Context<AppEnv>) => c.json({ people: await listPeople(c.var.db) })

peopleRouter.get('/people', people)

peopleRouter.get('/people/:id', async (c) => {
  try {
    const person = await personOr404(c.var.db, c.req.param('id'))
    return c.json({ person, photos: await personPhotos(c.var.db, person.id) })
  } catch (error) {
    return fail(c, error)
  }
})

const PatchSchema = z.object({
  name: z.string().trim().max(80).optional(),
  consent: z.boolean().optional(),
  note: z.string().trim().max(300).optional(),
  cover: z.string().regex(/^[\w-]{10,}$/).optional(),
  /** Какой это клиент клуба; null — отвязать. */
  profileId: z.string().uuid().nullable().optional(),
})

/** Имя, согласие на генерацию (только владелец), заметка, обложка. */
peopleRouter.patch('/people/:id', zValidator('json', PatchSchema), async (c) => {
  try {
    const person = await personOr404(c.var.db, c.req.param('id'))
    const body = c.req.valid('json')
    if (body.consent !== undefined && c.var.user?.role !== 'owner') return c.json({ error: 'Согласие отмечает владелец' }, 403)
    const { profileId, ...patch } = body
    await updatePerson(c.var.db, person.id, patch)
    // Тот же клиент уже в другой папке — фото переехали туда, отдаём id итоговой папки.
    const id = profileId === undefined ? person.id : await setPersonClient(c.var.db, person.id, profileId)
    return c.json({ id, people: await listPeople(c.var.db) })
  } catch (error) {
    return fail(c, error)
  }
})

/** Это тот же человек, что в папке `into`: фото переезжают туда. */
peopleRouter.post('/people/:id/merge', zValidator('json', z.object({ into: z.string().uuid() })), async (c) => {
  try {
    const [from, into] = await Promise.all([personOr404(c.var.db, c.req.param('id')), personOr404(c.var.db, c.req.valid('json').into)])
    await mergePeople(c.var.db, from.id, into.id)
    return people(c)
  } catch (error) {
    return fail(c, error)
  }
})

/** Фото попало не в ту папку — убрать его отсюда (из архива оно не удаляется). */
peopleRouter.delete('/people/:id/photos/:driveId', async (c) => {
  try {
    const person = await personOr404(c.var.db, c.req.param('id'))
    const driveId = c.req.param('driveId')
    if (!/^[\w-]{10,}$/.test(driveId)) return c.json({ error: 'Не найдено' }, 404)
    await removePersonPhoto(c.var.db, person.id, driveId)
    return c.json({ person: await personOr404(c.var.db, person.id), photos: await personPhotos(c.var.db, person.id) })
  } catch (error) {
    return fail(c, error)
  }
})

/** Убрать папку целиком (фото в архиве остаются). */
peopleRouter.delete('/people/:id', ownerOnly, async (c) => {
  try {
    const person = await personOr404(c.var.db, c.req.param('id'))
    await removePerson(c.var.db, person.id)
    return people(c)
  } catch (error) {
    return fail(c, error)
  }
})
