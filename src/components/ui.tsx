import { AnimatePresence, motion, useScroll, useTransform } from 'motion/react'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { colorById } from '../lib/constants'

export const ease = [0.22, 1, 0.36, 1] as const
/** Movimento "a molla": rapido e naturale, per tutto ciò che tocchi */
export const spring = { type: 'spring', stiffness: 420, damping: 36, mass: 0.9 } as const

// ————— Immagini da Blob —————
export function useObjectUrl(blob?: Blob | null) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!blob) return setUrl(undefined)
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return url
}

export function BlobImg({ blob, className, alt = '' }: { blob?: Blob | null; className?: string; alt?: string }) {
  const url = useObjectUrl(blob)
  if (!url) return <div className={`shimmer ${className ?? ''}`} />
  return <img src={url} alt={alt} className={className} draggable={false} />
}

// ————— Pallino colore —————
export function ColorDot({ id, size = 14, ring = false }: { id?: string; size?: number; ring?: boolean }) {
  const c = colorById(id)
  if (!c) return null
  return (
    <span
      className={`inline-block shrink-0 rounded-full ${ring ? 'ring-1 ring-offset-2 ring-ink ring-offset-paper' : ''}`}
      style={{
        width: size,
        height: size,
        background: c.hex,
        boxShadow: 'inset 0 0 0 0.5px rgba(0,0,0,0.18)',
      }}
    />
  )
}

// ————— Chip / segmented —————
export function Chip({ on, onClick, children, className = '' }: { on?: boolean; onClick?: () => void; children: ReactNode; className?: string }) {
  return (
    <button type="button" data-on={!!on} onClick={onClick} className={`chip ${className}`}>
      {children}
    </button>
  )
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="relative flex rounded-full bg-paper-2 p-1">
      {options.map((o) => (
        <button key={o.id} type="button" onClick={() => onChange(o.id)} className="relative z-10 h-10 flex-1 whitespace-nowrap px-4 text-[13.5px]">
          {value === o.id && (
            <motion.span layoutId={`seg-${options.map((x) => x.id).join()}`} className="absolute inset-0 -z-10 rounded-full bg-paper shadow-[0_1px_3px_rgba(0,0,0,0.12)]" transition={spring} />
          )}
          <span className={`transition-colors duration-200 ${value === o.id ? 'font-medium text-ink' : 'text-ink-2'}`}>{o.label}</span>
        </button>
      ))}
    </div>
  )
}

export function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" onClick={() => onChange(!on)} className="flex w-full items-center justify-between gap-4 py-4 text-left">
      <span>
        <span className="block text-[15px]">{label}</span>
        {hint && <span className="mt-0.5 block text-[12.5px] leading-snug text-muted">{hint}</span>}
      </span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-300 ${on ? 'bg-ink' : 'bg-line'}`}>
        <motion.span
          className="absolute top-1 h-5 w-5 rounded-full bg-paper shadow"
          animate={{ left: on ? 24 : 4 }}
          transition={{ duration: 0.35, ease }}
        />
      </span>
    </button>
  )
}

// ————— Foglio a schermo intero —————
// Senza origin sale dal basso; con origin (il riquadro del capo toccato) si "espande" da lì.
export function Sheet({ open, onClose, origin, children }: { open: boolean; onClose: () => void; origin?: DOMRect | null; children: ReactNode }) {
  const last = useRef<DOMRect | null>(null)
  if (origin) last.current = origin
  const o = origin ?? last.current
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  const clip = o
    ? `inset(${o.top}px ${Math.max(0, window.innerWidth - o.right)}px ${Math.max(0, window.innerHeight - o.bottom)}px ${o.left}px round 20px)`
    : null
  return (
    <AnimatePresence onExitComplete={() => (last.current = null)}>
      {open && (
        <motion.div
          className="fixed inset-0 z-40 flex flex-col bg-paper"
          initial={clip ? { clipPath: clip } : { y: '100%' }}
          animate={clip ? { clipPath: 'inset(0px 0px 0px 0px round 0px)' } : { y: 0 }}
          exit={clip ? { clipPath: clip, transition: { duration: 0.38, ease } } : { y: '100%', transition: { duration: 0.32, ease } }}
          transition={clip ? { duration: 0.5, ease } : { type: 'spring', stiffness: 320, damping: 34 }}
        >
          <motion.div
            className="flex h-full flex-col"
            initial={clip ? { opacity: 0 } : false}
            animate={{ opacity: 1, transition: { duration: 0.3, delay: clip ? 0.12 : 0 } }}
            exit={{ opacity: clip ? 0 : 1, transition: { duration: 0.15 } }}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

// ————— Toast —————
type ToastFn = (msg: string) => void
const ToastCtx = createContext<ToastFn>(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<{ text: string; id: number } | null>(null)
  const show = useCallback<ToastFn>((text) => setMsg({ text, id: Date.now() }), [])
  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => setMsg(null), 2800)
    return () => clearTimeout(t)
  }, [msg])
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-[max(env(safe-area-inset-top),14px)] z-50 flex justify-center px-6">
        <AnimatePresence>
          {msg && (
            <motion.div
              key={msg.id}
              initial={{ opacity: 0, y: -16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.4, ease }}
              className="rounded-full bg-ink px-5 py-3 text-[13px] text-paper shadow-lg"
            >
              {msg.text}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  )
}

// ————— Titoli di pagina —————
// Titolo grande che, scorrendo, lascia il posto a una barra compatta sfocata (come su iPhone)
export function PageHeader({ kicker, title, compact, right }: { kicker: ReactNode; title: ReactNode; compact: string; right?: ReactNode }) {
  const { scrollY } = useScroll()
  const bigOpacity = useTransform(scrollY, [0, 80], [1, 0])
  const bigY = useTransform(scrollY, [0, 80], [0, -10])
  return (
    <>
      <CompactBar title={compact} />
      <header className="pt-safe px-6">
        <div className="flex items-center justify-between pt-4">
          <span className="eyebrow">{kicker}</span>
          {right}
        </div>
        <motion.h1 style={{ opacity: bigOpacity, y: bigY }} className="display mt-1.5 origin-left text-[36px]">
          {title}
        </motion.h1>
      </header>
    </>
  )
}

export function CompactBar({ title }: { title: string }) {
  const { scrollY } = useScroll()
  const opacity = useTransform(scrollY, [60, 100], [0, 1])
  return (
    <motion.div
      style={{ opacity, height: 'var(--top-bar)' }}
      className="pt-safe pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-center border-b border-line/60 bg-paper/80 backdrop-blur-xl backdrop-saturate-150"
    >
      <span className="text-[16px] font-semibold tracking-[-0.01em]">{title}</span>
    </motion.div>
  )
}
