import { useRef } from 'react'
import { NavLink, useLocation } from 'react-router'
import { useStore } from '../data/store'
import type { TabKey } from '../data/types'
import { Glyph, type GlyphName } from './icons/Glyph'
import type { Hue } from './light/engine'

/** Every tab, with its own drawn icon and its colour. Today can't be hidden; the rest can (Settings, Tabs). */
export const TABS: { to: string; label: string; glyph: GlyphName; hue: Hue; key?: TabKey }[] = [
  { to: '/', label: 'Today', glyph: 'today', hue: 'today' },
  { to: '/run', label: 'Run', glyph: 'run', hue: 'run', key: 'run' },
  { to: '/football', label: 'Football', glyph: 'football', hue: 'football', key: 'football' },
  { to: '/lift', label: 'Lift', glyph: 'lift', hue: 'lift', key: 'lift' },
  { to: '/body', label: 'Body', glyph: 'body', hue: 'body', key: 'body' },
]

/**
 * No bar at all: five tabs on the dark, each a thin drawn icon over its name, the one you're on lit in its colour
 * with a soft light behind it that slides to the next. It steps out of the way while you type, and slides away on a
 * pushed screen (the shell says which those are).
 */
export function TabBar() {
  const hidden = useStore((s) => s.profile.hiddenTabs)
  const { pathname } = useLocation()
  const tabs = TABS.filter((t) => !t.key || !hidden?.includes(t.key))
  // on a pushed screen the light stays under the tab it was pushed from
  const last = useRef(0)
  const at = tabs.findIndex((t) => t.to === pathname)
  if (at >= 0) last.current = at
  const i = Math.min(last.current, tabs.length - 1)
  return (
    <nav aria-label="Main" className={`nav kb-hide h-${tabs[i].hue}`}>
      <div>
        <i className="lamp" style={{ width: `${100 / tabs.length}%`, transform: `translateX(${i * 100}%)` }} />
        {tabs.map((t) => (
          <NavLink key={t.to} to={t.to} end className={({ isActive }) => (isActive ? 'on' : '')}>
            <i>
              <Glyph name={t.glyph} size={24} />
            </i>
            <span>{t.label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  )
}
