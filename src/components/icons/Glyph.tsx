// Every glyph the app draws: one stroke, round ends, on a 24 px board. The five tabs' own marks are here too.

const PATHS = {
  // the tabs: the centre circle and halfway line, a track from above, a ball, a loaded bar, a pulse
  today: '<path d="M12 2.5v19"/><circle cx="12" cy="12" r="6.2"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/>',
  run: '<rect x="2.5" y="5.5" width="19" height="13" rx="6.5"/><rect x="7" y="10" width="10" height="4" rx="2"/>',
  football:
    '<circle cx="12" cy="12" r="9.5"/><path d="M12 8.2l3.6 2.6-1.4 4.2H9.8l-1.4-4.2z" fill="currentColor" stroke="none"/><path d="M12 8.2V3.6M15.6 10.8l4.3-1.5M14.2 15l2.7 3.8M9.8 15l-2.7 3.8M8.4 10.8l-4.3-1.5"/>',
  lift: '<path d="M1.8 12h20.4"/><rect x="5.2" y="6" width="3.2" height="12" rx="1"/><rect x="15.6" y="6" width="3.2" height="12" rx="1"/><path d="M3 9.2v5.6M21 9.2v5.6"/>',
  body: '<path d="M2 12.5h4.3l2.4-6.5 4.3 12.5 2.6-6h6.4"/>',
  chev: '<path d="M9 5l7 7-7 7"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  down: '<path d="M5 9l7 7 7-7"/>',
  up: '<path d="M5 15l7-7 7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M18.5 5.5l-1.8 1.8M7.3 16.7l-1.8 1.8"/>',
  info: '<circle cx="12" cy="12" r="9.2"/><path d="M12 11v6"/><circle cx="12" cy="7.6" r=".9" fill="currentColor" stroke="none"/>',
  play: '<path d="M8.5 5.5v13l10.5-6.5z" fill="currentColor"/>',
  pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  link: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>',
  home: '<circle cx="12" cy="12" r="6.5"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/>',
  pen: '<path d="M4 20l1-4.5L16.5 4l3.5 3.5L8.5 19z"/><path d="M14 6.5l3.5 3.5"/>',
  list: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  out: '<path d="M12 15V4M8 8l4-4 4 4M5 14v5h14v-5"/>',
  inn: '<path d="M12 4v11M8 11l4 4 4-4M5 14v5h14v-5"/>',
  ring: '<circle cx="12" cy="12" r="7"/>',
  cross: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  sync: '<path d="M20 11a8 8 0 00-14.6-3.5M4.5 4v3.8h3.8M4 13a8 8 0 0014.6 3.5M19.5 20v-3.8h-3.8"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="M15.5 15.5L20 20"/>',
  // turn the pitch round, a way out of the app, the handle a row is moved by
  flip: '<path d="M12 3.5v17M8.5 7L3.5 12l5 5zM15.5 7l5 5-5 5z"/>',
  ext: '<path d="M10 5H5v14h14v-5M13 4.5h6.5V11M19.5 4.5L11 13"/>',
  grip: '<path d="M5 9h14M5 15h14"/>',
} as const

export type GlyphName = keyof typeof PATHS

/** A glyph: `width` is its stroke, 1.7 as it comes and about 2.2 for the small ones beside a word. */
export function Glyph({ name, size = 22, width = 1.7, className }: { name: GlyphName; size?: number; width?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: PATHS[name] }}
    />
  )
}
