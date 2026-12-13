import { useEffect, useMemo, useState } from 'react'
import { buildTablesIndex, filterTablesIndex, type TablesIndexRow } from '@erme2/latte'
import type { ProductPageProps } from '../contract'
import type { ProductServices } from '../services'

type Props = ProductPageProps<ProductServices>

type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready'; rows: TablesIndexRow[] }
// A count Pane refuses (or fails to give) shows a dash; it never fails the page.
type Count = number | 'loading' | null

const rowKey = (row: TablesIndexRow) => `${row.source}/${row.table}`

export function TablesIndex({ context }: Props) {
  const { crud } = context.services
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [counts, setCounts] = useState<Record<string, Count>>({})
  const [search, setSearch] = useState('')
  const [source, setSource] = useState('')

  useEffect(() => {
    let current = true
    context.maps.getMaps()
      .then(({ document }) => {
        if (!current) return
        const rows = buildTablesIndex(document.data.attributes.tables)
        setLoad({ status: 'ready', rows })
        for (const row of rows) {
          // One row is enough for a count: Pane sends the total with the page.
          crud.list(row.table, { limit: 1 })
            .then(({ pagination }) => { if (current) setCounts((previous) => ({ ...previous, [rowKey(row)]: pagination.total })) })
            .catch(() => { if (current) setCounts((previous) => ({ ...previous, [rowKey(row)]: null })) })
        }
      })
      .catch(() => { if (current) setLoad({ status: 'error' }) })
    return () => { current = false }
  }, [context.maps, crud])

  const all = useMemo(() => (load.status === 'ready' ? load.rows : []), [load])
  const sources = useMemo(() => [...new Set(all.map((row) => row.source))].sort(), [all])
  const shown = useMemo(() => filterTablesIndex(all, search, source), [all, search, source])
  const countText = (row: TablesIndexRow) => {
    const count = counts[rowKey(row)] ?? 'loading'
    if (count === 'loading') return '…'
    return count === null ? '–' : count.toLocaleString('en')
  }

  return (
    <section className="record-page tables-index">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <a href="/dashboard">Home</a>
        <span aria-hidden="true"> › </span>
        <span aria-current="page">All tables</span>
      </nav>
      <div className="record-toolbar">
        <h2>All tables{load.status === 'ready' ? <span className="tables-badge">{all.length} mapped</span> : null}</h2>
        {load.status === 'ready' && all.length > 0 ? (
          <div className="tables-filters">
            <select aria-label="Source" value={source} onChange={(event) => setSource(event.target.value)}>
              <option value="">All sources</option>
              {sources.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
            <input
              type="search"
              aria-label="Search tables"
              placeholder="Search tables"
              value={search}
              maxLength={200}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        ) : null}
      </div>
      {load.status === 'loading' ? <p aria-live="polite">Loading…</p> : null}
      {load.status === 'error' ? (
        <p role="alert">Pane could not load the tables. Reload the page to try again.</p>
      ) : null}
      {load.status === 'ready' && all.length === 0 ? <p>No tables are mapped yet</p> : null}
      {load.status === 'ready' && all.length > 0 && shown.length === 0 ? <p>No table matches your search.</p> : null}
      {shown.length > 0 ? (
        <>
          <table className="tables-table">
            <thead>
              <tr>
                <th scope="col">Table</th>
                <th scope="col">Description</th>
                <th scope="col">Source</th>
                <th scope="col">Records</th>
                <th scope="col">Map</th>
                <th scope="col"><span className="visually-hidden">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={rowKey(row)}>
                  <td>
                    <strong>{row.label}</strong>
                    <small>{row.source}/{row.table}</small>
                  </td>
                  <td>{row.description}</td>
                  <td><span className="tables-pill">{row.source}</span></td>
                  <td>{countText(row)}</td>
                  <td>v{row.version}</td>
                  <td><a className="button secondary" href={row.path}>Open <span aria-hidden="true">›</span></a></td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="tables-list">
            {shown.map((row) => (
              <li key={rowKey(row)}>
                <a href={row.path}>
                  <strong>{row.label}</strong>
                  <small>{countText(row)} records · {row.source}/{row.table}</small>
                  <span aria-hidden="true">›</span>
                </a>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  )
}
