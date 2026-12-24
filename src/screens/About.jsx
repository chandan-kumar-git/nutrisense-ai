import { useState } from 'react'
import { TopBar, FoodImg } from '../components/ui'
import CREDITS from '../data/photoCredits.json'
import { FOOD_BY_ID } from '../data/foods'

const PHASES = ['Problem identification & research', 'Dataset & knowledge preparation', 'AI / model development', 'Recommendation engine', 'Application development', 'Testing, evaluation & presentation']

const REPO = 'https://github.com/chandan-kumar-git/nutrisense-ai'

export default function About() {
  const [licences, setLicences] = useState('')
  const showLicences = () => fetch(`${import.meta.env.BASE_URL}licenses.txt`).then((r) => r.text()).then(setLicences, () => setLicences('Could not load the licences.'))
  return (
    <div className="screen no-nav">
      <TopBar title="About the project" />
      <div className="card-dark">
        <div className="tiny" style={{ color: 'var(--lime)', fontWeight: 800, letterSpacing: '.06em' }}>INTERDISCIPLINARY DESIGN PROJECT · P020</div>
        <div style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.2, marginTop: 6 }}>AI Nutrition Detection and Diet Suggestion using Deep Learning</div>
        <div className="small" style={{ marginTop: 8, opacity: 0.85 }}>Mentor: Dr. Vivek Sharma</div>
      </div>

      <div className="card small" style={{ lineHeight: 1.6 }}>
        <b>The problem.</b> Nutrition needs vary, but diet advice is often generic. People log food yet still can’t tell whether their intake meets their needs. The gap isn’t calorie counting; it’s turning data into a decision.
      </div>

      <div className="card small" style={{ lineHeight: 1.6 }}>
        <b>Made by Chandan Kumar.</b> Design, data, model training, app and testing.
      </div>

      <div className="section-title">Delivery plan</div>
      <div className="card">
        {PHASES.map((p, i) => (
          <div key={p} className="row" style={{ padding: '8px 0', borderBottom: i < PHASES.length - 1 ? '1px dashed var(--line)' : 0 }}>
            <span className="list-ic" style={{ width: 30, height: 30, borderRadius: 10, fontWeight: 800, fontSize: 12, background: i < 5 ? 'var(--lime)' : 'var(--chip)' }}>{String(i + 1).padStart(2, '0')}</span>
            <span className="small bold grow">{p}</span>
          </div>
        ))}
      </div>
      <div className="section-title">Photo credits</div>
      <div className="card" style={{ padding: '4px 16px' }}>
        <div className="list">
          {Object.entries(CREDITS)
            .filter(([id]) => FOOD_BY_ID[id])
            .map(([id, c]) => (
              <a key={id} className="list-row" href={c.source} target="_blank" rel="noreferrer">
                <FoodImg id={id} size={40} round alt="" />
                <span className="grow" style={{ minWidth: 0 }}>
                  <span className="small bold" style={{ display: 'block' }}>{FOOD_BY_ID[id].name}</span>
                  <span className="tiny muted ellipsis" style={{ display: 'block' }}>
                    {c.author} · {c.license} · Wikimedia Commons
                  </span>
                </span>
              </a>
            ))}
        </div>
      </div>
      <div className="section-title">Open source and data</div>
      <div className="card small" style={{ lineHeight: 1.6 }}>
        <p style={{ margin: 0 }}>Packaged products: <a href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer">Open Food Facts</a>, under the <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">Open Database License</a>.</p>
        <p style={{ margin: '8px 0 0' }}>The photo model learned from Wikimedia Commons, Open Images and SohlHealth photos. <a href={`${REPO}/blob/main/ml/vision/photo_credits.csv`} target="_blank" rel="noreferrer">Authors and licences</a>.</p>
        {licences ? <pre className="tiny" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 360, overflow: 'auto', margin: '12px 0 0' }} tabIndex={0}>{licences}</pre>
          : <button className="btn btn-light block" style={{ marginTop: 12 }} onClick={showLicences}>Show software licences</button>}
      </div>
      <div className="boundary" style={{ textAlign: 'center' }}>
        <b>Goal:</b> an understandable, personalised, responsible nutrition assistant, not a clinical diagnosis tool.
      </div>
    </div>
  )
}
