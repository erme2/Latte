import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from '../../navigation'
import { createPortal } from 'react-dom'
import {
  buildRecordView,
  CrudValidationError,
  paneErrorStatus,
  type CrudRow,
  recordFieldValue,
  recordFormBody,
  type RecordView,
} from '@erme2/latte'
import type { ProductPageProps } from '../contract'
import type { ProductServices } from '../services'
import { RecordList, type RecordMode } from './RecordList'

type Props = ProductPageProps<ProductServices>

type View = { status: 'loading' } | { status: 'error' } | { status: 'missing' } | { status: 'ready'; view: RecordView }
type Mode = RecordMode
type FormValues = Record<string, string | boolean>

// An edit reads the record and its ETag when it opens, so a save can't overwrite a change made in between.
function EditRecord({ view, table, mode, context, onDone }: {
  view: RecordView
  table: string
  mode: Extract<Mode, { type: 'form' }>
  context: Props['context']
  onDone: () => void
}) {
  const { crud } = context.services
  const [loaded, setLoaded] = useState<
    { status: 'loading' } | { status: 'error' } | { status: 'ready'; row: CrudRow; etag: string }
  >({ status: 'loading' })

  useEffect(() => {
    let current = true
    crud.getVersioned(table, mode.key as string)
      .then((found) => { if (current) setLoaded(found ? { status: 'ready', ...found } : { status: 'error' }) })
      .catch(() => { if (current) setLoaded({ status: 'error' }) })
    return () => { current = false }
  }, [crud, table, mode.key])

  if (loaded.status === 'loading') return <p role="status">Loading the record…</p>
  if (loaded.status === 'error') {
    return (
      <div role="alert">
        <p>Pane could not load the record.</p>
        <button type="button" onClick={onDone}>Back to the list</button>
      </div>
    )
  }
  return <RecordForm view={view} table={table} mode={{ ...mode, row: loaded.row }} etag={loaded.etag} context={context} onDone={onDone} />
}

