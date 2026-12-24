import { useEffect, useRef, useState } from 'react'
import { canReadPhotos } from '../compat'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Zap, ZapOff, Apple, ScanBarcode, Tag, Images, Check, X, Camera, CameraOff, Loader2, ArrowRight, RotateCcw, ScanSearch, Search, ChevronDown } from 'lucide-react'
import { useApp, useToast, todayKey } from '../store/AppStore'
import { FoodImg, Stepper } from '../components/ui'
import { api, STAGES } from '../services/api'
import { watchBarcode, validBarcode } from '../engine/barcode'
import { trafficLights, LIGHT_LABEL } from '../engine/labelParse'
import { productFood } from '../services/products'
import { keepPhoto } from '../services/photo'
import { onlineOffered, usesOnline } from '../services/plate'
import { PhotoChoice, CHOICES } from '../components/PhotoChoice'
import { FOOD_BY_ID } from '../data/foods'
import { fmt, fitsDiet } from '../engine/nutrition'
import { slotForNow } from '../engine/recommend'
import { mealToEntries } from '../data/history'

const VERDICT = { good: ['Nothing high', '#e6f6d6', '#2f6b17'], ok: ['One thing high', '#fff0dc', '#94530f'], limit: ['Limit this', '#fde1de', '#9f2a21'] }
const HINT = { food: 'Fill the frame with one dish', barcode: 'Point at the barcode', label: 'Fill the frame with the nutrition table' }
const LABEL_FIELDS = [['kcal', 'Energy', 'kcal'], ['protein', 'Protein', 'g'], ['carbs', 'Carbs', 'g'], ['sugar', 'Sugar', 'g'], ['fat', 'Fat', 'g'], ['satFat', 'Sat. fat', 'g'], ['fiber', 'Fiber', 'g'], ['sodium', 'Sodium', 'mg']]
const plain = (s) => s.replace(/\s*\(.*\)/, '')
const pct = (v) => `${Math.round(v * 100)}%`

// Variants that fit the user's diet come first.
function variants(pick, profile) {
  return [...pick.foods].sort((a, b) => fitsDiet(FOOD_BY_ID[b], profile) - fitsDiet(FOOD_BY_ID[a], profile))
}

