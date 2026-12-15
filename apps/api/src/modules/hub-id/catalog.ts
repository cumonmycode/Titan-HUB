import { DEFAULT_PERMISSIONS, PERMISSION_LABELS } from '../../lib/permissions.js'

// ─────────────────────────────────────────────────────────────────────────────
// Каталог HUB ID: что вообще бывает в экосистеме — контуры входа, приложения,
// функции HUB, права сотрудников, платные разделы MafBoard и Studio, типы
// устройств заведения. Панель HUB ID и проверка can() берут ключи и подписи отсюда.
//
// Название всегда полное — «HUB ID», не «T ID»: так зовёт свой профиль Т-Банк.
//
// Права сотрудников НЕ дублируются: ключи и умолчания — из lib/permissions.ts,
// сами значения живут в profiles.permissions клуба, как и раньше.
// ─────────────────────────────────────────────────────────────────────────────

/** Контур входа: свои токены, свой бот и свои passkey; общие — только аккаунт и пароль. */
export const CONTOURS = ['mafhub', 'mafboard'] as const
export type Contour = (typeof CONTOURS)[number]

export function isContour(value: string): value is Contour {
  return (CONTOURS as readonly string[]).includes(value)
}

export const CONTOUR_LABELS: Record<Contour, string> = {
  mafhub: 'MafHUB — HUB и приложения клубов',
  mafboard: 'MafBoard и MafBoard Studio',
}

/** Приложения. `club_app` — приложение гостей клуба (у TITAN KBR — My Titan, у других — своё брендированное). */
export const APPS = {
  hub: { contour: 'mafhub', label: 'MafHUB' },
  club_app: { contour: 'mafhub', label: 'Приложение клуба' },
  web: { contour: 'mafhub', label: 'HUB ID в браузере' },
  mafboard: { contour: 'mafboard', label: 'MafBoard' },
  studio: { contour: 'mafboard', label: 'MafBoard Studio' },
  mafboard_web: { contour: 'mafboard', label: 'MafBoard в браузере' },
} as const satisfies Record<string, { contour: Contour; label: string }>
export type AppKey = keyof typeof APPS

export function isAppKey(value: string): value is AppKey {
  return Object.hasOwn(APPS, value)
}

/** Приложение принадлежит контуру: токен MafBoard не годится для HUB и наоборот. */
export function appInContour(app: AppKey, contour: Contour): boolean {
  return APPS[app].contour === contour
}

/**
 * Функции HUB, которые суперадмин включает клубу (club_modules.module_key). Ключи — те же,
 * что ставит провижининг клуба (superadmin/provisioning.ts); `paid` — продаётся отдельно.
 */
export const HUB_FEATURES: Record<string, { label: string; paid?: boolean }> = {
  pos: { label: 'Касса' },
  menu: { label: 'Меню' },
  inventory: { label: 'Склад' },
  pricing: { label: 'Тарифы и аренда' },
  spaces: { label: 'Зоны и кабинки' },
  clients: { label: 'Клиенты' },
  customers: { label: 'Заказчики' },
  shifts: { label: 'Смены' },
  staff: { label: 'Персонал' },
  salary: { label: 'Зарплата' },
  cashops: { label: 'Кассовые операции' },
  expenses: { label: 'Расходы' },
  supplies: { label: 'Поставки' },
  refunds: { label: 'Возвраты' },
  discounts: { label: 'Скидки' },
  certificates: { label: 'Сертификаты' },
  events: { label: 'Мероприятия' },
  notifications: { label: 'Уведомления' },
  analytics: { label: 'Аналитика' },
  upload: { label: 'Файлы' },
  system: { label: 'Настройки' },
  ai: { label: 'Tai — ИИ-помощник', paid: true },
  platega: { label: 'Приём оплат СБП', paid: true },
  auth: { label: 'Вход гостей', paid: true },
}

/** Права сотрудника внутри клуба — ключи и подписи из lib/permissions.ts. */
export const STAFF_PERMISSIONS: Record<string, { label: string; byDefault: boolean }> = Object.fromEntries(
  Object.keys(DEFAULT_PERMISSIONS).map((key) => [
    key,
    { label: PERMISSION_LABELS[key] ?? key, byDefault: DEFAULT_PERMISSIONS[key] ?? true },
  ]),
)

/** Роли человека в клубе. Устройства — не люди, у них свои ключи (DEVICE_TYPES). */
export const CLUB_ROLES = ['owner', 'staff'] as const
export type ClubRole = (typeof CLUB_ROLES)[number]

/** Продукты с платными возможностями, которые открывает владелец платформы. */
export const PRODUCTS = ['mafboard', 'studio'] as const
export type Product = (typeof PRODUCTS)[number]

/** Платные разделы. Новый ключ здесь — новая строка в панели; приложения узнают о доступе из /me. */
export const PAID_FEATURES: Record<Product, Record<string, { label: string }>> = {
  mafboard: {
    party_games: { label: 'Другие игры' },
    academy: { label: 'Академия мафии' },
  },
  studio: {
    pro: { label: 'Studio Pro' },
  },
}

export function isPaidFeature(product: string, feature: string): product is Product {
  return (PRODUCTS as readonly string[]).includes(product) && Object.hasOwn(PAID_FEATURES[product as Product], feature)
}

/** Вид доступа: подписка до даты или навсегда. Оплата — только наличными или по счёту (или подарок). */
export const ENTITLEMENT_KINDS = ['subscription', 'lifetime'] as const
export type EntitlementKind = (typeof ENTITLEMENT_KINDS)[number]
export const PAYMENT_METHODS = ['cash', 'invoice', 'gift'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

/** Устройства заведения: одинаковые для всех клубов, оформление — логотип и настройки клуба. */
export const DEVICE_TYPES = {
  tv_menu: { label: 'ТВ Меню', needsBooth: false },
  tv_ads: { label: 'ТВ Реклама', needsBooth: false },
  client_tablet: { label: 'Планшет клиента', needsBooth: true },
  booth_launcher: { label: 'Лончер кабинки', needsBooth: true },
} as const satisfies Record<string, { label: string; needsBooth: boolean }>
export type DeviceType = keyof typeof DEVICE_TYPES

/** Каталог целиком — для панели и страницы входа. */
export function catalogSnapshot() {
  return {
    contours: CONTOURS.map((key) => ({ key, label: CONTOUR_LABELS[key] })),
    apps: Object.entries(APPS).map(([key, app]) => ({ key, ...app })),
    hubFeatures: Object.entries(HUB_FEATURES).map(([key, f]) => ({ key, label: f.label, paid: f.paid === true })),
    staffPermissions: Object.entries(STAFF_PERMISSIONS).map(([key, p]) => ({ key, ...p })),
    paidFeatures: PRODUCTS.flatMap((product) =>
      Object.entries(PAID_FEATURES[product]).map(([key, f]) => ({ product, key, label: f.label })),
    ),
    deviceTypes: Object.entries(DEVICE_TYPES).map(([key, d]) => ({ key, ...d })),
  }
}
