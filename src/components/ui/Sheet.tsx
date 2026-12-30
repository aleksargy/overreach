import { AnimatePresence, motion, useDragControls } from 'motion/react'
import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Glyph } from '../icons/Glyph'
import type { Hue } from '../light/engine'

interface Props {
  open: boolean
  onClose: () => void
  title?: string
  /** whose colours what's in it takes */
  hue?: Hue
  children: ReactNode
  /** as tall as it goes, however little is in it: a list you search keeps still as it narrows */
  full?: boolean
}

/**
 * A sheet: it comes up from the foot on a violet cloud, with a handle and its name beside a close glyph. Drag the
 * handle or the name down, or tap outside, to close; the page behind only dims. It's a layer, so while you type it
 * sits on the keyboard.
 */
export function Sheet({ open, onClose, title, hue = 'today', children, full }: Props) {
  const controls = useDragControls()
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="layer z-50">
          <motion.div className="veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={`sheet h-${hue} ${full ? 'full' : ''}`}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 420, damping: 42 }}
            drag="y"
            dragControls={controls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.7 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 110 || info.velocity.y > 600) onClose()
            }}
          >
            <div className="grab" onPointerDown={(e) => controls.start(e)} />
            <div className="sb">
              {title && (
                <div className="shd" onPointerDown={(e) => !(e.target as Element).closest('button') && controls.start(e)}>
                  <h2>{title}</h2>
                  <button className="ib" aria-label="Close" onClick={onClose}>
                    <Glyph name="close" size={24} width={1.8} />
                  </button>
                </div>
              )}
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