export default function Scan() {
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const teachCode = sp.get('code') // arrived from a product the app doesn't know: the label will be saved for it
  const { state, dispatch } = useApp()
  const { showToast } = useToast()
  const [mode, setMode] = useState(['barcode', 'label'].includes(sp.get('mode')) ? sp.get('mode') : 'food')
  const [phase, setPhase] = useState('idle') // idle | working | dish | plate | unsure | nofood | missing | label | failed
  const [stage, setStage] = useState(0)
  const [scan, setScan] = useState(null)
  const [pick, setPick] = useState(null)
  const [foodId, setFoodId] = useState(null)
  const [label, setLabel] = useState(null)
  const [grams, setGrams] = useState(100)
  const [photo, setPhoto] = useState(null)
  const [flash, setFlash] = useState(false)
  const [live, setLive] = useState(false)
  const [camMsg, setCamMsg] = useState('')
  const [torch, setTorch] = useState(false) // many tablets have no flash
  const [fixedFocus, setFixedFocus] = useState(false)
  const [plate, setPlate] = useState(null)
  const [note, setNote] = useState('') // why the photo was checked here instead of online
  const [choosing, setChoosing] = useState(false)
  const online = usesOnline(state)
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const fileRef = useRef(null)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    startCamera()
    api.warmUp()
    return () => {
      alive.current = false
      stopCamera()
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // The video element only exists once `live` has been drawn.
  useEffect(() => {
    if (live && videoRef.current) videoRef.current.srcObject = streamRef.current
  }, [live])

  // Let go of the camera while the app is in the background or the device sleeps, and take it back afterwards.
  const waiting = useRef(true)
  waiting.current = phase === 'idle' && !photo
  useEffect(() => {
    let id
    const onChange = () => {
      clearTimeout(id)
      if (document.hidden) stopCamera()
      else id = setTimeout(() => waiting.current && startCamera(), 400) // a chosen photo arrives first
    }
    document.addEventListener('visibilitychange', onChange)
    return () => {
      clearTimeout(id)
      document.removeEventListener('visibilitychange', onChange)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // In barcode mode the camera is watched continuously; no shutter needed.
  useEffect(() => {
    if (mode !== 'barcode' || !live || phase !== 'idle') return
    return watchBarcode(() => videoRef.current, (c) => {
      navigator.vibrate?.(40)
      findProduct(c)
    })
  }, [mode, live, phase]) // eslint-disable-line react-hooks/exhaustive-deps

  async function startCamera() {
    if (streamRef.current) return
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamMsg('No camera here. Choose a photo from your library.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      if (!alive.current || document.hidden || streamRef.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      streamRef.current = stream
      stream.getVideoTracks()[0].onended = () => {
        if (streamRef.current !== stream) return
        stopCamera()
        setCamMsg('The camera was stopped, maybe by another app. Open the scanner again, or choose a photo.')
      }
      const can = stream.getVideoTracks()[0].getCapabilities?.() || {}
      setTorch(!!can.torch)
      setFixedFocus(!!can.focusMode && !can.focusMode.includes('continuous') && !can.focusMode.includes('single-shot'))
      setLive(true)
      setPhoto(null)
      setCamMsg('')
    } catch (e) {
      setCamMsg(e.name === 'NotAllowedError' ? 'Camera permission is off. Allow it, or choose a photo from your library.' : 'No camera found. Choose a photo from your library.')
    }
  }

  function stopCamera() {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    setLive(false)
    setFlash(false)
  }

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0]
    if (!track) return
    await track.applyConstraints({ advanced: [{ torch: !flash }] }).then(() => setFlash(!flash)).catch(() => showToast('Couldn’t switch the flash', 'info'))
  }

  function reset() {
    setPhase('idle')
    setScan(null)
    setPick(null)
    setLabel(null)
    setPlate(null)
    setNote('')
  }

  function retake() {
    reset()
    setPhoto(null)
    startCamera()
  }

  function captureFrame() {
    const v = videoRef.current
    if (!v?.videoWidth) return null
    const c = document.createElement('canvas')
    c.width = v.videoWidth
    c.height = v.videoHeight
    c.getContext('2d').drawImage(v, 0, 0)
    return c.toDataURL('image/jpeg', 0.92)
  }

  function shoot() {
    const shot = live ? captureFrame() : photo
    if (!shot) {
      if (!live) fileRef.current?.click()
      return
    }
    analyse(shot)
  }

  async function analyse(image, m = mode) {
    setPhoto(image)
    stopCamera()
    setPhase('working')
    setStage(0)
    try {
      if (m === 'food') {
        if (online) {
          const p = await api.checkPlate(image).catch(() => null)
          if (!alive.current) return
          if (p?.items.length) {
            setPlate({ ...p, off: [] })
            setPhase('plate')
            return
          }
          setNote(p ? 'The online check found nothing it knows, so I checked it here.' : 'The online check isn’t available right now, so I checked it here. That names one dish.')
        }
        const r = await api.detectFood(image, setStage)
        if (!alive.current) return
        setScan(r)
        if (r.status === 'none') setPhase('nofood')
        else if (r.status === 'unsure') setPhase('unsure')
        else choose(r.picks[0])
      } else if (m === 'barcode') {
        const c = await api.findBarcode(image)
        if (!alive.current) return
        if (c) findProduct(c)
        else {
          setPhase('missing')
        }
      } else {
        const l = await api.readLabel(image)
        if (!alive.current) return
        setLabel({ ...l, name: sp.get('name') || '' })
        setGrams(l.serving || l.per || 100)
        setPhase('label')
      }
    } catch {
      if (alive.current) setPhase('failed')
    }
  }

  function choose(p) {
    setPick(p)
    setFoodId(variants(p, state.profile)[0] || null)
    setPhase('dish')
  }

  // The product page shows what is known, or how to teach the app a new one.
  function findProduct(c) {
    stopCamera()
    nav(`/product/${c}`, { replace: true })
  }

  function onFile(e) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    reset()
    const reader = new FileReader()
    reader.onload = () => analyse(reader.result)
    reader.readAsDataURL(f)
  }

  function acceptDish() {
    const id = `scan_${Date.now()}`
    keepPhoto(id, photo)
    dispatch({ type: 'SCAN_DONE', detection: { id, name: plain(FOOD_BY_ID[foodId].name), conf: pick.conf, items: [{ foodId, servings: 1 }] } })
    nav('/meal')
  }

  function acceptPlate() {
    const id = `scan_${Date.now()}`
    const items = plate.items.filter((i) => !plate.off.includes(i.foodId))
    keepPhoto(id, photo)
    dispatch({ type: 'SCAN_DONE', detection: { id, name: items.map((i) => plain(FOOD_BY_ID[i.foodId].name)).join(' + '), conf: null, items } })
    nav('/meal')
  }

  function logFood(food, source) {
    const slot = slotForNow()
    dispatch({ type: 'ADD_CUSTOM_FOOD', food })
    dispatch({ type: 'ADD_ENTRIES', date: todayKey(), entries: mealToEntries({ name: food.name, items: [{ foodId: food.id, servings: 1 }] }, slot, { source, name: food.name }) })
    showToast(`Added to ${slot}`)
    nav('/diary')
  }

  const labelReady = label && label.values.kcal != null && label.per > 0
  const labelPer100 = () => Object.fromEntries(Object.entries(label.values).map(([k, v]) => [k, v == null || !label.per ? null : (v * 100) / label.per]))
  const acceptLabel = () => {
    const values = labelPer100()
    const p = { code: teachCode || undefined, name: label.name.trim() || 'Packaged food', unit: label.unit, values, source: 'Read from the label' }
    if (teachCode) dispatch({ type: 'SAVE_PRODUCT', product: { ...p, brand: '', quantity: '', serving: grams, servingKnown: true, usable: true, diet: 'unknown', allergens: [], category: '', nutriscore: null, image: null, mine: true, warning: null, ...trafficLights(values, label.unit) } })
    logFood(productFood(p, grams), 'label')
  }

  const changeMode = (m) => {
    setMode(m)
    reset()
    setPhoto(null)
    startCamera()
  }

  const food = foodId && FOOD_BY_ID[foodId]
  const busy = phase === 'working'
  const lights = label ? trafficLights(labelPer100(), label.unit) : null

  return (
    <div className="scanner">
      {live ? <video ref={videoRef} className="bg" autoPlay playsInline muted /> : photo ? <img className={`bg ${busy ? 'zoom' : ''}`} src={photo} alt="Your photo" /> : <div className="bg" />}
      <div className="shade" />

      <div className="bar-top">
        <button className="icon-btn" aria-label="Back" onClick={() => nav(-1)}>
          <ArrowLeft size={20} />
        </button>
        <span className="title-sm" style={{ color: '#fff' }}>
          Scanner
        </span>
        <button className="icon-btn" aria-label={live ? 'Stop camera' : 'Start camera'} onClick={live ? stopCamera : retake} disabled={busy}>
          {live ? <CameraOff size={19} /> : <Camera size={19} />}
        </button>
      </div>

      {(phase === 'idle' || busy) && (
        <div className={`frame ${busy ? 'run' : ''}`}>
          <i className="tl" />
          <i className="tr" />
          <i className="bl" />
          <i className="br" />
          <span className={`split ${busy || (mode === 'barcode' && live) ? 'run' : ''}`} />
          {phase === 'idle' && live && <span className="scan-hint">{mode === 'food' && online ? 'Fit the whole plate in the frame' : mode !== 'food' && fixedFocus ? 'Hold the pack about 25 cm away, in good light' : HINT[mode]}</span>}
        </div>
      )}

      {camMsg && !live && phase === 'idle' && !photo && (
        <div className="cam-msg" style={{ flexWrap: 'wrap' }}>
          <span style={{ flex: '1 1 100%' }}>{camMsg}</span>
          <button className="chip" onClick={() => fileRef.current?.click()}>
            <Images size={14} /> Choose photo
          </button>
          <button className="chip" onClick={startCamera}>
            <Camera size={14} /> Retry camera
          </button>
        </div>
      )}

      {busy && mode === 'food' && online && !note && (
        <div className="stages" style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }} aria-live="polite">
          <Loader2 size={16} className="spin" /> <span className="small bold">Looking at the whole plate</span>
        </div>
      )}
      {busy && mode === 'food' && (!online || note) && (
        <div className="stages" aria-live="polite">
          {STAGES.map((s, i) => (
            <div key={s.id} className={`stage ${i === stage ? 'on' : i < stage ? 'done' : ''}`}>
              <span className="sd">{i < stage && <Check size={11} strokeWidth={3} />}</span>
              <span className="grow">{s.label}</span>
            </div>
          ))}
        </div>
      )}
      {busy && mode !== 'food' && (
        <div className="stages" style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }} aria-live="polite">
          <Loader2 size={16} className="spin" /> <span className="small bold">{mode === 'label' ? 'Reading the label' : 'Reading the barcode'}</span>
        </div>
      )}

      {(phase === 'idle' || busy) && (
        <>
          {phase === 'idle' && mode === 'food' && onlineOffered && (
            <button className="photo-choice" onClick={() => setChoosing(true)}>
              {CHOICES[online ? 'online' : 'device'].title} <ChevronDown size={16} />
            </button>
          )}
          {phase === 'idle' && (
            <div className="modes" role="tablist" aria-label="Scan mode">
              {[
                ['food', 'Scan Food', Apple],
                ['barcode', 'Barcode', ScanBarcode],
                ['label', 'Food label', Tag],
              ].map(([id, l, Ic]) => (
                <button key={id} role="tab" aria-selected={mode === id} className={`mode ${mode === id ? 'on' : ''}`} onClick={() => changeMode(id)}>
                  <Ic size={20} />
                  {l}
                </button>
              ))}
              <button className="mode" onClick={() => fileRef.current?.click()}>
                <Images size={20} />
                Library
              </button>
            </div>
          )}
          <div className="shutter-row">
            <button className="side-btn" aria-label="Search foods instead" onClick={() => nav('/add')}>
              <Search size={20} />
            </button>
            <button className="shutter" aria-label={live ? 'Capture' : 'Choose a photo'} onClick={shoot} disabled={busy}>
              <span />
            </button>
            <button className="side-btn" aria-label={flash ? 'Turn flash off' : 'Turn flash on'} onClick={toggleTorch} disabled={!live} style={{ visibility: torch ? 'visible' : 'hidden' }}>
              {flash ? <Zap size={20} /> : <ZapOff size={20} />}
            </button>
          </div>
        </>
      )}
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} aria-label="Photo from library" />

      {onlineOffered && <PhotoChoice open={choosing} onClose={() => setChoosing(false)} />}

      {phase === 'nofood' && (
        <Message icon={<ScanSearch size={22} />} title="No food found" text="This doesn’t look like food. Fill the frame with your plate and keep it well lit.">
          <button className="btn btn-light grow" onClick={() => setPhase('unsure')}>It is food</button>
          <button className="btn btn-primary grow" onClick={retake}><RotateCcw size={17} /> Retake</button>
        </Message>
      )}

      {phase === 'failed' && !canReadPhotos && mode !== 'barcode' && (
        <Message icon={<ScanSearch size={22} />} title="This device is too old for that" text={note ? 'It can’t check photos by itself, and the online check isn’t available right now. Try again later, or search for the food.' : mode === 'food' && onlineOffered ? 'It can’t check photos by itself. Whole plate, which checks online, barcodes and search all work.' : 'It can’t read photos by itself. Barcodes and search still work.'}>
          <button className="btn btn-light grow" onClick={() => nav('/add')}>Search</button>
          {mode === 'food' && onlineOffered && <button className="btn btn-primary grow" onClick={() => { retake(); if (!online) setChoosing(true) }}>{online ? 'Retake' : 'Whole plate'}</button>}
        </Message>
      )}
      {phase === 'failed' && (canReadPhotos || mode === 'barcode') && (
        <Message icon={<ScanSearch size={22} />} title="That didn’t work" text="The photo couldn’t be read. Try another one, or search for the food.">
          <button className="btn btn-light grow" onClick={() => nav('/add')}>Search</button>
          <button className="btn btn-primary grow" onClick={retake}><RotateCcw size={17} /> Retake</button>
        </Message>
      )}

      {phase === 'unsure' && scan && (
        <div className="result-sheet">
          <div className="grab" />
          <div>
            <div className="h3">Which one is it?</div>
            <div className="small muted">I’m not sure about this photo. These are my closest guesses.</div>
          </div>
          {note && <div className="notice">{note}</div>}
          <div className="chips">
            {scan.picks.map((p) => (
              <button key={p.id} className="chip soft" onClick={() => choose(p)}>
                {p.name} <span className="muted num">{pct(p.conf)}</span>
              </button>
            ))}
          </div>
          <div className="row">
            <button className="btn btn-light grow" onClick={() => nav('/add')}><Search size={17} /> None of these</button>
            <button className="btn btn-primary grow" onClick={retake}><RotateCcw size={17} /> Retake</button>
          </div>
        </div>
      )}

      {phase === 'plate' && plate && (
        <div className="result-sheet scrolls">
          <div className="grab" />
          <div>
            <div className="h3">On your plate</div>
            <div className="small muted">Untick anything that’s wrong. You set the amounts next.</div>
          </div>
          <div className="list">
            {plate.items.map(({ foodId: id }) => {
              const f = FOOD_BY_ID[id]
              const on = !plate.off.includes(id)
              return (
                <button key={id} className="list-row" role="checkbox" aria-checked={on} onClick={() => setPlate({ ...plate, off: on ? [...plate.off, id] : plate.off.filter((x) => x !== id) })}>
                  <FoodImg id={id} size={46} round alt="" />
                  <span className="grow">
                    <span className="bold ellipsis" style={{ display: 'block' }}>{plain(f.name)}</span>
                    <span className="small muted">{fitsDiet(f, state.profile) ? `${f.serving} · ${fmt(f.n.kcal)} kcal` : 'Doesn’t match your diet or allergies'}</span>
                  </span>
                  <span className={`checkbox ${on ? 'on' : ''}`}>{on && <Check size={15} strokeWidth={3} />}</span>
                </button>
              )
            })}
          </div>
          {plate.other.length > 0 && <div className="notice">Also seen, but not in my food list: {plate.other.join(', ')}.</div>}
          <div className="row">
            <button className="icon-btn ghost" aria-label="Retake photo" onClick={retake}><X size={20} /></button>
            <button className="btn btn-primary grow" disabled={plate.off.length === plate.items.length} onClick={acceptPlate}>
              Set amounts <span className="go"><ArrowRight size={18} /></span>
            </button>
          </div>
          <div className="disclaimer">Named by an online AI model. It can be wrong, and it can’t see oil, salt or allergens.</div>
        </div>
      )}

      {phase === 'dish' && pick && (
        <div className="result-sheet scrolls">
          <div className="grab" />
          {note && <div className="notice">{note}</div>}
          <div className="row">
            <div className="grow">
              <div className="h2">{pick.name}</div>
              <div className="small muted semibold num">{pct(pick.conf)} confident · recognised on this device in {scan.ms} ms</div>
            </div>
            {food && <span className="tag-lime num">{fmt(food.n.kcal)} kcal</span>}
          </div>
          {pick.foods.length > 1 && (
            <div className="chips" role="group" aria-label="Which kind">
              {variants(pick, state.profile).map((id) => (
                <button key={id} className={`chip ${foodId === id ? 'dark' : 'soft'}`} aria-pressed={foodId === id} onClick={() => setFoodId(id)}>
                  {plain(FOOD_BY_ID[id].name)}
                </button>
              ))}
            </div>
          )}
          {food ? (
            <Macros n={food.n} />
          ) : (
            <div className="small" style={{ background: '#fff0dc', borderRadius: 14, padding: '10px 12px', lineHeight: 1.45 }}>
              I recognise {pick.name}, but I don’t have nutrition values I trust for it, so I can’t log it. If it’s packaged, scan its label.
            </div>
          )}
          {scan.picks.length > 1 && (
            <div className="chips" style={{ alignItems: 'center' }}>
              <span className="tiny muted semibold">Not right?</span>
              {scan.picks.filter((p) => p.id !== pick.id).slice(0, 3).map((p) => (
                <button key={p.id} className="chip line" onClick={() => choose(p)}>{p.name}</button>
              ))}
            </div>
          )}
          <div className="row">
            <button className="icon-btn ghost" aria-label="Retake photo" onClick={retake}>
              <X size={20} />
            </button>
            {food ? (
              <button className="btn btn-primary grow" onClick={acceptDish}>
                Set portion & add <span className="go"><ArrowRight size={18} /></span>
              </button>
            ) : (
              <button className="btn btn-primary grow" onClick={() => nav('/add')}><Search size={17} /> Search foods</button>
            )}
          </div>
          {food && <div className="disclaimer">For {food.serving} (~{food.grams} g). A photo can’t weigh food, so you set the portion next.</div>}
        </div>
      )}

      {phase === 'missing' && (
        <div className="result-sheet">
          <div className="grab" />
          <div>
            <div className="h3">No barcode found</div>
            <div className="small muted">Hold the camera steady and closer, or type the number under the bars.</div>
          </div>
          <CodeForm onSubmit={findProduct} />
          <div className="row">
            <button className="btn btn-light grow" onClick={() => nav('/add?tab=packaged')}><Search size={17} /> Search by name</button>
            <button className="btn btn-primary grow" onClick={retake}><RotateCcw size={17} /> Try again</button>
          </div>
        </div>
      )}

      {phase === 'label' && label && (
        <div className="result-sheet scrolls">
          <div className="grab" />
          <div>
            <div className="h3">{label.found ? 'Check these values' : 'Couldn’t read the table'}</div>
            <div className="small muted">{label.found ? 'Read from your photo. Compare each number with the pack, orange ones first.' : 'Type the values from the pack, or retake the photo closer and flat.'}</div>
          </div>
          {teachCode && <div className="small" style={{ background: 'var(--lime-soft)', borderRadius: 14, padding: '10px 12px' }}>Saved for barcode {teachCode}, so scanning it will work next time.</div>}
          <input className="input" placeholder="Product name" aria-label="Product name" value={label.name} maxLength={40} onChange={(e) => setLabel({ ...label, name: e.target.value })} />
          <label className={`label-field ${label.per ? '' : 'check'}`}>
            <span className="small semibold">{label.per ? 'These values are per' : 'I couldn’t read this: values are per'}</span>
            <input type="number" inputMode="decimal" min="1" step="any" placeholder="100?" aria-label={`Values are per how many ${label.unit}`} value={label.per ?? ''} onChange={(e) => setLabel({ ...label, per: Number(e.target.value) || null })} />
            <span className="tiny muted">{label.unit}</span>
          </label>
          <div className="grid-2" style={{ gap: 8 }}>
            {LABEL_FIELDS.map(([k, l, u]) => (
              <label key={k} className={`label-field ${label.unsure.includes(k) || (k === 'kcal' && label.values.kcal == null) ? 'check' : ''}`}>
                <span className="small muted semibold">{l}</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  placeholder="–"
                  aria-label={`${l} in ${u}`}
                  value={label.values[k] ?? ''}
                  onChange={(e) => setLabel({ ...label, unsure: label.unsure.filter((x) => x !== k), values: { ...label.values, [k]: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) } })}
                />
                <span className="tiny muted">{u}</span>
              </label>
            ))}
          </div>
          {label.warnings.map((w) => (
            <div key={w} className="small" style={{ background: '#fff0dc', borderRadius: 14, padding: '10px 12px', lineHeight: 1.45 }}>{w}</div>
          ))}
          <Amount grams={grams} unit={label.unit} onChange={setGrams} hint="How much you’re having" />
          <Lights {...lights} />
          <div className="row">
            <button className="icon-btn ghost" aria-label="Retake photo" onClick={retake}>
              <X size={20} />
            </button>
            <button className="btn btn-primary grow" disabled={!labelReady} onClick={acceptLabel}>
              {labelReady ? `Add to ${slotForNow()}` : label.values.kcal == null ? 'Enter the energy to add it' : 'Enter “per how many” to add it'}
            </button>
          </div>
        </div>
      )}
      {phase === 'idle' && mode === 'barcode' && !live && camMsg && (
        <div className="code-dock"><CodeForm onSubmit={findProduct} /></div>
      )}
    </div>
  )
}

