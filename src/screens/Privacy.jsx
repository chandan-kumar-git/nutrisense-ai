import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Download, Upload, Trash2, ShieldCheck, Lock, Eye, FileText } from 'lucide-react'
import { useApp, useToast } from '../store/AppStore'
import { TopBar, Sheet } from '../components/ui'
import { saveText } from '../services/files'
import { disableReminders } from '../services/reminders'
import { readBackup } from '../store/backup'
import { POLICY, CONTACT_URL } from '../data/policy'
import { SUPPORT_EMAIL } from '../data/app'
import { usesOnline } from '../services/plate'
import { dateKey } from '../data/history'

export function PolicyText() {
  return (
    <div className="legal">
      {POLICY.map(([title, text], i) => (
        <div key={title}>
          <h4>{i + 1}. {title}</h4>
          <p>{text}</p>
        </div>
      ))}
      <p><a href={CONTACT_URL}>{SUPPORT_EMAIL}</a></p>
    </div>
  )
}

// Button that reads an exported file. Replacing existing data is confirmed first.
export function RestoreButton({ className = 'btn btn-light block', children }) {
  const nav = useNavigate()
  const { state, dispatch } = useApp()
  const { showToast } = useToast()
  const file = useRef()
  const [found, setFound] = useState(null)
  const count = (s) => Object.values(s.logs).flat().length

  function apply(next) {
    disableReminders().catch(() => {})
    dispatch({ type: 'RESTORE', state: next })
    setFound(null)
    showToast(`Restored ${count(next)} food items`)
    nav('/', { replace: true })
  }

  async function pick(e) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try {
      if (f.size > 20e6) throw new Error('This file is too large to be a backup.')
      const next = readBackup(await f.text())
      if (state.onboarded) setFound(next)
      else apply(next)
    } catch (err) {
      showToast(err.message, 'info')
    }
  }

  return (
    <>
      <input ref={file} type="file" accept=".json,application/json" hidden aria-label="Backup file" onChange={pick} />
      <button className={className} onClick={() => file.current.click()}>{children}</button>
      <Sheet open={!!found} onClose={() => setFound(null)}>
        <div className="title-sm">Replace what’s on this device?</div>
        <div className="small muted" style={{ lineHeight: 1.5 }}>
          {found && `The backup has ${count(found)} food items over ${Object.keys(found.logs).length} days for ${found.profile.name}. It replaces the ${count(state)} items here now.`}
        </div>
        <button className="btn btn-primary block" onClick={() => apply(found)}>Restore this backup</button>
        <button className="btn btn-light block" onClick={() => setFound(null)}>Cancel</button>
      </Sheet>
    </>
  )
}

