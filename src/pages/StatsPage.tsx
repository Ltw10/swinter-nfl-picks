import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import csvText from '../../Swinter Picks Pool 2026 - Sheet1.csv?raw'
import { loadLegActuals, loadSeasonStats } from '../db'
import { formatUsd, potCents } from '../domain/money'
import { furthestMisses, gooseEggs, tallyPlayers, topBy, type PlayerTally, type SeasonProduction } from '../domain/playerStats'
import { buildPotSeries } from '../domain/potChart'
import { usePool } from '../store'

const width = 1000
const height = 460
const padLeft = 72
const padRight = 28
const padTop = 24
const padBottom = 112

function axisTicks(minCents: number, maxCents: number): number[] {
  const min = minCents / 100
  const max = maxCents / 100
  const span = Math.max(max - min, 1)
  const rough = span / 4
  const pow = 10 ** Math.floor(Math.log10(rough))
  const err = rough / pow
  const step = err >= 7.5 ? 10 * pow : err >= 3 ? 5 * pow : err >= 1.5 ? 2 * pow : pow
  const ticks: number[] = []
  for (let value = Math.ceil(min / step) * step; value <= max + step * 0.01; value += step) {
    ticks.push(Math.round(value * 100))
  }
  return ticks.length > 0 ? ticks : [minCents, maxCents]
}

function axisMoney(cents: number): string {
  if (cents % 100 === 0) return `$${cents / 100}`
  return formatUsd(cents)
}

