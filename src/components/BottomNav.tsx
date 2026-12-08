import { BookOpen, Shirt, Sparkles, UserRound, type LucideIcon } from 'lucide-react'
import { motion } from 'motion/react'
import { spring } from './ui'

export type Tab = 'armadio' | 'stylist' | 'diario' | 'impostazioni'

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'armadio', label: 'Armadio', icon: Shirt },
  { id: 'stylist', label: 'Stylist', icon: Sparkles },
  { id: 'diario', label: 'Diario', icon: BookOpen },
  { id: 'impostazioni', label: 'Profilo', icon: UserRound },
]

/** Barra galleggiante in vetro sfocato: la scheda attiva è una pillola scura che scivola */
export function BottomNav({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  return (
    <nav
      className="fixed inset-x-0 z-30 flex justify-center px-4"
      style={{ bottom: 'max(env(safe-area-inset-bottom), 10px)' }}
    >
      <div className="flex w-full max-w-[380px] items-center gap-1 rounded-full border border-white/60 bg-paper/75 p-1.5 shadow-[var(--shadow-float)] backdrop-blur-2xl backdrop-saturate-150">
        {TABS.map((t) => {
          const on = tab === t.id
          const Icon = t.icon
          return (
            <button
              key={t.id}
              onClick={() => onChange(t.id)}
              aria-label={t.label}
              aria-current={on ? 'page' : undefined}
              className="relative flex h-12 flex-1 items-center justify-center gap-1.5 rounded-full"
            >
              {on && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-full bg-ink" transition={spring} />}
              <Icon size={19} strokeWidth={on ? 1.8 : 1.5} className={`relative transition-colors duration-200 ${on ? 'text-paper' : 'text-ink-2'}`} />
              <motion.span
                initial={false}
                animate={{ width: on ? 'auto' : 0, opacity: on ? 1 : 0 }}
                transition={spring}
                className="relative overflow-hidden whitespace-nowrap text-[13px] font-medium text-paper"
              >
                {t.label}
              </motion.span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}
