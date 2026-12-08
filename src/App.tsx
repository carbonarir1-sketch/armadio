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
import { cleanupLegacySettings } from './lib/settings'

type Editor = { mode: 'new' } | { mode: 'edit'; id: string } | null

export default function App() {
  const [tab, setTab] = useState<Tab>(() => (localStorage.getItem('atelier.tab') as Tab) || 'armadio')
  const [editor, setEditor] = useState<Editor>(null)
  // "Parti da questo capo": il capo attorno a cui lo Stylist costruisce il look
  const [anchor, setAnchor] = useState<string | null>(null)

  useEffect(() => {
    requestPersistence()
    runBatch() // riprende eventuali foto rimaste in coda
    cleanupLegacySettings() // via la vecchia chiave API e le impostazioni non più usate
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
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4, ease }}
          >
            {tab === 'armadio' && <Wardrobe onAdd={() => setEditor({ mode: 'new' })} onOpen={(id) => setEditor({ mode: 'edit', id })} />}
            {tab === 'stylist' && <Stylist anchorId={anchor} onAnchor={setAnchor} />}
            {tab === 'diario' && <Diary />}
            {tab === 'impostazioni' && <Settings />}
          </motion.div>
        </AnimatePresence>
      </main>
      <BottomNav tab={tab} onChange={go} />
      <Sheet open={!!editor} onClose={() => setEditor(null)}>
        {editor && (
          <div className="mx-auto flex h-full w-full max-w-lg flex-col">
            <ItemEditor key={editor.mode === 'edit' ? editor.id : 'new'} itemId={editor.mode === 'edit' ? editor.id : undefined} onClose={() => setEditor(null)} onNext={(id) => setEditor({ mode: 'edit', id })}
              onStyle={(id) => {
                setEditor(null)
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