export function StatsPage() {
  const { state } = usePool()
  const pot = potCents(state.ledger)
  const points = buildPotSeries(state, csvText)
  const oneLegWeeks = points.filter((point) => point.oneLeg).map((point) => point.label)
  const [hover, setHover] = useState<number | null>(null)
  const chartScroll = useRef<HTMLDivElement>(null)
  const tallies = useMemo(() => tallyPlayers(state.picks), [state.picks])
  const mostBet = topBy(tallies, 'bets')
  const mostWon = topBy(tallies, 'hits')
  const mostLost = topBy(tallies, 'misses')
  const seasonYear = Number(state.settings.seasonName) || 2026
  const [production, setProduction] = useState<Record<string, SeasonProduction>>({})
  const [actuals, setActuals] = useState<Record<string, number>>({})
  const [statsState, setStatsState] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading')

  useEffect(() => {
    let cancelled = false
    setStatsState('loading')
    void (async () => {
      try {
        const [season, legs] = await Promise.all([loadSeasonStats(seasonYear), loadLegActuals()])
        if (cancelled) return
        setProduction(season.production)
        setActuals(legs)
        setStatsState(Object.keys(season.production).length === 0 && Object.keys(legs).length === 0 ? 'empty' : 'ready')
      } catch {
        if (!cancelled) setStatsState('error')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [seasonYear])

  const obscure = useMemo(() => {
    const ranked = tallies
      .flatMap((row) => {
        const season = row.athleteId ? production[row.athleteId] : undefined
        return season ? [{ ...row, ...season }] : []
      })
      .sort((a, b) => a.yardsPerGame - b.yardsPerGame || a.name.localeCompare(b.name))
    return ranked.slice(0, 3)
  }, [tallies, production])

  const farMisses = useMemo(() => furthestMisses(state.picks, state.weeks, actuals), [state.picks, state.weeks, actuals])
  const eggs = useMemo(() => gooseEggs(state.picks, state.weeks, actuals), [state.picks, state.weeks, actuals])

  useLayoutEffect(() => {
    const node = chartScroll.current
    if (!node) return
    node.scrollLeft = node.scrollWidth - node.clientWidth
  }, [points.length])

  const values = points.flatMap((point) => [point.potCents, point.altCents])
  const low = Math.min(...values)
  const high = Math.max(...values)
  const pad = Math.max(Math.round((high - low) * 0.08), 400)
  const min = low - pad
  const max = high + pad
  const span = Math.max(max - min, 1)
  const plotWidth = width - padLeft - padRight
  const plotHeight = height - padTop - padBottom
  const xAt = (index: number) => padLeft + (points.length === 1 ? plotWidth / 2 : (index / (points.length - 1)) * plotWidth)
  const yAt = (cents: number) => padTop + (1 - (cents - min) / span) * plotHeight
  const ticks = axisTicks(min, max)
  const line = (key: 'potCents' | 'altCents') => points.map((point, index) => `${xAt(index)},${yAt(point[key])}`).join(' ')
  const active = hover == null ? null : points[hover]

  function move(event: React.PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - rect.left) / rect.width) * width
    let nearest = 0
    let best = Number.POSITIVE_INFINITY
    points.forEach((_, index) => {
      const distance = Math.abs(xAt(index) - x)
      if (distance < best) {
        best = distance
        nearest = index
      }
    })
    setHover(nearest)
  }

  return (
    <>
      <h1>Stats</h1>
      <p className="lede">The pot is {formatUsd(pot)}. The solid line is the pot after each week. The dotted line is where it would be if a one-miss loss had won that bet.</p>
      {points.length > 1 ? (
        <section className="chart-card">
          <div className="chart-legend">
            <span>
              <i className="chart-swatch" /> Pot
            </span>
            <span>
              <i className="chart-swatch alt" /> If that bet had hit
            </span>
          </div>
          <p className="tiny">
            {oneLegWeeks.length > 0 ? `Lost by one leg: ${oneLegWeeks.join(', ')}. ` : ''}
            The sheet did not record the parlay price, so those weeks put the stake back and leave out the $5. A week with saved parlay odds uses that payout.
          </p>
          <div className="chart-scroll" ref={chartScroll}>
            <div className="chart-frame">
              <svg
                className="chart-svg"
                viewBox={`0 0 ${width} ${height}`}
                role="img"
                aria-label="Pot after each week"
                onPointerMove={move}
                onPointerLeave={() => setHover(null)}
              >
                {ticks.map((tick) => (
                  <g key={tick}>
                    <line x1={padLeft} x2={width - padRight} y1={yAt(tick)} y2={yAt(tick)} className="chart-grid" />
                    <text x={padLeft - 10} y={yAt(tick) + 4} className="chart-label" textAnchor="end">
                      {axisMoney(tick)}
                    </text>
                  </g>
                ))}
                {active && hover != null && (
                  <line x1={xAt(hover)} x2={xAt(hover)} y1={padTop} y2={height - padBottom} className="chart-guide" />
                )}
                <polyline points={line('altCents')} className="chart-line alt" />
                <polyline points={line('potCents')} className="chart-line" />
                {points.map((point, index) => (
                  <g key={point.label}>
                    <text x={xAt(index)} y={height - padBottom + 18} className="chart-label" textAnchor="end" transform={`rotate(-45 ${xAt(index)} ${height - padBottom + 18})`}>
                      {point.label}
                    </text>
                    <circle cx={xAt(index)} cy={yAt(point.altCents)} r={hover === index ? 6 : point.oneLeg ? 5 : 0} className="chart-dot alt" />
                    <circle cx={xAt(index)} cy={yAt(point.potCents)} r={hover === index ? 6 : 3.5} className="chart-dot" />
                  </g>
                ))}
              </svg>
              {active && hover != null && (
                <div
                  className="chart-tip"
                  style={{
                    left: `clamp(8px, ${(xAt(hover) / width) * 100}%, calc(100% - 220px))`,
                    top: `${(yAt(Math.max(active.potCents, active.altCents)) / height) * 100}%`,
                  }}
                >
                  <strong>{active.label}</strong>
                  <div>Pot {formatUsd(active.potCents)}</div>
                  {active.altCents !== active.potCents && <div>If that bet had hit {formatUsd(active.altCents)}</div>}
                  {active.oneLeg && <div>Lost by one leg</div>}
                </div>
              )}
            </div>
          </div>
        </section>
      ) : (
        <p className="note">The pot chart starts after the first settled week.</p>
      )}
      <div className="stat-lists">
        <PlayerList title="Most bet on" rows={mostBet} detail={(row) => `${row.bets} ${row.bets === 1 ? 'bet' : 'bets'}`} />
        <PlayerList title="Won the most for us" rows={mostWon} detail={(row) => `${row.hits} ${row.hits === 1 ? 'hit' : 'hits'}`} />
        <PlayerList title="Lost the most for us" rows={mostLost} detail={(row) => `${row.misses} ${row.misses === 1 ? 'miss' : 'misses'}`} />
        <section className="card">
          <h2>Most obscure</h2>
          <p className="tiny">Players we bet on with the fewest passing, rushing, and receiving yards per game this season.</p>
          {statsState === 'loading' && <p className="tiny">Loading saved stats…</p>}
          {statsState === 'error' && <p className="note">Saved stats did not load.</p>}
          {statsState === 'empty' && <p className="tiny">Stats have not been refreshed yet. An admin can refresh them on Settings.</p>}
          {statsState === 'ready' && obscure.length === 0 && <p className="tiny">No season stats for the players we bet on.</p>}
          {statsState === 'ready' && obscure.length > 0 && (
            <ol className="stat-rank">
              {obscure.map((row) => (
                <li key={row.key}>
                  <span>{row.name}</span>
                  <span className="tiny">{row.yardsPerGame.toFixed(1)} yards a game</span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section className="card">
          <h2>Furthest off</h2>
          <p className="tiny">Missed yard and reception legs that finished furthest from the line.</p>
          {statsState === 'loading' && <p className="tiny">Loading saved stats…</p>}
          {statsState === 'error' && <p className="note">Saved stats did not load.</p>}
          {statsState === 'empty' && <p className="tiny">Stats have not been refreshed yet. An admin can refresh them on Settings.</p>}
          {statsState === 'ready' && farMisses.length === 0 && <p className="tiny">No missed legs with a box-score number yet.</p>}
          {statsState === 'ready' && farMisses.length > 0 && (
            <ol className="stat-rank">
              {farMisses.map((row) => (
                <li key={row.pickId}>
                  <span>
                    {row.name}
                    <span className="tiny"> · {row.weekLabel}</span>
                  </span>
                  <span className="tiny">
                    {formatStat(row.actual)} of {formatStat(row.line)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section className="card">
          <h2>Goose eggs</h2>
          <p className="tiny">Yard bets where the player finished with 0.</p>
          {statsState === 'loading' && <p className="tiny">Loading saved stats…</p>}
          {statsState === 'error' && <p className="note">Saved stats did not load.</p>}
          {statsState === 'empty' && <p className="tiny">Stats have not been refreshed yet. An admin can refresh them on Settings.</p>}
          {statsState === 'ready' && eggs.length === 0 && <p className="tiny">No goose eggs yet.</p>}
          {statsState === 'ready' && eggs.length > 0 && (
            <ol className="stat-rank">
              {eggs.map((row) => (
                <li key={row.pickId}>
                  <span>
                    {row.name}
                    <span className="tiny"> · {row.weekLabel}</span>
                  </span>
                  <span className="tiny">0 {row.statLabel}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </>
  )
}

function formatStat(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
}

function PlayerList({
  title,
  rows,
  detail,
}: {
  title: string
  rows: PlayerTally[]
  detail: (row: PlayerTally) => string
}) {
  return (
    <section className="card">
      <h2>{title}</h2>
      {rows.length === 0 ? (
        <p className="tiny">No graded player bets yet.</p>
      ) : (
        <ol className="stat-rank">
          {rows.map((row) => (
            <li key={row.key}>
              <span>{row.name}</span>
              <span className="tiny">{detail(row)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

