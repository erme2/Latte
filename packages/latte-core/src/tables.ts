import { isMapName, mapsRecordPath, type MapTableSummary } from './maps.js'

export type TablesIndexRow = {
  source: string
  table: string
  label: string
  description: string | null
  version: number
  path: string
}

/**
 * The rows of the All tables page, from the tables the caller can see: system maps left out,
 * label from `ui.label` (else the map name), description from `ui.help` (else the map
 * description), sorted by label. A malformed map name gets no row (it has no safe path).
 */
export function buildTablesIndex(tables: readonly MapTableSummary[]): TablesIndexRow[] {
  const rows: TablesIndexRow[] = []

  for (const table of tables) {
    if (table.system || !isMapName(table.source) || !isMapName(table.table)) continue
    const help = typeof table.ui?.help === 'string' ? table.ui.help.trim() : ''
    const label = typeof table.ui?.label === 'string' ? table.ui.label.trim() : ''
    rows.push({
      source: table.source,
      table: table.table,
      label: label || table.table,
      description: help || table.description?.trim() || null,
      version: table.version,
      path: mapsRecordPath(table.source, table.table),
    })
  }

  return rows.sort((left, right) => left.label.localeCompare(right.label) || left.table.localeCompare(right.table))
}

// Rows whose label, name or source contains the search text (case-insensitive) and that match
// the source ('' = every source); a blank search keeps all rows.
export function filterTablesIndex(rows: readonly TablesIndexRow[], search: string, source: string): TablesIndexRow[] {
  const needle = search.trim().toLowerCase()
  return rows.filter((row) => {
    if (source !== '' && row.source !== source) return false
    return needle === '' || [row.label, row.source + '/' + row.table].join(' ').toLowerCase().includes(needle)
  })
}
