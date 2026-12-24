import { useEffect, useState } from 'react'
import { TopBar } from '../components/ui'
import { FOODS } from '../data/foods'
import { MEALS } from '../data/meals'
import { DISHES } from '../data/dishes'
import { NUTRIENTS } from '../engine/nutrition'
import { onlineOffered } from '../services/plate'
import CHECK from '../../ml/data/knowledge_base/source_check.json'

const STEPS = [
  ['Your profile', 'Age, sex, height, weight, activity, diet, allergies and goal. It stays on this device.'],
  ['The photo', 'Cropped to the centre square, resized to 224×224 and normalised, the same way as in training.'],
  ['Deep learning', 'A convolutional network, pretrained on ImageNet and fine-tuned on food photos, names the dish. It runs on this device.'],
  ['You confirm', 'You pick the variant and the portion. One photo can’t tell weight or what’s inside.'],
  ['Requirements', 'Energy: Mifflin-St Jeor BMR × activity ± goal. Micronutrients: ICMR-NIN 2020 RDAs by age and sex.'],
  ['Gap analysis', '7-day average ÷ requirement: 80% or more is adequate, 50–79% needs attention, below 50% is a higher priority.'],
  ['Suggestions', 'Meals ranked by how much of your gaps they close per calorie, filtered by diet and allergies.'],
]

const METHODS = [
  ['Naming the dish', 'Deep learning', 'Trained convolutional network'],
  ...(onlineOffered ? [['Whole plate photos (optional)', 'Online AI model', 'Gemma 4, a general model by Google, run on Cloudflare. Not trained by us, and its amounts are only a starting point']] : []),
  ['Barcodes', 'ZXing + Open Food Facts', '32,000 Indian products in the app, others online'],
  ['Nutrition labels', 'Tesseract OCR', 'Text recognition, you check the result'],
  ['Needs, gaps and meal ideas', 'Published formulas and rules', 'No machine learning'],
  ['Coach', 'Written rules', 'Keyword matching in English and Hinglish, not a language model'],
]

const p1 = (v) => `${(v * 100).toFixed(1)}%`

export default function HowItWorks() {
  const [m, setM] = useState(null)
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}models/food_classifier.json`).then((r) => r.json()).then(setM).catch(() => {})
  }, [])
  const weak = m && Object.entries(m.recall).filter(([id]) => DISHES[id]).sort((a, b) => a[1] - b[1]).slice(0, 4)
  return (
    <div className="screen no-nav">
      <TopBar title="How the AI works" />
      <div className="card-lime">
        <div style={{ fontSize: 20, fontWeight: 800, lineHeight: 1.2, marginTop: 4 }}>From your plate to a decision</div>
      </div>

      <div className="card">
        {STEPS.map(([t, d], i) => (
          <div key={t} className="row" style={{ alignItems: 'flex-start', gap: 12, padding: '10px 0', borderBottom: i < STEPS.length - 1 ? '1px solid var(--line)' : 0 }}>
            <span className="list-ic" style={{ background: i === 2 ? 'var(--lime)' : 'var(--chip)', fontWeight: 800, fontSize: 13 }}>{i + 1}</span>
            <div>
              <div className="small bold">{t}</div>
              <div className="tiny muted" style={{ lineHeight: 1.5, marginTop: 2 }}>{d}</div>
            </div>
          </div>
        ))}
      </div>

      {m && (
        <>
          <div className="section-title">Food recognition: test results</div>
          <div className="card">
            <div className="kv"><span>Right first time</span><span>{p1(m.test.top1)}</span></div>
            <div className="kv"><span>Right in the top 3</span><span>{p1(m.test.top3)}</span></div>
            <div className="kv"><span>Right when it names a dish itself</span><span>{p1(m.appRule.precision_when_named)}</span></div>
            <div className="kv"><span>Dishes it names without asking</span><span>{p1(m.appRule.dishes_named)}</span></div>
            <div className="kv"><span>Other photos wrongly named</span><span>{p1(m.appRule.non_dishes_wrongly_named)}</span></div>
            <div className="kv"><span>Test photos, never used in training</span><span>{m.test.n.toLocaleString('en-IN')}</span></div>
            <div className="kv"><span>Training photos</span><span>{m.photos.train.toLocaleString('en-IN')}</span></div>
            <div className="kv"><span>Dishes it knows</span><span>{Object.keys(DISHES).length}</span></div>
            <div className="kv"><span>Network</span><span>{m.backbone === 'efficientnet_b0' ? 'EfficientNet-B0' : 'MobileNetV3-Large'}</span></div>
            <div className="tip small" style={{ background: '#fff4cc', borderRadius: 12, padding: 10, marginTop: 10, lineHeight: 1.5 }}>
              The test photos come from the same public collections as the training photos. Expect lower accuracy on your own plates. Weakest dishes: {weak.map(([id, r]) => `${DISHES[id].name} (${Math.round(r * 100)}%)`).join(', ')}.
            </div>
          </div>
        </>
      )}

      <div className="section-title">What is AI here, and what isn’t</div>
      <div className="card">
        {METHODS.map(([t, how, d]) => (
          <div key={t} className="kv" style={{ alignItems: 'flex-start' }}>
            <span>{t}</span>
            <span style={{ textAlign: 'right' }}>{how}<span className="tiny muted" style={{ display: 'block', fontWeight: 500 }}>{d}</span></span>
          </div>
        ))}
      </div>

      <div className="section-title">Food data</div>
      <div className="card">
        <div className="kv"><span>Foods</span><span>{FOODS.length}</span></div>
        <div className="kv"><span>Ready-made meals</span><span>{MEALS.length}</span></div>
        <div className="kv"><span>Nutrients tracked</span><span>{NUTRIENTS.length + 3}</span></div>
        <div className="kv"><span>Computed from the Indian Nutrient Databank</span><span>{FOODS.filter((f) => f.source).length}</span></div>
        <div className="kv"><span>Compared with that databank</span><span>{CHECK.summary.compared}</span></div>
        <div className="kv"><span>Energy within 25% of it</span><span>{CHECK.summary.within_25_pct} of {CHECK.summary.compared}</span></div>
        <div className="tiny muted" style={{ marginTop: 8, lineHeight: 1.5 }}>Our rich curries, lassi and kheer are far higher in energy than the databank’s recipes, so they may be overstated for home cooking. The other values were compiled from IFCT 2017 and USDA references without noting each entry, so treat them as approximate.</div>
      </div>

      <div className="section-title">Known limits</div>
      <div className="card col small" style={{ gap: 8, lineHeight: 1.5 }}>
        <div>• On the device it names one dish per photo. For a thali, {onlineOffered ? 'choose “Whole plate”, or ' : ''}scan or search each item.</div>
        <div>• Mixed dishes vary by recipe; values are averages.</div>
        <div>• Product data is typed in by Open Food Facts volunteers. About half the Indian packs in the app have no nutrition values yet; scan the label to add them.</div>
        <div>• RDAs are population estimates for healthy adults, not prescriptions.</div>
        <div>• Missed meals look like gaps.</div>
        <div>• Not validated for pregnancy, children, athletes or clinical conditions.</div>
      </div>
    </div>
  )
}
