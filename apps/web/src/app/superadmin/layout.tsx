'use client'
// ─── Layout / auth-гейт панели суперадмина для всех /superadmin/* ──────────────
//
// Контур ОТДЕЛЬНЫЙ от клубной авторизации: свой токен (titan_sa_token), свой
// API-клиент (saApi). Клубный auth.store здесь не используется.
//
// Поток на маунте (перенесён из старого page.tsx):
//   1) GET /auth/bootstrap-status → needsBootstrap.
//   2) Если needsBootstrap ИЛИ нет saToken → экран входа (SuperadminAuth).
//   3) Иначе → шелл (шапка + <main>{children}</main>).
//
// Контекст SaAuthContext.signalUnauthorized() позволяет страницам переключить
// на экран входа при SaApiError.status===401 (saApi уже почистил токен сам).
import { useEffect, useState } from 'react'
import { saApi, getSaToken, clearSaToken } from '@/lib/superadminApi'
import type { BootstrapStatus } from './types'
import { SuperadminAuth } from './SuperadminAuth'
import { SaAuthContext } from './saAuth'
import { PanelShell } from './PanelShell'
import { SaSpinner } from './ui'

// Фон-обёртка панели (общая для всех состояний).
const SHELL_BG =
  'radial-gradient(ellipse 90% 50% at 50% -10%, rgba(217,70,239,0.10) 0%, transparent 70%), #09080d'

type Phase =
  | { kind: 'loading' }
  | { kind: 'auth'; needsBootstrap: boolean }
  | { kind: 'shell' }

export default function SuperadminLayout({ children }: { children: React.ReactNode }) {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' })

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const status = await saApi.get<BootstrapStatus>('/auth/bootstrap-status')
        if (!alive) return
        // Если требуется bootstrap — всегда ведём на экран создания суперадмина
        // (даже если в localStorage завалялся протухший токен).
        if (status.needsBootstrap) {
          setPhase({ kind: 'auth', needsBootstrap: true })
          return
        }
        // Платформа настроена. Есть токен — показываем шелл; нет — вход.
        setPhase(getSaToken() ? { kind: 'shell' } : { kind: 'auth', needsBootstrap: false })
      } catch {
        if (!alive) return
        // Не смогли получить статус (сеть/401). Безопасный дефолт — экран входа
        // без bootstrap. saApi уже почистил токен, если был 401.
        setPhase({ kind: 'auth', needsBootstrap: false })
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  function logout() {
    clearSaToken()
    setPhase({ kind: 'auth', needsBootstrap: false })
  }

  // 401 при работе страниц — токен протух: чистим и возвращаем на вход.
  function signalUnauthorized() {
    clearSaToken()
    setPhase({ kind: 'auth', needsBootstrap: false })
  }

  if (phase.kind === 'loading') {
    return (
      <div
        style={{
          minHeight: '100dvh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: SHELL_BG,
        }}
      >
        <SaSpinner />
      </div>
    )
  }

  if (phase.kind === 'auth') {
    return (
      <SuperadminAuth
        needsBootstrap={phase.needsBootstrap}
        onAuthed={() => setPhase({ kind: 'shell' })}
      />
    )
  }

  return (
    <SaAuthContext.Provider value={{ signalUnauthorized }}>
      <PanelShell onLogout={logout}>{children}</PanelShell>
    </SaAuthContext.Provider>
  )
}
