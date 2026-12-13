import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { BottomNav, type Tab } from './components/BottomNav'
import { Sheet, ToastProvider, ease } from './components/ui'
import { Diary } from './pages/Diary'
import { ItemEditor } from './pages/ItemEditor'
import { Settings } from './pages/Settings'
import { Stylist } from './pages/Stylist'
import { Wardrobe } from './pages/Wardrobe'
import { requestPersistence } from './db/db'
import { runBatch } from './lib/batch'
import { runReanalysis } from './intelligence/reanalyze'
import { cleanupLegacySettings } from './lib/settings'

type Editor = { mode: 'new' } | { mode: 'edit'; id: string; from?: DOMRect } | null

export default function App() {
  const [tab, setTab] = useState<Tab>(() => (localStorage.getItem('atelier.tab') as Tab) || 'armadio')
  const [editor, setEditor] = useState<Editor>(null)
  // Il contenuto resta montato mentre il foglio si chiude, così l'animazione di uscita non è vuota
  const [editorOpen, setEditorOpen] = useState(false)
  const openEditor = (e: NonNullable<Editor>) => {
    setEditor(e)
    setEditorOpen(true)
  }
  const closeEditor = () => setEditorOpen(false)
  // "Parti da questo capo": il capo attorno a cui lo Stylist costruisce il look
  const [anchor, setAnchor] = useState<string | null>(null)

  useEffect(() => {
    requestPersistence()
    runBatch() // riprende eventuali foto rimaste in coda
    // Aggiorna in background i profili dei capi (impronte, palette, attributi): dopo un attimo, per non rallentare l'avvio
    const t = setTimeout(() => runReanalysis(), 4000)
    cleanupLegacySettings() // via la vecchia chiave API e le impostazioni non più usate
    return () => clearTimeout(t)
  }, [])

  const go = (t: Tab) => {
    setTab(t)
    localStorage.setItem('atelier.tab', t)
    window.scrollTo({ top: 0 })
  }

  return (
    <ToastProvider>
      <main className="mx-auto min-h-full max-w-lg">
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={{ duration: 0.28, ease }}
          >
            {tab === 'armadio' && <Wardrobe onAdd={() => openEditor({ mode: 'new' })} onOpen={(id, from) => openEditor({ mode: 'edit', id, from })} />}
            {tab === 'stylist' && <Stylist anchorId={anchor} onAnchor={setAnchor} />}
            {tab === 'diario' && <Diary />}
            {tab === 'impostazioni' && <Settings />}
          </motion.div>
        </AnimatePresence>
      </main>
      <BottomNav tab={tab} onChange={go} />
      <Sheet open={editorOpen} onClose={closeEditor} origin={editorOpen && editor?.mode === 'edit' ? editor.from : null}>
        {editor && (
          <div className="mx-auto flex h-full w-full max-w-lg flex-col">
            <ItemEditor key={editor.mode === 'edit' ? editor.id : 'new'} itemId={editor.mode === 'edit' ? editor.id : undefined} onClose={closeEditor} onNext={(id) => openEditor({ mode: 'edit', id })}
              onStyle={(id) => {
                setEditorOpen(false)
                setAnchor(id)
                go('stylist')
              }}
            />
          </div>
        )}
      </Sheet>
    </ToastProvider>
  )
}
