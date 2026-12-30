import { useMemo } from 'react'
import { FigStill } from '../../components/light/Fig'
import { Row } from '../../components/ui/bits'
import type { Kit } from '../../data/types'
import { POSITIONS, type PlayerCard } from '../../lib/football'
import { kitOf } from '../../lib/kit'

/** The player on the Football tab: him standing in his kit, his position and his overall, opening his page. */
export function PlayerRow({ card, kit }: { card: PlayerCard; kit?: Kit }) {
  const worn = useMemo(() => kitOf(kit), [kit])
  return (
    <Row
      to="/football/player"
      lead={<FigStill kit={worn} />}
      title="Player card"
      sub={POSITIONS.find((p) => p.key === card.position)?.label}
      value={card.overall}
      valueClass="gold"
    />
  )
}