function RecordForm({ view, table, mode, etag, context, onDone }: {
  view: RecordView
  table: string
  mode: Extract<Mode, { type: 'form' }>
  etag: string | null
  context: Props['context']
  onDone: () => void
}) {
  const { crud } = context.services
  const editing = mode.key !== null
  const canDelete = editing && view.writes.delete
  const [values, setValues] = useState<FormValues>(
    () => Object.fromEntries(view.fields.map((field) => [field.name, recordFieldValue(field, mode.row)])),
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [focusTick, setFocusTick] = useState(0)
  const formRef = useRef<HTMLFormElement>(null)
  const initial = useRef(values)
  const [backSlot, setBackSlot] = useState<HTMLElement | null>(null)
  const dirty = Object.keys(initial.current).some((name) => initial.current[name] !== values[name])

  useEffect(() => { setBackSlot(document.getElementById('topbar-back')) }, [])

  // The first field with an error gets focus after a save attempt.
  useEffect(() => {
    if (focusTick === 0) return
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [focusTick])

  function leave() {
    if (busy) return
    if (dirty) setConfirmLeave(true)
    else onDone()
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const { body, errors: local } = recordFormBody(view.fields, values, mode.key !== null)
    setErrors(local)
    setFailure(null)
    setConfirmLeave(false)
    if (Object.keys(local).length > 0) { setFocusTick((tick) => tick + 1); return }
    setBusy(true)
    try {
      if (mode.key === null || etag === null) await crud.create(table, body)
      else await crud.update(table, mode.key, body, etag)
      onDone()
    } catch (error) {
      if (error instanceof CrudValidationError) {
        setErrors(Object.fromEntries(error.errors.map((item) => [item.field, item.message])))
        setFocusTick((tick) => tick + 1)
      } else if (paneErrorStatus(error) === 412) {
        setFailure('Someone else changed this record. Go back and open it again to see their version, then make your change again.')
      } else {
        setFailure('Pane could not save the record. Try again.')
      }
      setBusy(false)
    }
  }

  const shown = view.fields.filter((field) => editing || !field.readOnly)
  // Sections come from the map's groups; without groups there is one section in map order.
  const sections: { title: string | null; fields: typeof shown }[] = []
  for (const field of shown) {
    const existing = sections.find((section) => section.title === field.group)
    if (existing) existing.fields.push(field)
    else sections.push({ title: field.group, fields: [field] })
  }
  const heading = `${editing ? 'Edit' : 'New'} ${view.title}`
  const first = view.fields.find((field) => !field.readOnly && field.input !== 'checkbox')
  const recordName = mode.row && first ? String(mode.row[first.name] ?? '') : ''

  async function remove() {
    if (mode.key === null) return
    setBusy(true)
    setFailure(null)
    try {
      await crud.remove(table, mode.key)
      onDone()
    } catch {
      setFailure('Pane could not delete the record. Try again.')
      setBusy(false)
      setConfirmDelete(false)
    }
  }

  const renderField = (field: (typeof shown)[number]) => {
    const id = `field-${table}-${field.name}`
    const error = errors[field.name]
    const common = {
      id,
      name: field.name,
      disabled: busy || field.readOnly,
      'aria-invalid': error ? true : undefined,
      'aria-required': field.required ? true : undefined,
      'aria-describedby': error ? `${id}-error` : field.help ? `${id}-help` : undefined,
    }
    const set = (next: string | boolean) => setValues((previous) => ({ ...previous, [field.name]: next }))
    const value = String(values[field.name] ?? '')
    const marker = field.required ? <span className="record-required" aria-hidden="true"> *</span> : null
    const lock = field.readOnly ? <span className="record-lock" role="img" aria-label="Read-only">🔒</span> : null
    let control
    if (field.input === 'checkbox') {
      control = (
        <label className={field.widget === 'toggle' ? 'record-toggle' : undefined} htmlFor={id}>
          <input {...common} type="checkbox" role={field.widget === 'toggle' ? 'switch' : undefined} checked={values[field.name] === true} onChange={(event) => set(event.target.checked)} />
          {' '}{field.label}{marker}{lock}
        </label>
      )
    } else {
      let input
      if (field.widget === 'select') {
        input = (
          <select {...common} value={value} onChange={(event) => set(event.target.value)}>
            {!field.required || value === '' ? <option value="">Select…</option> : null}
            {field.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        )
      } else if (field.widget === 'radio') {
        input = (
          <div
            className="record-radios"
            id={id}
            role="radiogroup"
            tabIndex={-1}
            aria-labelledby={`${id}-label`}
            aria-invalid={common['aria-invalid']}
            aria-required={common['aria-required']}
            aria-describedby={common['aria-describedby']}
          >
            {field.options.map((option) => (
              <label key={option.value} className="record-radio">
                <input type="radio" name={field.name} value={option.value} checked={value === option.value} disabled={busy || field.readOnly} onChange={() => set(option.value)} />
                {' '}{option.label}
              </label>
            ))}
          </div>
        )
      } else if (field.input === 'textarea' || field.input === 'json') {
        input = <textarea {...common} rows={field.input === 'json' ? 6 : 4} value={value} onChange={(event) => set(event.target.value)} />
      } else {
        input = <input {...common} type={field.input} value={value} onChange={(event) => set(event.target.value)} />
      }
      control = (
        <>
          <label id={`${id}-label`} htmlFor={field.widget === 'radio' ? undefined : id}>{field.label}{marker}{lock}</label>
          {input}
        </>
      )
    }
    return (
      <div className="record-field" key={field.name} data-input={field.input} data-width={field.width} data-readonly={field.readOnly ? 'true' : undefined}>
        {control}
        {field.help && !error ? <small id={`${id}-help`}>{field.help}</small> : null}
        {error ? <small className="record-error" id={`${id}-error`} role="alert">{error}</small> : null}
      </div>
    )
  }

  return (
    <>
      {backSlot ? createPortal(
        <button className="back-button" type="button" aria-label={`Back to ${view.title}`} disabled={busy} onClick={leave}>
          <span aria-hidden="true">‹</span>
        </button>,
        backSlot,
      ) : null}
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/dashboard">Home</Link>
        <span aria-hidden="true"> › </span>
        <Link href="/records">All tables</Link>
        <span aria-hidden="true"> › </span>
        <button className="record-link" type="button" disabled={busy} onClick={leave}>{view.title}</button>
        <span aria-hidden="true"> › </span>
        <span aria-current="page">{editing ? recordName || `#${mode.key}` : 'New record'}</span>
      </nav>
      <div className="record-titlebar">
        <h2 className="record-heading">{editing && recordName ? recordName : heading}</h2>
        {editing ? <span className="record-id">Record #{mode.key}</span> : null}
      </div>
      <form
        ref={formRef}
        className="record-form"
        onSubmit={(event) => { void submit(event) }}
        noValidate
        aria-label={`${heading} record`}
      >
        {sections.map((section, index) => {
          const settings = section.title ? view.groups[section.title] : undefined
          return (
            <fieldset className="record-section" data-layout={settings?.layout ?? 'vertical'} key={section.title ?? `section-${index}`} disabled={busy}>
              {section.title ? (
                <div className="record-section-head">
                  <legend>{section.title}</legend>
                  {settings?.description ? <p>{settings.description}</p> : null}
                </div>
              ) : null}
              <div className="record-fields">{section.fields.map(renderField)}</div>
            </fieldset>
          )
        })}
        {failure ? <p className="record-error" role="alert">{failure}</p> : null}
        {confirmLeave ? (
          <div className="record-confirm" role="alertdialog" aria-label="Discard changes">
            <span>Discard your unsaved changes?</span>
            <button className="button danger" type="button" onClick={onDone}>Discard changes</button>
            <button className="button secondary" type="button" onClick={() => setConfirmLeave(false)}>Keep editing</button>
          </div>
        ) : confirmDelete ? (
          <div className="record-confirm" role="alertdialog" aria-label="Delete record">
            <span>Delete this record?</span>
            <button className="button danger" type="button" disabled={busy} onClick={() => { void remove() }}>Confirm delete</button>
            <button className="button secondary" type="button" disabled={busy} onClick={() => setConfirmDelete(false)}>Cancel</button>
          </div>
        ) : (
          <div className="record-actions">
            <button className="button" type="submit" disabled={busy}>{editing ? 'Save changes' : 'Create record'}</button>
            <button className="button secondary" type="button" disabled={busy} onClick={leave}>Cancel</button>
            {canDelete ? <button className="button danger record-delete" type="button" disabled={busy} onClick={() => setConfirmDelete(true)}>Delete</button> : null}
          </div>
        )}
      </form>
    </>
  )
}

export function Records({ context }: Props) {
  const { source = '', table = '' } = context.params
  const [view, setView] = useState<View>({ status: 'loading' })
  const [mode, setMode] = useState<Mode>({ type: 'list' })

  useEffect(() => {
    let current = true
    setView({ status: 'loading' })
    setMode({ type: 'list' })
    context.maps.getTableMap(source, table)
      .then(({ document }) => { if (current) setView({ status: 'ready', view: buildRecordView(document.data.attributes) }) })
      .catch((error: unknown) => {
        const status = (error as { response?: { status?: number } } | null)?.response?.status
        if (current) setView({ status: status === 403 || status === 404 ? 'missing' : 'error' })
      })
    return () => { current = false }
  }, [context.maps, source, table])

  if (view.status === 'loading') return <p aria-live="polite">Loading…</p>
  if (view.status === 'missing') return <h2>This table is not available.</h2>
  if (view.status === 'error') return <p role="alert">Pane could not load this table. Reload the page to try again.</p>

  return (
    <section className="record-page" key={`${source}/${table}`}>
      {mode.type === 'form'
        ? mode.key === null
          ? <RecordForm view={view.view} table={table} mode={mode} etag={null} context={context} onDone={() => setMode({ type: 'list' })} />
          : <EditRecord view={view.view} table={table} mode={mode} context={context} onDone={() => setMode({ type: 'list' })} />
        : <RecordList view={view.view} table={table} context={context} onOpen={setMode} />}
    </section>
  )
}
