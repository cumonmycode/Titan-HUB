// Фон «Неоновый шёлк» и карточка со срезанными углами для входа HUB ID на сайте.
import './hub-id.css'

export function SilkBackground() {
  return (
    <>
      <svg className="hid-silk" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="hid-g1" x1="0" x2="1"><stop offset="0" stopColor="#0C0616" /><stop offset=".38" stopColor="#2B1260" /><stop offset=".55" stopColor="#7645F3" /><stop offset=".68" stopColor="#22104A" /><stop offset="1" stopColor="#0A0512" /></linearGradient>
          <linearGradient id="hid-g2" x1="0" x2="1"><stop offset="0" stopColor="#0B0512" /><stop offset=".3" stopColor="#3A0F45" /><stop offset=".5" stopColor="#C026D3" /><stop offset=".62" stopColor="#3B0D4A" /><stop offset="1" stopColor="#090410" /></linearGradient>
          <linearGradient id="hid-edge" x1="0" x2="1"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".5" stopColor="#E9D5FF" stopOpacity=".55" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        </defs>
        <g className="w w1"><path d="M-200 520 C 200 380, 520 640, 900 520 S 1500 380, 1700 470 L 1700 900 L -200 900 Z" fill="url(#hid-g1)" /><path d="M-200 520 C 200 380, 520 640, 900 520 S 1500 380, 1700 470" stroke="url(#hid-edge)" strokeWidth="2" fill="none" /></g>
        <g className="w w2"><path d="M-200 640 C 260 560, 620 760, 1000 660 S 1560 560, 1700 640 L 1700 900 L -200 900 Z" fill="url(#hid-g2)" opacity=".9" /><path d="M-200 640 C 260 560, 620 760, 1000 660 S 1560 560, 1700 640" stroke="url(#hid-edge)" strokeWidth="1.5" fill="none" /></g>
        <g className="w w3"><path d="M-200 790 C 300 720, 700 880, 1100 800 S 1600 740, 1700 790 L 1700 900 L -200 900 Z" fill="#0A0512" opacity=".95" /></g>
      </svg>
      <div className="hid-glow" aria-hidden="true" />
    </>
  )
}

export function HubMarkIcon({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
      <ellipse cx="24" cy="24" rx="20" ry="8" transform="rotate(-24 24 24)" fill="none" stroke="#E879F9" strokeWidth="3" />
      <circle cx="24" cy="24" r="9" fill="none" stroke="#fff" strokeWidth="3" />
    </svg>
  )
}

export function SilkCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="hid-root">
      <SilkBackground />
      <main className="hid-main">
        <section className="hid-card">{children}</section>
        <i className="hid-shard tl" aria-hidden="true" />
        <i className="hid-shard br" aria-hidden="true" />
      </main>
    </div>
  )
}

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

export const HidIcon = {
  phone: () => <svg width="16" height="16" viewBox="0 0 24 24" style={{ color: '#B9B2C9' }} {...stroke}><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M11 18h2" /></svg>,
  lock: () => <svg width="16" height="16" viewBox="0 0 24 24" style={{ color: '#B9B2C9' }} {...stroke}><rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></svg>,
  face: () => <svg width="17" height="17" viewBox="0 0 24 24" {...stroke}><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9.5v1M15 9.5v1M12 9v4h-1M9.5 15.5c1.4 1.2 3.6 1.2 5 0" /></svg>,
  telegram: ({ color = '#7DD3FC', size = 17 }: { color?: string; size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={color} aria-hidden="true"><path d="M21.5 3.6 2.9 10.8c-1.3.5-1.2 1.3-.2 1.6l4.8 1.5 1.8 5.6c.2.7.4.9.9.9.4 0 .6-.2.9-.4l2.4-2.3 4.9 3.6c.9.5 1.5.2 1.8-.8l3.2-15.2c.3-1.3-.5-1.9-1.9-1.7z" /></svg>
  ),
}
