// Номер телефона — логин HUB ID. Те же правила, что в lib/phone.ts (+7…, ключ — последние
// 10 цифр), но без БД и WhatsApp: ядро входа не тянет за собой клубные модули.

const PHONE_KEY_LENGTH = 10

/** «8 928 …», «928 …», «+7 (928) …» → «+7928…»; null — не похоже на номер. */
export function normalizePhone(raw: string): string | null {
  let digits = (raw || '').replace(/\D/g, '')
  if (digits.length === 11 && digits.startsWith('8')) digits = `7${digits.slice(1)}`
  if (digits.length === 10) digits = `7${digits}`
  if (digits.length < 11 || digits.length > 15) return null
  return `+${digits}`
}

/** Ключ сравнения номеров — последние 10 цифр (как у профилей клубов). */
export function phoneKey(phone: string): string {
  return phone.replace(/\D/g, '').slice(-PHONE_KEY_LENGTH)
}