function Message({ icon, title, text, children }) {
  return (
    <div className="result-sheet">
      <div className="grab" />
      <div className="row" style={{ gap: 14 }}>
        <span className="list-ic" style={{ width: 52, height: 52, borderRadius: 26, background: 'var(--amber-soft)', flex: 'none' }}>{icon}</span>
        <div className="grow">
          <div className="h3">{title}</div>
          <div className="small muted">{text}</div>
        </div>
      </div>
      <div className="row">{children}</div>
    </div>
  )
}

function Macros({ n, kcal }) {
  const cells = [...(kcal ? [['Energy', n.kcal, 'var(--ink)', ' kcal']] : []), ['Protein', n.protein, 'var(--orange)', 'g'], ['Carbs', n.carbs, 'var(--cyan)', 'g'], ['Fat', n.fat, 'var(--leaf)', 'g']]
  return (
    <div className={kcal ? 'grid-2' : 'grid-3'} style={{ gap: 8 }}>
      {cells.map(([l, v, c, u]) => (
        <div key={l} style={{ background: 'var(--ground)', borderRadius: 18, padding: '10px 12px' }}>
          <div className="row" style={{ gap: 6 }}>
            <i style={{ width: 8, height: 8, borderRadius: 4, background: c }} />
            <span className="tiny muted bold">{l}</span>
          </div>
          <div className="num" style={{ fontSize: 20, fontWeight: 700 }}>{v == null ? 'Not listed' : `${fmt(v, v < 10 ? 1 : 0)}${u}`}</div>
        </div>
      ))}
    </div>
  )
}

