import type { Metadata, Viewport } from 'next'
import './globals.css'
import { Providers } from './providers'
import { AuthGuard } from '@/components/AuthGuard'
import { BottomNav } from '@/components/BottomNav'
import { GlobalPullToRefresh } from '@/components/GlobalPullToRefresh'
import { Sidebar } from '@/components/Sidebar'
import { SessionLock } from '@/components/SessionLock'
import { ServiceWorkerRegister } from '@/components/ServiceWorkerRegister'

// Google Fonts только для Inter + JetBrains Mono (Material Symbols удалён).
// Грузим НЕ render-blocking — см. <head> ниже.
const FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Inter:ital,wght@0,400;0,500;0,600;0,700;0,800;0,900;1,700;1,800;1,900&family=JetBrains+Mono:wght@400;500;600;700&display=swap'

export const metadata: Metadata = {
  title: 'MafHUB',
  description: 'Кассовая система',
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    // 'default' (не 'black-translucent'): standalone-вебвью НЕ уходит под статус-бар
    // edge-to-edge — iOS корректно отдаёт размер вьюпорта с первого кадра, без бага
    // «короткого вьюпорта до поворота» (тёмная полоса снизу). Статус-бар становится
    // непрозрачным, но того же цвета (#15121b, theme-color) — сливается с приложением.
    statusBarStyle: 'default',
    title: 'MafHUB',
  },
  other: {
    // Next 15 эмитит только mobile-web-app-capable, но iOS для корректного
    // standalone (без резерва под фантомный нижний тулбар Safari, который
    // поднимает fixed bottom:0) требует legacy-мету. Добавляем явно.
    'apple-mobile-web-app-capable': 'yes',
  },
}

export const viewport: Viewport = {
  themeColor: '#15121b',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  // 'auto' (не 'cover'): отдаём управление safe-area системе. Вебвью сразу корректного
  // размера (нет бага «короткого вьюпорта до поворота» → нет тёмной полосы снизу).
  // Зоны safe-area iOS закрашивает фоном окна = theme-color #15121b → сливается.
  viewportFit: 'auto',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className="dark">
      <head>
        {/*
          Шрифты (Inter + JetBrains Mono) грузятся НЕ render-blocking. Раньше
          globals.css тянул их через @import (блокирует первый рендер) вместе с
          тяжёлым вариативным Material Symbols Outlined (сотни КБ), который нигде
          не использовался — иконки рисуются инлайн-SVG (components/Icon.tsx).
          Теперь: preconnect для быстрого TLS + preload as=style (ранняя
          незаблокированная загрузка), а сам stylesheet применяется асинхронно
          крошечным инлайн-скриптом (rel='stylesheet' в onload). Текст рисуется
          сразу системным шрифтом, при готовности Inter/JetBrains подменяются
          (display=swap) — без удара по LCP/FCP. <noscript> — фолбэк без JS.
        */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="preload"
          as="style"
          href={FONTS_HREF}
          id="titan-fonts-preload"
        />
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){var l=document.getElementById('titan-fonts-preload');if(l){l.rel='stylesheet';}})();",
          }}
        />
        <noscript>
          {/* eslint-disable-next-line @next/next/no-css-tags */}
          <link rel="stylesheet" href={FONTS_HREF} />
        </noscript>
      </head>
      <body className="bg-mesh" style={{ color: 'var(--on-surface)', overflow: 'hidden', maxWidth: '100vw', overscrollBehavior: 'none' }}>
        <Providers>
          <SessionLock />
          <AuthGuard>
            {/* Desktop sidebar (hidden on mobile via CSS) */}
            <Sidebar />

            {/* Main content area shifted right on desktop */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                height: '100dvh',
                overflow: 'hidden',
                // On desktop: leave 260px for sidebar
              }}
              className="layout-main"
            >
              <main
                style={{
                  flex: 1,
                  overflowY: 'auto',
                  overflowX: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                  paddingBottom: 0,
                  WebkitOverflowScrolling: 'touch' as any,
                }}
                className="layout-content"
              >
                {children}
              </main>
            </div>

            {/* Глобальный pull-to-refresh (цепляется к .layout-content) */}
            <GlobalPullToRefresh />

            {/* Mobile bottom nav (hidden on desktop via CSS) */}
            <BottomNav />

            {/* Service Worker для PWA-offline */}
            <ServiceWorkerRegister />
          </AuthGuard>
        </Providers>

        {/* Layout responsive shifts */}
        <style>{`
          /* Глобальная защита от горизонтального скролла */
          *, *::before, *::after { box-sizing: border-box; }
          div, section, main, header, footer, nav, aside {
            max-width: 100%;
            min-width: 0;
          }

          /* Нижняя навигация «парит» поверх контента (полупрозрачный остров).
             Контейнеры НЕ укорачиваем — контент занимает всю высоту экрана и
             проходит под панелью (никаких тёмных зарезервированных полос).
             Чтобы последний элемент (кнопка оплаты, низ настроек) не оставался
             под панелью, нижний отступ кладём на САМ КОНТЕНТ страницы (последний
             прямой потомок скролл-области), а не на скролл-область: у flex-колонки
             с overflow:auto WebKit/iOS игнорирует её собственный padding-bottom
             при переполнении (известный баг flexbox). Для height:100% страниц
             (карточка чека) этот отступ уменьшает их content-box и поднимает
             прижатый футер выше панели. :has(.bottom-nav-root) — применяем только
             когда панель реально на экране (не на /login и /tablet). */
          @media (max-width: 1023px) {
            .layout-main {
              /* Safe area top — только padding сверху, без боковых (они вызывают сдвиг) */
              padding-top: env(safe-area-inset-top);
              overflow: hidden;
              max-width: 100vw;
            }
            .layout-content {
              overflow-x: hidden;
              /* contain (а НЕ none): не пускает оверскролл наружу (body всё равно
                 overflow:hidden), но СОХРАНЯЕТ родную упругую отдачу/инерцию iOS.
                 none убирал bounce → скролл ощущался «неестественно жёстким».
                 Аналитика (свой ptr-root) всегда использовала contain — потому там
                 скролл был плавным, а в «Управлении» (this) — нет. */
              overscroll-behavior: contain;
            }
            body:has(.bottom-nav-root) .layout-content > :last-child {
              padding-bottom: var(--bottom-nav-clear, 0px);
            }
          }
        `}</style>
      </body>
    </html>
  )
}
