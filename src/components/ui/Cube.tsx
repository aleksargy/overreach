// A set as a small cube of glass: to do, done, or a best. Sets side by side are a lift, and a column as tall as its
// weight shows a pyramid stepping down or a ramp stepping up.

export type CubeState = 'todo' | 'done' | 'best' | 'dim'

/**
 * `height` is how tall its sides are; left out, it's a cube. Its top, its two sides and its edges take their shades
 * from its state in the stylesheet (`.cube`): one that's to do, or dim, is its edges with a little light in it.
 */
export function Cube({ state = 'todo', size = 16, height = 0 }: { state?: CubeState; size?: number; height?: number }) {
  const a = size / 2
  const q = size * 0.27
  const d = height || size * 0.56
  const H = +(q * 2 + d).toFixed(1)
  return (
    <svg className={`cube ${state}`} width={size} height={H} viewBox={`0 0 ${size} ${H}`} aria-hidden="true">
      <path className="ct" d={`M${a} 0 ${size} ${q} ${a} ${q * 2} 0 ${q}z`} />
      <path className="cl" d={`M0 ${q} ${a} ${q * 2}V${H}L0 ${H - q}z`} />
      <path className="cr" d={`M${size} ${q} ${a} ${q * 2}V${H}L${size} ${H - q}z`} />
      {(state === 'todo' || state === 'dim') && (
        <path
          className="ce"
          d={`M${a} .5 ${size - 0.5} ${q} ${size - 0.5} ${H - q} ${a} ${H - 0.5} .5 ${H - q} .5 ${q}zM.5 ${q} ${a} ${q * 2} ${size - 0.5} ${q}M${a} ${q * 2}V${H}`}
        />
      )}
    </svg>
  )
}

/** So many sets, the first `done` of them lit. */
export function Cubes({ n, done = 0, size = 15 }: { n: number; done?: number; size?: number }) {
  return (
    <span className="cubes">
      {Array.from({ length: n }, (_, i) => (
        <Cube key={i} state={i < done ? 'done' : 'todo'} size={size} />
      ))}
    </span>
  )
}

/**
 * A lift's sets as columns, each as tall as its share (0 to 1: its weight against the heaviest, from three quarters
 * of it up), a best in yellow.
 */
export function Columns({ sets, state = 'done', size = 13 }: { sets: { h: number; best?: boolean; todo?: boolean }[]; state?: CubeState; size?: number }) {
  return (
    <span className="cubes">
      {sets.map((s, i) => (
        <Cube key={i} state={s.best ? 'best' : s.todo ? 'todo' : state} size={size} height={5 + 15 * Math.min(1, Math.max(0, s.h))} />
      ))}
    </span>
  )
}
