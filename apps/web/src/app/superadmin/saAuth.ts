'use client'
// ─── Контекст 401 панели владельца ───
// Отдельно от layout.tsx: Next разрешает layout-файлу экспортировать только сам layout.
import { createContext, useContext } from 'react'

export const SaAuthContext = createContext<{ signalUnauthorized: () => void }>({
  signalUnauthorized: () => {},
})

/** Хук для страниц: вызвать в catch при SaApiError.status===401 → покажет вход. */
export function useSaUnauthorized(): () => void {
  return useContext(SaAuthContext).signalUnauthorized
}
