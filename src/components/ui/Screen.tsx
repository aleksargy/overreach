import { useLayoutEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router'
import type { ObjectName } from '../../lib/objects'
import { Glyph } from '../icons/Glyph'
import type { Hue } from '../light/engine'
import { Obj } from '../light/Obj'

interface Props {
  /** whose colours it's in: its fog, its lit words, its lights */
  hue: Hue
  title?: ReactNode
  /** the line over the title, in the tab's colour */
  sub?: ReactNode
  actions?: ReactNode
  /** a pushed screen: Back and its actions stay at the top, and the tab bar is away */
  back?: boolean
  /** a pushed screen's object, turning beside its name */
  object?: ObjectName
  /** the bar has no fade under it (the run map goes to the top edge) */
  clear?: boolean
  children: ReactNode
}

/**
 * A screen. A tab's opens on a line in its colour over its name, with its glyphs to the right; a pushed one keeps
 * Back and its glyphs at the top, and opens on what it is with its object turning beside it. What's under that is
 * the screen's own: a ring, sections, rows, with nothing on a tile.
 */
export function Screen({ hue, title, sub, actions, back, object, clear, children }: Props) {
  const nav = useNavigate()
  // the fog behind everything is the screen's colour
  useLayoutEffect(() => {
    document.documentElement.dataset.hue = hue
  }, [hue])

  return (
    <div className={`scr h-${hue} ${back ? 'push' : ''}`}>
      {back &&
        createPortal(
          <div className={`bar h-${hue} ${clear ? 'clear' : ''}`}>
            <div>
              <button className="ib" aria-label="Back" title="Back" onClick={() => (window.history.length > 1 ? nav(-1) : nav('/'))}>
                <Glyph name="back" size={24} width={1.8} />
              </button>
              <div className="acts">{actions}</div>
            </div>
          </div>,
          document.body,
        )}
      <div className="sc">
        {back
          ? (title || sub || object) && (
              <header className="hd">
                <div className="min-w-0">
                  {sub && <span className="sub">{sub}</span>}
                  {title && <h1 className="title">{title}</h1>}
                </div>
                {object && <Obj name={object} size={104} />}
              </header>
            )
          : title && (
              <header className="top">
                <div className="min-w-0">
                  <span className="sub">{sub}</span>
                  <h1 className="title">{title}</h1>
                </div>
                <div className="acts">{actions}</div>
              </header>
            )}
        {children}
      </div>
    </div>
  )
}
