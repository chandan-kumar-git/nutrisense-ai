import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ScanLine, Tag, AlertTriangle, ChevronRight, Package, PackageSearch, Trash2 } from 'lucide-react'
import { useApp, useToast, todayKey } from '../store/AppStore'
import { TopBar, FoodImg, Stepper } from '../components/ui'
import { api } from '../services/api'
import { productFood } from '../services/products'
import { LIGHT_LABEL } from '../engine/labelParse'
import { fmt, fitsDiet } from '../engine/nutrition'
import { SLOTS, slotForNow } from '../engine/recommend'
import { mealToEntries } from '../data/history'

const VERDICT = { good: ['Nothing high', '#e6f6d6', '#2f6b17'], ok: ['One thing high', '#fff0dc', '#94530f'], limit: ['Limit this', '#fde1de', '#9f2a21'] }
const ROWS = [['kcal', 'Energy', 'kcal'], ['protein', 'Protein', 'g'], ['carbs', 'Carbs', 'g'], ['sugar', 'of which sugar', 'g'], ['fat', 'Fat', 'g'], ['satFat', 'of which saturated', 'g'], ['fiber', 'Fiber', 'g'], ['sodium', 'Sodium', 'mg']]
const DIET = { vegan: 'Vegan', veg: 'Vegetarian', nonveg: 'Non-vegetarian', unknown: 'Diet not listed' }
const ALLERGY = { dairy: 'milk', gluten: 'gluten', nuts: 'nuts', egg: 'egg', seafood: 'seafood', soy: 'soy' }

export function Verdict({ p }) {
  if (!p.verdict) return null
  const [t, bg, fg] = VERDICT[p.verdict]
  return <span className="badge" style={{ background: bg, color: fg, flex: 'none' }}>{t}</span>
}

export function ProductRow({ p, note, onClick }) {
  return (
    <button className="list-row" style={{ width: '100%', background: 'none', border: 0, textAlign: 'left' }} onClick={onClick}>
      <span className="grow" style={{ minWidth: 0 }}>
        <span className="small bold ellipsis" style={{ display: 'block' }}>{p.name}</span>
        <span className="tiny muted">{[p.brand, p.quantity, p.usable ? `${fmt(p.values.kcal)} kcal/100 ${p.unit}` : 'no values yet'].filter(Boolean).join(' · ')}</span>
        {note && <span className="tiny" style={{ display: 'block', color: '#2f6b17', fontWeight: 700 }}>{note}</span>}
      </span>
      <Verdict p={p} />
      <ChevronRight size={16} style={{ flex: 'none', opacity: 0.4 }} />
    </button>
  )
}

