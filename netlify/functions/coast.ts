// GET /api/coast?cell=51.5_-0.5: OpenStreetMap's coastlines and borders in a cell, as sync stored them for the run
// map close in (lib/coast). A cell sync hasn't fetched is a 404, and the map keeps its own lines there.
import { cellBounds } from '../../src/lib/coast'
import { failure, json, refuse } from '../lib/http'
import type { StoredCoast } from '../lib/coast'
import { blobs } from '../lib/kv'

export default async (req: Request) => {
  const no = refuse(req)
  if (no) return no
  const cell = new URL(req.url).searchParams.get('cell') ?? ''
  if (!cellBounds(cell)) return json({ error: 'No such cell.' }, 400)
  try {
    const coast = await blobs().get<StoredCoast>(`coast/${cell}`)
    if (!coast) return json({ error: 'Not fetched yet.' }, 404)
    // a cell doesn't change once it's fetched, so the phone keeps it a week; private, so nothing between keeps a copy
    return new Response(coast.text, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'private, max-age=604800' } })
  } catch (e) {
    return failure(e)
  }
}
