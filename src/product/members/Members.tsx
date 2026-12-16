import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { canResendInvitation, paneErrorCode, resendNotice, type InvitationKind, type InvitationResource } from '@erme2/latte'
import type { ProductPageProps } from '../contract'
import type { ProductServices } from '../services'

type Props = ProductPageProps<ProductServices>

const kindLabels: Record<InvitationKind, string> = { admin: 'administrator', user: 'user' }

type Row = { invitation: InvitationResource; kind: InvitationKind; etag?: string }

function failureMessage(error: unknown): string {
  switch (paneErrorCode(error)) {
    case 'operation_conflict': return 'That email already belongs to an active member.'
    case 'validation_failed': return 'Enter a valid email address.'
    case 'rate_limited': return 'Too many invitations. Try again in a moment.'
    default: return 'Pane could not complete the request. Try again.'
  }
}

function resendFailureMessage(error: unknown): string {
  return paneErrorCode(error) === 'operation_conflict'
    ? 'Only a pending invitation can be resent. Reload the list.'
    : failureMessage(error)
}

export function Members({ context }: Props) {
  const { invitations } = context.services
  const [kind, setKind] = useState<InvitationKind>('user')
  const [email, setEmail] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [created, setCreated] = useState<{ email: string; url: string } | null>(null)
  const [resent, setResent] = useState<{ tone: 'success' | 'error'; message: string; url: string } | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [admins, users] = await Promise.all([invitations.listAll('admin'), invitations.listAll('user')])
      // Pane sends an invitation's ETag only when it is created, so the ones read here can't be revoked from this list.
      setRows((previous) => [
        ...admins.map((invitation) => ({ invitation, kind: 'admin' as const })),
        ...users.map((invitation) => ({ invitation, kind: 'user' as const })),
      ].map((row) => ({ ...row, etag: previous.find((old) => old.invitation.id === row.invitation.id)?.etag })))
      setError(null)
    } catch (failure) {
      setError(failureMessage(failure))
    } finally {
      setLoading(false)
    }
  }, [invitations])

  useEffect(() => { void load() }, [load])

  async function invite(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setCreated(null)
    setResent(null)
    try {
      const result = await invitations.create(kind, email)
      setCreated({ email: result.document.data.attributes.email, url: result.document.meta.invitation_url })
      setEmail('')
      setRows((previous) => [
        { invitation: result.document.data, kind, etag: result.etag },
        ...previous.filter((row) => row.invitation.id !== result.document.data.id),
      ])
      setError(null)
    } catch (failure) {
      setError(failureMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function resend(row: Row) {
    setBusy(true)
    setResent(null)
    try {
      const result = await invitations.resend(row.invitation.id)
      const { data, meta } = result.document
      setResent({ ...resendNotice(row.invitation.attributes.email, meta), url: meta.invitation_url })
      // The earlier create link no longer works, and the row needs the invitation's new version to be revoked.
      setCreated(null)
      setRows((previous) => previous.map((old) => old.invitation.id === data.id ? { ...old, invitation: data, etag: result.etag } : old))
      setError(null)
    } catch (failure) {
      setError(resendFailureMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function revoke(row: Row) {
    if (!row.etag) return
    setBusy(true)
    try {
      await invitations.revoke(row.kind, row.invitation.id, row.etag)
      await load()
    } catch (failure) {
      setError(failureMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="admin-layout">
      <div className="page-heading">
        <div>
          <h2>Members</h2>
          <p className="page-description">Invite administrators and users. {context.session.data.application.attributes.name} is invite only.</p>
        </div>
      </div>

      <form className="admin-form invite-form" onSubmit={(event) => { void invite(event) }}>
        <label>
          Email
          <input type="email" required maxLength={320} value={email} autoComplete="off"
            onChange={(event) => setEmail(event.target.value)} />
        </label>
        <label>
          Role
          <select value={kind} onChange={(event) => setKind(event.target.value as InvitationKind)}>
            <option value="user">User</option>
            <option value="admin">Administrator</option>
          </select>
        </label>
        <button className="button" type="submit" disabled={busy || email.trim() === ''}>Send invitation</button>
      </form>

      {error ? <p className="notice error" role="alert">{error}</p> : null}
      {created ? (
        <p className="notice invitation-link" role="status">
          <span>
            Invitation for {created.email}. Copy the link now: Pane shows it only once.
            <code>{created.url}</code>
          </span>
          <button className="button secondary" type="button"
            onClick={() => { void navigator.clipboard?.writeText(created.url) }}>Copy link</button>
        </p>
      ) : null}

      {resent ? (
        <p className={resent.tone === 'error' ? 'notice error' : 'notice invitation-link'} role={resent.tone === 'error' ? 'alert' : 'status'}>
          <span>
            {resent.message}
            <code>{resent.url}</code>
          </span>
          <button className="button secondary" type="button"
            onClick={() => { void navigator.clipboard?.writeText(resent.url) }}>Copy link</button>
        </p>
      ) : null}

      <div className="section-heading">
        <h3>Invitations</h3>
      </div>
      {loading ? <p aria-live="polite">Loading…</p> : rows.length === 0 ? <p>No invitations yet.</p> : (
        <div className="resource-list">
          {rows.map((row) => (
            <div className="resource-row" key={`${row.kind}-${row.invitation.id}`}>
              <div>
                <strong>{row.invitation.attributes.email}</strong>
                <span>
                  {kindLabels[row.kind]} · {row.invitation.attributes.status} · expires{' '}
                  {new Date(row.invitation.attributes.expires_at).toLocaleString()}
                </span>
              </div>
              <div className="row-actions">
                <button className="button secondary" type="button"
                  disabled={busy || !canResendInvitation(row.kind, row.invitation.attributes.status)}
                  title={row.kind === 'admin' ? 'Pane cannot resend administrator invitations yet.' : undefined}
                  onClick={() => { void resend(row) }}>Resend invitation</button>
                {row.invitation.attributes.status === 'pending' && row.etag ? (
                  <button className="button danger" type="button" disabled={busy}
                    onClick={() => { void revoke(row) }}>Revoke</button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="page-description">
        The members list with roles needs a Pane endpoint that does not exist yet; until then this page shows invitations.
      </p>
    </section>
  )
}
