export type PageItem = number | 'gap'

/**
 * The numbered page buttons of a list: the first and last page, the current page and one on each
 * side, with a `gap` where pages are left out (`1 2 3 gap 9`). Short lists show every page.
 */
export function pageWindow(page: number, pages: number): PageItem[] {
  const last = Math.max(1, Math.floor(pages))
  const current = Math.min(Math.max(1, Math.floor(page)), last)
  const wanted = new Set([1, last, current - 1, current, current + 1])
  // A single missing page is shown as the page, not as a gap.
  if (wanted.has(1) && wanted.has(3) && !wanted.has(2)) wanted.add(2)
  if (wanted.has(last) && wanted.has(last - 2) && !wanted.has(last - 1)) wanted.add(last - 1)
  const numbers = [...wanted].filter((number) => number >= 1 && number <= last).sort((a, b) => a - b)
  return numbers.flatMap((number, index): PageItem[] =>
    index > 0 && number - (numbers[index - 1] as number) > 1 ? ['gap', number] : [number])
}

/** "1–25" for page 1 of 25 rows per page, clamped to the total when Pane gave one. */
export function pageRange(page: number, limit: number, rows: number, total: number | null): { from: number; to: number } {
  if (rows <= 0) return { from: 0, to: 0 }
  const from = (page - 1) * limit + 1
  const to = from + rows - 1
  return { from, to: total === null ? to : Math.min(to, Math.max(total, from)) }
}
