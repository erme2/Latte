import { useEffect, useState } from 'react'
import { pageRange, pageWindow, type CrudPagination, type CrudRow, type RecordView } from '@erme2/latte'
import type { ProductPageProps } from '../contract'
import type { ProductServices } from '../services'

type Props = ProductPageProps<ProductServices>

export type RecordMode = { type: 'list' } | { type: 'form'; key: string | null; row: CrudRow | null }

export const pageSize = 25

function cell(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

export function RecordList({ view, table, context, onOpen }: {
  view: RecordView
  table: string
  context: Props['context']
  onOpen: (mode: RecordMode) => void
}) {
  const { crud } = context.services
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState(view.sort)
  const [data, setData] = useState<
    { status: 'loading' } | { status: 'error' } | { status: 'ready'; rows: CrudRow[]; pagination: CrudPagination }
  >({ status: 'loading' })
  const [confirming, setConfirming] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let current = true
    setData({ status: 'loading' })
    crud.list(table, { page, limit: pageSize, ...(sort ? { sort: sort.name, order: sort.order } : {}) })
      .then(({ rows, pagination }) => { if (current) setData({ status: 'ready', rows, pagination }) })
      .catch(() => { if (current) setData({ status: 'error' }) })
    return () => { current = false }
  }, [crud, table, page, sort, reload])

  const keyOf = (row: CrudRow) => (view.primaryKey === null ? null : String(row[view.primaryKey] ?? ''))

  async function remove(key: string) {
    setNotice(null)
    try {
      await crud.remove(table, key)
      setNotice('Record deleted.')
      setReload((count) => count + 1)
    } catch {
      setNotice('Pane could not delete the record. Try again.')
    }
    setConfirming(null)
  }

  const total = data.status === 'ready' ? data.pagination.total : null
  const pages = total !== null ? Math.max(1, Math.ceil(total / pageSize)) : null
  const canEdit = view.primaryKey !== null
  const noun = view.title.toLowerCase()
  const rows = data.status === 'ready' ? data.rows : []
  const range = pageRange(page, pageSize, rows.length, total)
  const hasNext = pages !== null ? page < pages : rows.length >= pageSize
  const go = (next: number) => { setNotice(null); setConfirming(null); setPage(next) }
  const newRecord = () => onOpen({ type: 'form', key: null, row: null })

  return (
    <>
      <div className="record-toolbar">
        <h2>{view.title}</h2>
        <button className="button" type="button" onClick={newRecord}>New record</button>
      </div>
      {notice ? <p role="status">{notice}</p> : null}
      {data.status === 'loading' ? (
        <div className="record-skeleton" role="status" aria-label="Loading records">
          <span /><span /><span />
        </div>
      ) : null}
      {data.status === 'error' ? (
        <div className="record-state record-state-error" role="alert">
          <span>Could not load {noun}. Try again.</span>
          <button className="button secondary" type="button" onClick={() => setReload((count) => count + 1)}>Try again</button>
        </div>
      ) : null}
      {data.status === 'ready' && rows.length === 0 && page === 1 ? (
        <div className="record-state">
          <h3>No {noun} yet</h3>
          <p>Add your first record to get started.</p>
          <button className="button" type="button" onClick={newRecord}>New record</button>
        </div>
      ) : null}
      {data.status === 'ready' && rows.length === 0 && page > 1 ? (
        <div className="record-state">
          <h3>No more {noun}</h3>
          <button className="button secondary" type="button" onClick={() => go(1)}>Back to the first page</button>
        </div>
      ) : null}
      {rows.length > 0 ? (
        <>
          <div className="record-table">
            <table aria-label={`${view.title} records`}>
              <thead>
                <tr>
                  {view.columns.map((column, index) => (
                    <th
                      key={column.name}
                      scope="col"
                      className={column.chip || index === 0 ? undefined : 'record-optional'}
                      aria-sort={sort?.name === column.name ? (sort.order === 'asc' ? 'ascending' : 'descending') : undefined}
                    >
                      {column.sortable ? (
                        <button className="sort-button" type="button" onClick={() => {
                          setPage(1)
                          setSort((previous) => ({ name: column.name, order: previous?.name === column.name && previous.order === 'asc' ? 'desc' : 'asc' }))
                        }}>{column.label}</button>
                      ) : column.label}
                    </th>
                  ))}
                  {canEdit ? <th scope="col" className="record-optional"><span className="visually-hidden">Actions</span></th> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => {
                  const key = keyOf(row)
                  const open = canEdit && key !== null ? () => onOpen({ type: 'form', key, row }) : undefined
                  return (
                    <tr key={key ?? index} className={open ? 'record-row' : undefined} onClick={open}>
                      {view.columns.map((column, position) => {
                        const text = cell(row[column.name])
                        const className = column.chip ? undefined : position === 0 ? 'record-first' : 'record-optional'
                        const content = column.chip && text !== '' ? <span className="chip" data-value={text.toLowerCase()}>{text}</span> : text
                        return (
                          <td key={column.name} className={className}>
                            {/* The first cell is the keyboard route into a record: the Open button sits in a column hidden on phones. */}
                            {open && position === 0
                              ? <button className="record-link" type="button" onClick={(event) => { event.stopPropagation(); open() }}>{content}</button>
                              : content}
                          </td>
                        )
                      })}
                      {canEdit ? (
                        <td className="record-optional" onClick={(event) => event.stopPropagation()}>
                          {open && key !== null ? (
                            <div className="record-row-actions">
                              {confirming === key ? (
                                <>
                                  <span>Delete this record?</span>
                                  <button className="button danger" type="button" onClick={() => { void remove(key) }}>Confirm delete</button>
                                  <button className="button secondary" type="button" onClick={() => setConfirming(null)}>Cancel</button>
                                </>
                              ) : (
                                <>
                                  <button className="button secondary" type="button" onClick={open}>Open</button>
                                  <button className="button secondary" type="button" onClick={() => { setNotice(null); setConfirming(key) }}>Delete</button>
                                </>
                              )}
                            </div>
                          ) : null}
                        </td>
                      ) : null}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="record-footer">
            <p className="record-showing">
              Showing {range.from}–{range.to}{total !== null ? ` of ${total}` : ''} {noun}
            </p>
            <p className="record-page-of">Page {page}{pages !== null ? ` of ${pages}` : ''}</p>
            {page > 1 || hasNext ? (
              <nav className="record-pager" aria-label="Pages">
                <button className="button secondary" type="button" disabled={page <= 1} onClick={() => go(page - 1)}>Previous</button>
                {pages !== null ? (
                  <ol className="record-pages">
                    {pageWindow(page, pages).map((item, index) => item === 'gap'
                      ? <li key={`gap-${index}`} aria-hidden="true">…</li>
                      : (
                        <li key={item}>
                          <button
                            className="page-button"
                            type="button"
                            aria-label={`Page ${item}`}
                            aria-current={item === page ? 'page' : undefined}
                            onClick={() => go(item)}
                          >{item}</button>
                        </li>
                      ))}
                  </ol>
                ) : null}
                <button className="button secondary" type="button" disabled={!hasNext} onClick={() => go(page + 1)}>Next</button>
              </nav>
            ) : null}
          </div>
        </>
      ) : null}
    </>
  )
}
