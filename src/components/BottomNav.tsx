import { motion } from 'motion/react'
import { ease } from './ui'

export type Tab = 'armadio' | 'stylist' | 'diario' | 'impostazioni'

const TABS: { id: Tab; label: string }[] = [
  { id: 'armadio', label: 'Armadio' },
  { id: 'stylist', label: 'Stylist' },
  { id: 'diario', label: 'Diario' },
  { id: 'impostazioni', label: 'Profilo' },
]

export function BottomNav({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line/70 bg-paper/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-lg">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => onChange(t.id)} className="relative flex h-14 flex-1 flex-col items-center justify-center">
            <span className={`text-[10.5px] font-medium uppercase tracking-[0.16em] transition-colors duration-300 ${tab === t.id ? 'text-ink' : 'text-muted'}`}>
              {t.label}
            </span>
            {tab === t.id && (
              <motion.span layoutId="nav-dot" className="absolute bottom-2 h-1 w-1 rounded-full bg-accent" transition={{ duration: 0.5, ease }} />
            )}
          </button>
        ))}
      </div>
    </nav>
  )
}
