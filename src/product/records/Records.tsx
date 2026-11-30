import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  buildRecordView,
  CrudValidationError,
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

function RecordForm({ view, table, mode, context, onDone }: {
  view: RecordView
  table: string
  mode: Extract<Mode, { type: 'form' }>
  context: Props['context']
  onDone: () => void
}) {
  const { crud } = context.services
  const editing = mode.key !== null
  const [values, setValues] = useState<FormValues>(
    () => Object.fromEntries(view.fields.map((field) => [field.name, recordFieldValue(field, mode.row)])),
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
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
    const { body, errors: local } = recordFormBody(view.fields, values)
    setErrors(local)
    setFailure(null)
    setConfirmLeave(false)
    if (Object.keys(local).length > 0) { setFocusTick((tick) => tick + 1); return }
    setBusy(true)
    try {
      if (mode.key === null) await crud.create(table, body)
      else await crud.update(table, mode.key, body)
      onDone()
    } catch (error) {
      if (error instanceof CrudValidationError) {
        setErrors(Object.fromEntries(error.errors.map((item) => [item.field, item.message])))
        setFocusTick((tick) => tick + 1)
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

  const renderField = (field: (typeof shown)[number]) => {
    const id = `field-${table}-${field.name}`
    const error = errors[field.name]
    const common = {
      id,
      name: field.name,
      disabled: busy || field.readOnly,
      'aria-invalid': error ? true : undefined,
      'aria-describedby': error ? `${id}-error` : field.help ? `${id}-help` : undefined,
    }
    const set = (value: string | boolean) => setValues((previous) => ({ ...previous, [field.name]: value }))
    return (
      <div className="record-field" key={field.name} data-input={field.input}>
        {field.input === 'checkbox' ? (
          <label htmlFor={id}>
            <input {...common} type="checkbox" checked={values[field.name] === true} onChange={(event) => set(event.target.checked)} />
            {' '}{field.label}
          </label>
        ) : (
          <>
            <label htmlFor={id}>{field.label}</label>
            {field.input === 'textarea' || field.input === 'json' ? (
              <textarea {...common} rows={field.input === 'json' ? 6 : 4} value={String(values[field.name] ?? '')} onChange={(event) => set(event.target.value)} />
            ) : (
              <input {...common} type={field.input} value={String(values[field.name] ?? '')} onChange={(event) => set(event.target.value)} />
            )}
          </>
        )}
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
      <h2 className="record-heading">{heading}</h2>
      <form
        ref={formRef}
        className="record-form"
        onSubmit={(event) => { void submit(event) }}
        noValidate
        aria-label={`${heading} record`}
      >
        {sections.map((section, index) => (
          <fieldset className="record-section" key={section.title ?? `section-${index}`} disabled={busy}>
            {section.title ? <legend>{section.title}</legend> : null}
            {section.fields.map(renderField)}
          </fieldset>
        ))}
        {failure ? <p className="record-error" role="alert">{failure}</p> : null}
        {confirmLeave ? (
          <div className="record-confirm" role="alertdialog" aria-label="Discard changes">
            <span>Discard your unsaved changes?</span>
            <button className="button danger" type="button" onClick={onDone}>Discard changes</button>
            <button className="button secondary" type="button" onClick={() => setConfirmLeave(false)}>Keep editing</button>
          </div>
        ) : (
          <div className="record-actions">
            <button className="button" type="submit" disabled={busy}>{editing ? 'Save changes' : 'Create record'}</button>
            <button className="button secondary" type="button" disabled={busy} onClick={leave}>Cancel</button>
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
        ? <RecordForm view={view.view} table={table} mode={mode} context={context} onDone={() => setMode({ type: 'list' })} />
        : <RecordList view={view.view} table={table} context={context} onOpen={setMode} />}
    </section>
  )
}
