import { useEffect, useRef, type CSSProperties } from 'react'
import type { ObjectName } from '../../lib/objects'
import { arrive, attach, detach } from './object'
import { SPRITES } from './Sprite'

/**
 * The object a screen turns round: its first frame until the one WebGL canvas reaches it, then drawn live. It zooms in
 * with a spin when its screen comes up, and settles in when it changes to another object.
 */
export function Obj({ name, size, top }: { name: ObjectName; size: number; top?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const was = useRef(name)
  useEffect(() => {
    const el = ref.current!
    attach(el, 'intro')
    return () => detach(el)
  }, [])
  useEffect(() => {
    if (was.current === name || !ref.current) return
    was.current = name
    arrive(ref.current, 'soft')
  }, [name])
  return <div ref={ref} className="obj" data-obj={name} style={{ '--s': `${size}px`, '--img': `url(${SPRITES[name].src})`, top } as CSSProperties} />
}