export default function Product() {
  const nav = useNavigate()
  const { code } = useParams()
  const [sp] = useSearchParams()
  const { state, dispatch } = useApp()
  const { showToast } = useToast()
  const [p, setP] = useState(undefined) // undefined = loading, null = unknown, 'offline'
  const [amount, setAmount] = useState(100)
  const [slot, setSlot] = useState(sp.get('slot') || slotForNow())
  const [same, setSame] = useState([])
  const [better, setBetter] = useState([])
  const date = sp.get('date') || todayKey()

  useEffect(() => {
    let live = true
    setP(undefined)
    setSame([])
    setBetter([])
    api.findProduct(code, state.myProducts).then(async (x) => {
      if (!live) return
      setP(x)
      if (!x) return
      setAmount(x.serving)
      if (!x.usable) api.sameProduct(x).then((r) => live && setSame(r)).catch(() => {})
      else api.betterOptions(x, state.profile).then((r) => live && setBetter(r)).catch(() => {})
    }).catch(() => live && setP('offline'))
    return () => {
      live = false
    }
  }, [code, state.myProducts]) // eslint-disable-line react-hooks/exhaustive-deps

  const teach = () => nav(`/scan?mode=label&code=${code}${p?.name ? `&name=${encodeURIComponent(p.name)}` : ''}`)

  if (p === undefined) return <div className="screen no-nav" aria-busy="true"><TopBar title="Product" /><div className="card empty">Looking up {code}…</div></div>
  if (!p || p === 'offline') {
    return (
      <div className="screen no-nav">
        <TopBar title="Product" />
        <div className="card empty">
          <PackageSearch size={28} />
          <b>{p ? 'You’re offline' : 'Nobody has added this one yet'}</b>
          <span>{p ? `${code} isn’t in the app’s own list, so it needs internet once.` : `${code} isn’t in the app’s list or in Open Food Facts.`} Scan its nutrition label and the app will know it next time.</span>
          <button className="btn btn-primary sm" onClick={teach}><Tag size={16} /> Scan its label</button>
          <button className="btn btn-light sm" onClick={() => nav('/add?tab=packaged')}>Search by name</button>
        </div>
      </div>
    )
  }

  const food = p.usable ? productFood(p, amount) : null
  const mineAllergies = state.profile.allergies || []
  const hits = p.allergens.filter((a) => mineAllergies.includes(a))
  const dietClash = p.diet !== 'unknown' && !fitsDiet({ diet: p.diet, allergens: [] }, state.profile)

  function add() {
    dispatch({ type: 'ADD_CUSTOM_FOOD', food })
    dispatch({ type: 'ADD_ENTRIES', date, entries: mealToEntries({ name: food.name, items: [{ foodId: food.id, servings: 1 }] }, slot, { source: 'barcode', name: food.name }) })
    showToast(`Added to ${SLOTS.find((s) => s.id === slot).label}`)
    nav('/diary')
  }

  return (
    <div className="screen no-nav">
      <TopBar title="Product" right={<button className="icon-btn" aria-label="Scan another" onClick={() => nav('/scan?mode=barcode')}><ScanLine size={20} /></button>} />

      <div className="card row" style={{ gap: 14 }}>
        {p.image ? <FoodImg src={p.image} size={68} alt="" /> : <span aria-hidden="true" style={{ width: 68, height: 68, borderRadius: 16, background: 'var(--soft, #f3f3ef)', display: 'grid', placeItems: 'center', flex: 'none' }}><Package size={28} /></span>}
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="h3">{p.name}</div>
          <div className="small muted">{[p.brand, p.quantity].filter(Boolean).join(' · ')}</div>
          <div className="tiny muted num">{p.code} · {DIET[p.diet]}</div>
        </div>
      </div>

      {(hits.length > 0 || dietClash) && (
        <div className="notice" role="alert" style={{ background: '#fde1de', color: '#8a1f17' }}>
          <AlertTriangle size={18} style={{ flex: 'none' }} />
          <span>{[hits.length && `Contains ${hits.map((a) => ALLERGY[a]).join(', ')}, which you avoid.`, dietClash && 'Doesn’t match your diet.'].filter(Boolean).join(' ')}</span>
        </div>
      )}
      {hits.length === 0 && mineAllergies.length > 0 && (
        <div className="notice"><AlertTriangle size={18} style={{ flex: 'none' }} /><span>{p.allergens.length ? 'Your allergens aren’t among those listed' : 'No allergens are listed'} in this entry. Always check the pack.</span></div>
      )}
      {p.warning && <div className="notice" role="alert"><AlertTriangle size={18} style={{ flex: 'none' }} /><span>{p.warning} Compare with the pack.</span></div>}

      {p.usable ? (
        <>
          <div className="card col" style={{ gap: 14 }}>
            <div className="between" style={{ alignItems: 'flex-end' }}>
              <div><span className="hero-num" style={{ fontSize: 64 }}>{fmt(food.n.kcal)}</span> <span className="unit">kcal</span></div>
              <Stepper value={amount} step={amount < 50 ? 5 : 10} min={5} max={1000} label="amount" format={(v) => `${Math.round(v)} ${p.unit}`} onChange={setAmount} />
            </div>
            <div className="tiny muted">{p.servingKnown ? `One serving or pack: ${p.serving} ${p.unit}` : `No serving size on record. Set how much you had.`}</div>
            <div className="chips">
              {SLOTS.map((s) => (
                <button key={s.id} className={`chip ${slot === s.id ? 'dark' : 'soft'}`} aria-pressed={slot === s.id} onClick={() => setSlot(s.id)}>{s.label}</button>
              ))}
            </div>
            <button className="btn btn-primary block" onClick={add}>Add to {SLOTS.find((s) => s.id === slot).label}</button>
          </div>

          <div className="card">
            <div className="between" style={{ marginBottom: 6 }}><span className="small bold">Per 100 {p.unit}</span><Verdict p={p} /></div>
            {ROWS.map(([k, l, u]) => (
              <div key={k} className="kv">
                <span style={l.startsWith('of') ? { paddingLeft: 12 } : undefined}>{l}</span>
                <span style={p.high.includes(k) ? { color: '#9f2a21' } : undefined}>{p.values[k] == null ? 'not listed' : `${fmt(p.values[k], k === 'kcal' || k === 'sodium' ? 0 : 1)} ${u}${p.high.includes(k) ? ' · high' : ''}`}</span>
              </div>
            ))}
            <div className="tiny muted" style={{ marginTop: 8, lineHeight: 1.5 }}>
              {p.verdict ? '“High” uses UK Food Standards Agency limits. ' : ''}{p.mine ? 'You entered these values from the label.' : 'Data: Open Food Facts, typed in by volunteers.'}{p.nutriscore ? ` Nutri-Score ${p.nutriscore}.` : ''}
            </div>
          </div>

          {better.length > 0 && (
            <div>
              <div className="section-title">Better options</div>
              <div className="card list" style={{ padding: '4px 16px' }}>
                {better.map((b) => (
                  <ProductRow key={b.code} p={b} note={`Not high in ${p.high.filter((k) => !b.high.includes(k)).map((k) => LIGHT_LABEL[k]).join(' or ')}`} onClick={() => nav(`/product/${b.code}`)} />
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="card empty">
            <b>No nutrition values for this pack</b>
            <span>Open Food Facts knows the product, but nobody has added its values. Scan the label and the app will remember them.</span>
            <button className="btn btn-primary sm" onClick={teach}><Tag size={16} /> Scan its label</button>
          </div>
          {same.length > 0 && (
            <div>
              <div className="section-title">Looks like the same product</div>
              <div className="card list" style={{ padding: '4px 16px' }}>
                {same.map((b) => <ProductRow key={b.code} p={b} onClick={() => nav(`/product/${b.code}`)} />)}
              </div>
              <div className="tiny muted" style={{ marginTop: 8 }}>Matched by name. Check that it’s the same variety.</div>
            </div>
          )}
        </>
      )}

      {p.usable && !p.mine && <button className="btn btn-light block" onClick={teach}><Tag size={16} /> Values wrong? Scan the label</button>}
      {p.mine && <button className="btn btn-light block" onClick={() => { dispatch({ type: 'FORGET_PRODUCT', code: p.code }); showToast('Your entry was removed') }}><Trash2 size={16} /> Remove my entry</button>}
    </div>
  )
}
