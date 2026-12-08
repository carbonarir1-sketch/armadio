import { AnimatePresence, motion } from 'motion/react'
import type { Item } from '../db/db'
import type { Pick, Slot } from '../lib/outfit'
import { ease, useObjectUrl } from './ui'

interface Box {
  l: number // left %
  t: number // top %
  w: number // width %
  h: number // height %
  r: number // rotazione
  z: number
}

/** Composizione "flat lay": posizioni pensate come una pagina di magazine */
function layout(slots: Slot[]): Partial<Record<Slot, Box>> {
  const upper = (['capospalla', 'maglia', 'top'] as Slot[]).filter((s) => slots.includes(s))
  const out: Partial<Record<Slot, Box>> = {}
  const presets: Box[][] = [
    [],
    [{ l: 20, t: 2, w: 60, h: 42, r: -1, z: 2 }],
    [
      { l: 1, t: 3, w: 52, h: 42, r: -3, z: 1 },
      { l: 47, t: 6, w: 50, h: 38, r: 3, z: 2 },
    ],
    [
      { l: 0, t: 1, w: 46, h: 40, r: -4, z: 1 },
      { l: 27, t: 12, w: 42, h: 34, r: 1, z: 3 },
      { l: 56, t: 2, w: 43, h: 38, r: 4, z: 2 },
    ],
  ]
  upper.forEach((s, i) => (out[s] = presets[upper.length][i]))
  const hasAcc = slots.includes('accessorio')
  if (slots.includes('sotto')) out.sotto = { l: hasAcc ? 4 : 10, t: 43, w: 44, h: 55, r: -1.5, z: 2 }
  if (slots.includes('scarpe')) out.scarpe = { l: 52, t: 72, w: 42, h: 25, r: 5, z: 4 }
  if (hasAcc) out.accessorio = { l: 58, t: 46, w: 32, h: 22, r: -6, z: 3 }
  return out
}

export function Collage({ picks, items, onTap, still = false }: { picks: Pick[]; items: Map<string, Item>; onTap?: (slot: Slot) => void; still?: boolean }) {
  const boxes = layout(picks.map((p) => p.slot))
  return (
    <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[28px] bg-stage">
      {/* luce morbida dall'alto, come in uno studio fotografico */}
      <div className="pointer-events-none absolute inset-0 [background:radial-gradient(90%_60%_at_50%_0%,rgba(255,255,255,0.75),transparent_70%)]" />
      <AnimatePresence>
        {picks.map((p, i) => {
          const it = items.get(p.itemId)
          const box = boxes[p.slot]
          if (!it || !box) return null
          return <Piece key={p.itemId} item={it} box={box} index={i} still={still} onTap={() => onTap?.(p.slot)} />
        })}
      </AnimatePresence>
    </div>
  )
}

function Piece({ item, box, index, still, onTap }: { item: Item; box: Box; index: number; still: boolean; onTap: () => void }) {
  // Nelle miniature (diario) basta la foto piccola ed è tutto fermo, niente pulsanti annidati
  const url = useObjectUrl(still ? item.thumb : item.image)
  const Tag = still ? motion.div : motion.button
  return (
    <Tag
      {...(still ? {} : { type: 'button' as const, onClick: onTap, whileTap: { scale: 0.97 } })}
      className="absolute flex items-center justify-center"
      style={{ left: `${box.l}%`, top: `${box.t}%`, width: `${box.w}%`, height: `${box.h}%`, zIndex: box.z }}
      initial={still ? false : { opacity: 0, y: 18, scale: 0.94, rotate: box.r * 2 }}
      animate={{ opacity: 1, y: 0, scale: 1, rotate: box.r }}
      exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.25 } }}
      transition={{ duration: 0.7, ease, delay: index * 0.07 }}
    >
      {url && (
        <img
          src={url}
          alt=""
          draggable={false}
          className={`max-h-full max-w-full object-contain ${item.cutout ? 'lift' : 'rounded-[14px] shadow-[var(--shadow)]'}`}
        />
      )}
    </Tag>
  )
}

/** Mentre compongo: le sagome dei capi che si riempiono */
export function CollageSkeleton() {
  const boxes = layout(['maglia', 'top', 'sotto', 'scarpe'])
  return (
    <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[28px] bg-stage">
      {Object.values(boxes).map((b, i) =>
        b ? (
          <motion.div
            key={i}
            className="shimmer absolute rounded-[18px]"
            style={{ left: `${b.l + 4}%`, top: `${b.t + 3}%`, width: `${b.w - 8}%`, height: `${b.h - 6}%`, rotate: b.r, zIndex: b.z }}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4, delay: i * 0.08 }}
          />
        ) : null,
      )}
    </div>
  )
}
