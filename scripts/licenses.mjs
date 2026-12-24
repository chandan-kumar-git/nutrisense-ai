// Writes public/licenses.txt: the licence text of every open-source package inside the app.
import fs from 'node:fs'

const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8')).packages
const MIT = (who) => `MIT License\n\nCopyright (c) ${who}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`
const KNOWN = { 'onnxruntime-web': MIT('Microsoft Corporation'), 'onnxruntime-common': MIT('Microsoft Corporation') } // published without a licence file
const texts = new Map()
const missing = []
for (const [path, p] of Object.entries(lock)) {
  if (!path || p.dev || p.optional || p.peer || !fs.existsSync(path)) continue
  const name = path.split('node_modules/').pop()
  const file = fs.readdirSync(path).find((f) => /^(licen[sc]e|copying)/i.test(f))
  const text = file ? fs.readFileSync(`${path}/${file}`, 'utf8').replace(/\r/g, '').trim() : KNOWN[name]
  if (!text) missing.push(`${name} (${p.license})`)
  const key = text || `Licence: ${p.license}`
  texts.set(key, [...(texts.get(key) || []), `${name} ${p.version}`])
}
const apache = fs.readFileSync('node_modules/tesseract.js/LICENSE.md', 'utf8').replace(/\r/g, '').trim()
texts.set(apache, [...(texts.get(apache) || []), 'Tesseract OCR and its English data (Google)', 'ZXing-C++ (its authors)', 'AndroidX libraries (The Android Open Source Project)'])
fs.writeFileSync('public/licenses.txt', [...texts].map(([t, names]) => `${names.join('\n')}\n\n${t}`).join(`\n\n${'-'.repeat(40)}\n\n`) + '\n')
console.log(`${[...texts.values()].flat().length} packages, ${texts.size} licence texts`, missing.length ? `| no text: ${missing.join(', ')}` : '')
