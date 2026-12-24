import { useState } from 'react'
import { Check, Globe, TabletSmartphone } from 'lucide-react'
import { useApp, useToast } from '../store/AppStore'
import { Sheet } from './ui'
import { ADULT, usesOnline } from '../services/plate'

export const CHOICES = {
  device: { Icon: TabletSmartphone, title: 'Quick and private', text: 'Names one dish at a time. Works without internet. Your photo stays here.' },
  online: { Icon: Globe, title: 'Whole plate', text: 'Names everything on the plate. Needs internet. Your photo is sent to be checked and is not kept.' },
}

// Lets the user pick how photos are checked, in everyday words. Sending photos needs a separate yes.
export function PhotoChoice({ open, onClose }) {
  const { state, dispatch } = useApp()
  const { showToast } = useToast()
  const [asking, setAsking] = useState(false)
  const now = usesOnline(state) ? 'online' : 'device'
  const adult = state.profile.age >= ADULT
  const close = () => {
    setAsking(false)
    onClose()
  }
  const set = (photoCheck) => {
    dispatch({ type: 'SET_SETTINGS', patch: { photoCheck } })
    dispatch({ type: 'CONSENT', patch: { online: photoCheck === 'online' ? new Date().toISOString() : null } })
    showToast(`${CHOICES[photoCheck].title} is on`)
    close()
  }
  return (
    <Sheet open={open} onClose={close} label="How should photos be checked?">
      {asking ? (
        <>
          <div className="title-sm">Send your food photos?</div>
          <div className="small" style={{ lineHeight: 1.55 }}>
            Each food photo you take will go over the internet to our photo checker, run on Cloudflare. It names the foods and doesn’t keep the photo. Your name, diary and body details are never sent. Please keep faces and papers out of the picture.
          </div>
          <button className="btn btn-primary block" onClick={() => set('online')}>Yes, send food photos</button>
          <button className="btn btn-light block" onClick={() => setAsking(false)}>Not now</button>
        </>
      ) : (
        <>
          <div className="title-sm">How should photos be checked?</div>
          <div className="col" role="radiogroup" aria-label="How photos are checked">
            {Object.entries(CHOICES).map(([id, { Icon, title, text }]) => {
              const off = id === 'online' && !adult
              return (
                <button key={id} role="radio" aria-checked={now === id} disabled={off} className={`option choice ${now === id ? 'on' : ''}`} onClick={() => (id === now ? close() : id === 'online' ? setAsking(true) : set('device'))}>
                  <span className="list-ic"><Icon size={20} /></span>
                  <span className="grow">
                    <span className="o-t">{title}</span>
                    <span className="o-d">{off ? `For people aged ${ADULT} and over.` : text}</span>
                  </span>
                  {now === id && <Check size={20} />}
                </button>
              )
            })}
          </div>
          <div className="small muted" style={{ lineHeight: 1.5 }}>If the internet is slow or off, the photo is checked here instead. You always confirm the food and the amount.</div>
        </>
      )}
    </Sheet>
  )
}
