import { useEffect, useRef, useState } from 'react'
import { pageRange, pageWindow, recordInitials, recordTone, type CrudPagination, type CrudRow, type RecordView } from '@erme2/latte'
import type { ProductPageProps } from '../contract'
import type { ProductServices } from '../services'

type Props = ProductPageProps<ProductServices>

export type RecordMode = { type: 'list' } | { type: 'form'; key: string | null; row: CrudRow | null }

export const searchDelay = 400
export const searchMaxLength = 200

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
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Record<string, string>>({})
  const [menu, setMenu] = useState<string | null>(null)
  const { pageSize } = view
  const [data, setData] = useState<
    { status: 'loading' } | { status: 'error' } | { status: 'ready'; rows: CrudRow[]; pagination: CrudPagination }
  >({ status: 'loading' })
  const [confirming, setConfirming] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  // Keys ticked for bulk delete; they belong to the page on screen, so every reload clears them.
  const [selected, setSelected] = useState<string[]>([])
  const [bulkConfirming, setBulkConfirming] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)
  const pageBox = useRef<HTMLInputElement>(null)

  // Search after a short pause in typing; a new query restarts from the first page.
  useEffect(() => {
    const next = draft.trim()
    if (next === query) return
    const timer = setTimeout(() => { setPage(1); setQuery(next) }, searchDelay)
    return () => clearTimeout(timer)
  }, [draft, query])

  const search = (value: string) => {
    const next = value.trim()
    setDraft(value)
    if (next !== query) { setNotice(null); setConfirming(null); setPage(1); setQuery(next) }
  }

  useEffect(() => {
    let current = true
    setData({ status: 'loading' })
    setSelected([])
    setBulkConfirming(false)
    crud.list(table, { page, limit: pageSize, filter, ...(query ? { q: query } : {}), ...(sort ? { sort: sort.name, order: sort.order } : {}) })
      .then(({ rows, pagination }) => { if (current) setData({ status: 'ready', rows, pagination }) })
      .catch(() => { if (current) setData({ status: 'error' }) })
    return () => { current = false }
  }, [crud, table, page, pageSize, sort, query, filter, reload])

  const secondIndex = view.columns.findIndex((column, index) => index > 0 && !column.chip)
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

  // One DELETE per row (Pane has no bulk route); report what failed instead of stopping at the first error.
  async function removeSelected() {
    const keys = selected
    setNotice(null)
    setBulkBusy(true)
    const results = await Promise.allSettled(keys.map((key) => crud.remove(table, key)))
    const failed = results.filter((result) => result.status === 'rejected').length
    setBulkBusy(false)
    setBulkConfirming(false)
    setNotice(failed === 0
      ? `${keys.length} ${keys.length === 1 ? 'record' : 'records'} deleted.`
      : `${keys.length - failed} of ${keys.length} records deleted. Pane could not delete ${failed}. Try again.`)
    setReload((count) => count + 1)
  }

  const total = data.status === 'ready' ? data.pagination.total : null
  const pages = total !== null ? Math.max(1, Math.ceil(total / pageSize)) : null
  const filtered = Object.keys(filter).length > 0
  const canCreate = view.writes.create
  const canUpdate = view.writes.update && view.primaryKey !== null
  const canDelete = view.writes.delete && view.primaryKey !== null
  const hasActions = canUpdate || canDelete
  const canSelect = canDelete
  const noun = view.title.toLowerCase()
  const rows = data.status === 'ready' ? data.rows : []
  const range = pageRange(page, pageSize, rows.length, total)
  const hasNext = pages !== null ? page < pages : rows.length >= pageSize
  const go = (next: number) => { setNotice(null); setConfirming(null); setPage(next) }
  const pageKeys = rows.flatMap((row) => { const key = keyOf(row); return key === null ? [] : [key] })
  const allSelected = pageKeys.length > 0 && pageKeys.every((key) => selected.includes(key))
  const toggle = (key: string) => setSelected((previous) => previous.includes(key) ? previous.filter((item) => item !== key) : [...previous, key])
  useEffect(() => {
    if (pageBox.current) pageBox.current.indeterminate = selected.length > 0 && !allSelected
  }, [selected, allSelected])
  const newRecord = () => onOpen({ type: 'form', key: null, row: null })

  return (
    <>
      <div className="record-toolbar">
        <h2>{view.title}{total !== null ? <span className="record-total">{total}</span> : null}</h2>
        {canCreate ? <button className="button" type="button" onClick={newRecord}>New record</button> : null}
      </div>
      <div className="record-filters">
        {view.filters.map((item, filterIndex) => (
          <label key={item.name} className={filterIndex === 0 ? 'record-filter' : 'record-filter record-optional'}>
            <span className="visually-hidden">Filter by {item.label}</span>
            <select
              value={filter[item.name] ?? ''}
              onChange={(event) => {
                const value = event.target.value
                setNotice(null); setConfirming(null); setPage(1)
                setFilter((previous) => {
                  const next = { ...previous }
                  if (value === '') delete next[item.name]
                  else next[item.name] = value
                  return next
                })
              }}
            >
              <option value="">All {item.label}</option>
              {item.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
        ))}
      <form className="record-search" role="search" onSubmit={(event) => { event.preventDefault(); search(draft) }}>
        <label htmlFor="record-search-input">Search {noun}</label>
        <div className="record-search-field">
          <input
            id="record-search-input"
            type="search"
            value={draft}
            maxLength={searchMaxLength}
            autoComplete="off"
            placeholder={`Search ${noun}`}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Escape' && draft !== '') { event.preventDefault(); search('') } }}
          />
          {draft !== '' ? <button className="button secondary" type="button" onClick={() => { search(''); document.getElementById('record-search-input')?.focus() }}>Clear search</button> : null}
        </div>
      </form>
      </div>
      {notice ? <p role="status">{notice}</p> : null}
      {selected.length > 0 ? (
        <div className="record-bulk" role="region" aria-label="Selected records">
          <span>{selected.length} selected</span>
          {bulkConfirming ? (
            <>
              <span>Delete {selected.length === 1 ? 'this record' : `these ${selected.length} records`}?</span>
              <button className="button danger" type="button" disabled={bulkBusy} onClick={() => { void removeSelected() }}>{bulkBusy ? 'Deleting…' : 'Confirm delete'}</button>
              <button className="button secondary" type="button" disabled={bulkBusy} onClick={() => setBulkConfirming(false)}>Cancel</button>
            </>
          ) : (
            <>
              <button className="button danger" type="button" onClick={() => { setNotice(null); setConfirming(null); setBulkConfirming(true) }}>Delete</button>
              <button className="button secondary" type="button" onClick={() => setSelected([])}>Clear selection</button>
            </>
          )}
        </div>
      ) : null}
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
      {data.status === 'ready' && rows.length === 0 && page === 1 && (query !== '' || filtered) ? (
        <div className="record-state" role="status">
          <h3>No records match your search.</h3>
          <button className="button secondary" type="button" onClick={() => { setFilter({}); search('') }}>Clear search</button>
        </div>
      ) : null}
      {data.status === 'ready' && rows.length === 0 && page === 1 && query === '' && !filtered ? (
        <div className="record-state">
          <h3>No {noun} yet</h3>
          {canCreate ? (
            <>
              <p>Add your first record to get started.</p>
              <button className="button" type="button" onClick={newRecord}>New record</button>
            </>
          ) : null}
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
                  {canSelect ? (
                    <th scope="col" className="record-select record-optional">
                      <input
                        ref={pageBox}
                        type="checkbox"
                        aria-label="Select all records on this page"
                        checked={allSelected}
                        onChange={() => setSelected(allSelected ? [] : pageKeys)}
                      />
                    </th>
                  ) : null}
                  {view.columns.map((column, index) => (
                    <th
                      key={column.name}
                      scope="col"
                      className={column.chip ? 'record-status' : index === 0 ? undefined : index === secondIndex ? 'record-second' : 'record-optional'}
                      aria-sort={sort?.name === column.name ? (sort.order === 'asc' ? 'ascending' : 'descending') : undefined}
                    >
                      {column.sortable ? (
                        <button className="sort-button" type="button" onClick={() => {
                          setPage(1)
                          setSort((previous) => ({ name: column.name, order: previous?.name === column.name && previous.order === 'asc' ? 'desc' : 'asc' }))
                        }}>{column.label}<span className="sort-icon" aria-hidden="true">{sort?.name === column.name ? (sort.order === 'asc' ? '↑' : '↓') : '↕'}</span></button>
                      ) : column.label}
                    </th>
                  ))}
                  {hasActions ? <th scope="col" className="record-optional"><span className="visually-hidden">Actions</span></th> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => {
                  const key = keyOf(row)
                  const open = canUpdate && key !== null ? () => onOpen({ type: 'form', key, row }) : undefined
                  return (
                    <tr key={key ?? index} className={open ? 'record-row' : undefined} onClick={open}>
                      {canSelect ? (
                        <td className="record-select record-optional" onClick={(event) => event.stopPropagation()}>
                          {key !== null ? <input type="checkbox" aria-label={`Select record ${key}`} checked={selected.includes(key)} onChange={() => toggle(key)} /> : null}
                        </td>
                      ) : null}
                      {view.columns.map((column, position) => {
                        const text = cell(row[column.name])
                        const className = column.chip ? 'record-status' : position === 0 ? 'record-first' : position === secondIndex ? 'record-second' : 'record-optional'
                        const content = column.chip && text !== ''
                          ? <span className="chip" data-value={text.toLowerCase()} data-tone={recordTone(column.tones, row[column.name])}>{text}</span>
                          : column.avatar && text !== ''
                            ? <span className="record-avatar-cell"><span className="record-avatar" aria-hidden="true">{recordInitials(text)}</span>{text}</span>
                            : text
                        return (
                          <td key={column.name} className={className}>
                            {/* The first cell is the keyboard route into a record: the Open button sits in a column hidden on phones. */}
                            {open && position === 0
                              ? <button className="record-link" type="button" onClick={(event) => { event.stopPropagation(); open() }}>{content}</button>
                              : content}
                          </td>
                        )
                      })}
                      {hasActions ? (
                        <td className="record-optional" onClick={(event) => event.stopPropagation()}>
                          {key !== null ? (
                            <div className="record-row-actions">
                              {confirming === key ? (
                                <>
                                  <span>Delete this record?</span>
                                  <button className="button danger" type="button" onClick={() => { void remove(key) }}>Confirm delete</button>
                                  <button className="button secondary" type="button" onClick={() => setConfirming(null)}>Cancel</button>
                                </>
                              ) : (
                                <>
                                  {open ? <button className="button secondary" type="button" onClick={open}>Edit</button> : null}
                                  {canDelete ? <button className="button secondary" type="button" aria-haspopup="true" aria-expanded={menu === key} onClick={() => setMenu(menu === key ? null : key)}>More</button> : null}
                                  {canDelete && menu === key ? <button className="button secondary" type="button" onClick={() => { setNotice(null); setMenu(null); setConfirming(key) }}>Delete</button> : null}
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
              Showing {range.from} to {range.to}{total !== null ? ` of ${total}` : ''} entries
            </p>
            <p className="record-page-of">Page {page}{pages !== null ? ` of ${pages}` : ''}</p>
            {page > 1 || hasNext ? (
              <nav className="record-pager" aria-label="Pages">
                <button className="button secondary" type="button" disabled={page <= 1} onClick={() => go(1)}>First</button>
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
                <button className="button secondary" type="button" disabled={!hasNext || pages === null} onClick={() => { if (pages !== null) go(pages) }}>Last</button>
              </nav>
            ) : null}
          </div>
        </>
      ) : null}
    </>
  )
}