export default function Privacy() {
  const nav = useNavigate()
  const { state, dispatch } = useApp()
  const { showToast } = useToast()
  const [confirm, setConfirm] = useState(false)
  const [policy, setPolicy] = useState(false)
  const c = state.consent || {}

  function exportData() {
    saveText(`zaykly-data-${dateKey(new Date())}.json`, JSON.stringify({ exportedAt: new Date().toISOString(), ...state }, null, 2), 'application/json')
    showToast('Your data was exported')
  }

  const meals = Object.values(state.logs).flat().length

  return (
    <div className="screen no-nav">
      <TopBar title="Privacy & data" />
      <div className="card-dark row" style={{ gap: 12 }}>
        <span className="list-ic" style={{ background: 'var(--lime)', color: 'var(--ink)' }}>
          <Lock size={18} />
        </span>
        <div className="small" style={{ lineHeight: 1.5 }}>
          {usesOnline(state) ? <><b>Your diary stays on this device.</b> You chose “Whole plate”, so food photos are sent to be checked and are not kept. Change it in Profile, Food photos.</> : <><b>Your data stays on this device.</b> No account, no photo upload, no ads. Only barcodes the app doesn’t know are looked up online.</>}
        </div>
      </div>

      {state.onboarded && (
        <>
          <div className="card">
            <div className="card-head">
              <span>Consent</span>
              <span className="tiny muted">v{c.version || '1.0'} · {c.at ? new Date(c.at).toLocaleDateString() : '—'}</span>
            </div>
            {[
              ['terms', 'General wellness use'],
              ['processing', 'Health & food data processing'],
              ['medical', 'Medical disclaimer acknowledged'],
            ].map(([k, l]) => (
              <div key={k} className="list-row">
                <span className="grow small bold">
                  {l}
                </span>
                <span className="badge" style={c[k] ? { background: 'var(--green-soft)', color: '#1d6b41' } : { background: 'var(--coral-soft)', color: '#9f2a21' }}>{c[k] ? 'Given' : 'Withdrawn'}</span>
              </div>
            ))}
            {c.processing ? (
              <button
                className="btn btn-light sm block"
                style={{ marginTop: 10 }}
                onClick={() => {
                  disableReminders().catch(() => {})
                  dispatch({ type: 'SET_SETTINGS', patch: { reminders: false, photoCheck: 'device' } })
                  dispatch({ type: 'CONSENT', patch: { processing: false, online: null, withdrawnAt: new Date().toISOString() } })
                  showToast('Consent withdrawn. The app is paused.', 'info')
                }}
              >
                Withdraw consent
              </button>
            ) : (
              <button className="btn btn-primary sm block" style={{ marginTop: 10 }} onClick={() => { dispatch({ type: 'CONSENT', patch: { processing: true, at: new Date().toISOString(), withdrawnAt: null } }); nav('/') }}>
                Give consent and resume
              </button>
            )}
          </div>

          <div className="card">
            <div className="card-head">
              <span>Data we hold</span>
              <Eye size={16} />
            </div>
            <div className="kv"><span>Profile fields</span><span>{Object.keys(state.profile).length}</span></div>
            <div className="kv"><span>Logged food items</span><span>{meals}</span></div>
            <div className="kv"><span>Days with data</span><span>{Object.keys(state.logs).length}</span></div>
            <div className="kv"><span>Weight entries</span><span>{state.weights.length}</span></div>
            <div className="kv"><span>Coach messages</span><span>{state.chat.length}</span></div>
            <div className="kv"><span>Food photos stored</span><span>0</span></div>
          </div>

          <div className="grid-2">
            <button className="btn btn-light" onClick={exportData}>
              <Download size={17} /> Export
            </button>
            <button className="btn btn-danger" onClick={() => setConfirm(true)}>
              <Trash2 size={17} /> Delete all
            </button>
          </div>
          <RestoreButton><Upload size={17} /> Restore from a backup</RestoreButton>
        </>
      )}

      <div className="boundary" style={{ fontSize: 12.5 }}>
        <b>Medical boundary:</b> the system estimates requirements and identifies possible nutritional gaps. It is not a medical diagnosis system and does not replace clinical diagnosis or professional medical advice.
      </div>

      <button className="card sm row pressable" style={{ border: 0, textAlign: 'left' }} onClick={() => setPolicy(true)}>
        <span className="list-ic"><FileText size={18} /></span>
        <span className="grow small bold">Privacy policy</span>
      </button>
      <button className="card sm row pressable" style={{ border: 0, textAlign: 'left' }} onClick={() => nav('/how-it-works')}>
        <span className="list-ic"><ShieldCheck size={18} /></span>
        <span className="grow small bold">Responsible AI & model card</span>
      </button>

      <Sheet open={policy} onClose={() => setPolicy(false)}>
        <div className="title-sm">Privacy policy</div>
        <PolicyText />
      </Sheet>

      <Sheet open={confirm} onClose={() => setConfirm(false)}>
        <div className="title-sm">Delete all data?</div>
        <div className="small muted" style={{ lineHeight: 1.5 }}>
          This permanently erases your profile, {meals} logged items, weights, plan and chat from this device. This cannot be undone. Consider exporting first.
        </div>
        <button
          className="btn btn-danger block"
          onClick={() => {
            disableReminders().catch(() => {})
            dispatch({ type: 'RESET' })
            setConfirm(false)
            nav('/welcome')
          }}
        >
          Yes, erase everything
        </button>
        <button className="btn btn-light block" onClick={() => setConfirm(false)}>
          Cancel
        </button>
      </Sheet>
    </div>
  )
}
