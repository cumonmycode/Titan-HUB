// ─────────────────────────────────────────────────────────────────────────────
// Сборка суперадмин-контура (control-plane). Монтируется в app.ts под
// /api/superadmin.
//   /api/superadmin/auth/*  — bootstrap/login/passkey (БЕЗ requireSuperadmin внутри;
//                             эти эндпоинты сами решают, что публично, а что нет).
//   /api/superadmin/clubs*  — управление клубами; ВЕСЬ блок под requireSuperadmin.
// ─────────────────────────────────────────────────────────────────────────────
import { Hono } from 'hono'
import { superadminAuthRouter } from './auth.router.js'
import { superadminHubIdRouter } from './hub-id-auth.js'
import { superadminClubsRouter } from './clubs.router.js'
import { requireSuperadmin } from './superadmin-token.js'
import { createPanelRouter } from './panel.router.js'
import { panelDeps } from '../platform/runtime.js'

export const superadminRouter = new Hono()

// Авторизация суперадмина (публичные/частично-публичные эндпоинты внутри роутера).
// Вход владельца по HUB ID — раньше старого входа (тот выключается после первого нового).
superadminRouter.route('/auth/hub-id', superadminHubIdRouter)
superadminRouter.route('/auth', superadminAuthRouter)

// Управление клубами — строго под requireSuperadmin. Гейтим и точный /clubs
// (список/создание), и /clubs/* (конкретный клуб/модули/подписка).
superadminRouter.use('/clubs', requireSuperadmin)
superadminRouter.use('/clubs/*', requireSuperadmin)
// Сводка платформы для дашборда — тоже строго под requireSuperadmin.
superadminRouter.use('/overview', requireSuperadmin)
// Панель владельца (MafBoard, HUB ID, заявки, журнал) — тоже только суперадмин.
superadminRouter.use('/panel/*', requireSuperadmin)
superadminRouter.route('/', createPanelRouter(panelDeps))
superadminRouter.route('/', superadminClubsRouter)
