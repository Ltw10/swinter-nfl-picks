const SUFFIX = /\s+(jr|sr|ii|iii|iv|v)$/

export function normName(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

export function namesMatch(left: string, right: string): boolean {
  const a = normName(left)
  const b = normName(right)
  return Boolean(a && b && a === b)
}

function bareName(value: string): string {
  return normName(value).replace(SUFFIX, '')
}

/** Same name after dropping a Jr, Sr, or roman-numeral suffix. */
export function namesFuzzyMatch(left: string, right: string): boolean {
  const a = bareName(left)
  const b = bareName(right)
  return Boolean(a && b && a === b)
}

function editDistance(left: string, right: string): number {
  const rows = left.length + 1
  const cols = right.length + 1
  const grid = Array.from({ length: rows }, () => Array<number>(cols).fill(0))
  for (let i = 0; i < rows; i++) grid[i][0] = i
  for (let j = 0; j < cols; j++) grid[0][j] = j
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1
      grid[i][j] = Math.min(grid[i - 1][j] + 1, grid[i][j - 1] + 1, grid[i - 1][j - 1] + cost)
    }
  }
  return grid[left.length][right.length]
}

function closeEnough(left: string, right: string): boolean {
  const a = bareName(left)
  const b = bareName(right)
  if (!a || !b) return false
  const limit = Math.min(a.length, b.length) >= 10 ? 2 : 1
  return editDistance(a, b) <= limit
}

/** Exact name first, then a suffix-insensitive match, then one close spelling. */
export function pickNamed<T>(rows: T[], name: string, label: (row: T) => string): T[] {
  const exact = rows.filter((row) => namesMatch(name, label(row)))
  if (exact.length > 0) return exact
  const fuzzy = rows.filter((row) => namesFuzzyMatch(name, label(row)))
  if (fuzzy.length > 0) return fuzzy
  const close = rows.filter((row) => closeEnough(name, label(row)))
  return close.length === 1 ? close : []
}
