import { useEffect, useState } from 'react'
import { espnIdForPlayerName } from '../domain/knownAthletes'
import { athleteFromSearch, playerHeadshotUrl, teamLogoUrl, teamMentioned, teamsInGame, type SearchHit } from '../domain/marks'

const lookupCache = new Map<string, string | null>()

function useAthleteId(name: string | null, team: string | null, storedId: string | null): string | null {
  const catalogId = storedId || (name ? espnIdForPlayerName(name, team) : null)
  const [found, setFound] = useState<string | null>(catalogId)

  useEffect(() => {
    if (!name || catalogId) {
      setFound(catalogId)
      return
    }
    const key = `${name.trim().toLowerCase()}|${(team ?? '').trim().toUpperCase()}`
    const cached = lookupCache.get(key)
    if (cached !== undefined) {
      setFound(cached)
      return
    }
    const controller = new AbortController()
    const url = new URL('https://site.web.api.espn.com/apis/common/v3/search')
    url.searchParams.set('query', name)
    url.searchParams.set('limit', '5')
    url.searchParams.set('type', 'player')
    fetch(url, { signal: controller.signal })
      .then((response) => response.json())
      .then((body: { items?: SearchHit[] }) => {
        const id = athleteFromSearch(body.items ?? [], name, team)
        lookupCache.set(key, id)
        setFound(id)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        lookupCache.set(key, null)
        setFound(null)
      })
    return () => controller.abort()
  }, [name, team, catalogId])

  return found
}

export function Mark({
  kind,
  name,
  team,
  athleteId,
  game,
}: {
  kind: 'player' | 'team' | 'total'
  name?: string | null
  team?: string | null
  athleteId?: string | null
  game?: string | null
}) {
  const playerId = useAthleteId(kind === 'player' ? (name ?? null) : null, team ?? null, kind === 'player' ? (athleteId ?? null) : null)
  const [headshotFailed, setHeadshotFailed] = useState(false)
  const [logoFailed, setLogoFailed] = useState(false)

  useEffect(() => {
    setHeadshotFailed(false)
    setLogoFailed(false)
  }, [playerId, team, kind, game])

  if (kind === 'total') {
    const teams = teamsInGame(game ?? null)
    if (teams.length === 0) return null
    return (
      <span className="marks">
        {teams.map((abbr) => (
          <img key={abbr} className="mark" alt="" src={teamLogoUrl(abbr) ?? undefined} />
        ))}
      </span>
    )
  }

  const logoTeam = team || (kind === 'player' ? teamMentioned(name) : null)
  const headshot = kind === 'player' && playerId && !headshotFailed ? playerHeadshotUrl(playerId) : null
  const logo = logoTeam && !logoFailed ? teamLogoUrl(logoTeam) : null
  const src = headshot || logo
  if (!src) return null
  return (
    <img
      className={headshot ? 'mark is-player' : 'mark'}
      alt=""
      src={src}
      onError={() => {
        if (headshot) setHeadshotFailed(true)
        else setLogoFailed(true)
      }}
    />
  )
}