function Amount({ grams, unit, onChange, hint }) {
  return (
    <div className="between">
      <div>
        <div className="small bold">Amount</div>
        <div className="tiny muted">{hint}</div>
      </div>
      <Stepper value={grams} step={grams < 50 ? 5 : 10} min={5} max={1000} label="amount" format={(v) => `${Math.round(v)} ${unit}`} onChange={onChange} />
    </div>
  )
}

function Lights({ high, verdict, nutriscore }) {
  if (!verdict) return null
  const [t, bg, fg] = VERDICT[verdict]
  return (
    <div className="row" style={{ alignItems: 'flex-start' }}>
      <span className="badge" style={{ background: bg, color: fg, flex: 'none' }}>{t}</span>
      <span className="small muted">
        {high.length ? `High in ${high.map((k) => LIGHT_LABEL[k]).join(', ')}` : 'Sugar, fat and salt are not high'} by UK FSA thresholds{nutriscore ? ` · Nutri-Score ${nutriscore}` : ''}
      </span>
    </div>
  )
}

function CodeForm({ onSubmit }) {
  const [v, setV] = useState('')
  const ok = validBarcode(v)
  return (
    <form
      className="row"
      onSubmit={(e) => {
        e.preventDefault()
        if (ok) onSubmit(v)
      }}
    >
      <input className="input grow" inputMode="numeric" placeholder="Barcode number" aria-label="Barcode number" value={v} maxLength={14} onChange={(e) => setV(e.target.value.replace(/\D/g, ''))} />
      <button className="btn btn-primary sm" disabled={!ok}>Look up</button>
    </form>
  )
}
