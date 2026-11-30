import { useEffect, useState, type FormEvent } from 'react'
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

  async function submit(event: FormEvent) {
    event.preventDefault()
    const { body, errors: local } = recordFormBody(view.fields, values)
    setErrors(local)
    setFailure(null)
    if (Object.keys(local).length > 0) return
    setBusy(true)
    try {
      if (mode.key === null) await crud.create(table, body)
      else await crud.update(table, mode.key, body)
      onDone()
    } catch (error) {
      if (error instanceof CrudValidationError) {
        setErrors(Object.fromEntries(error.errors.map((item) => [item.field, item.message])))
      } else {
        setFailure('Pane could not save the record. Try again.')
      }
      setBusy(false)
    }
  }

  return (
    <form
      className="record-form"
      onSubmit={(event) => { void submit(event) }}
      noValidate
      aria-label={`${editing ? 'Edit' : 'New'} ${view.title} record`}
    >
      <h3>{editing ? `Edit ${view.title}` : `New ${view.title}`}</h3>
      {view.fields.filter((field) => editing || !field.readOnly).map((field) => {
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
      })}
      {failure ? <p role="alert">{failure}</p> : null}
      <div className="record-actions">
        <button className="button" type="submit" disabled={busy}>{editing ? 'Save changes' : 'Create record'}</button>
        <button className="button secondary" type="button" disabled={busy} onClick={onDone}>Cancel</button>
      </div>
    </form>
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
