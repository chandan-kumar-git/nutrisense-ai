// The privacy policy. The app shows it, and the build writes the same text to /privacy.html for the app stores.
import { APP_NAME, SUPPORT_EMAIL, SCAN_URL } from './app.js'

export const POLICY_DATE = '24 December 2026'
export const CONTACT_URL = `mailto:${SUPPORT_EMAIL}`
// online = this build offers the optional "Whole plate" photo check
export const policyText = (online) => [
  ['What we collect', 'Profile details (age, sex, height, weight, activity, diet, allergies), meals you log or photograph, water intake and weight entries. We collect only what is needed to estimate nutrition.'],
  ['Why we use it', 'To estimate your energy and nutrient requirements, identify possible gaps and suggest foods and meals. We do not sell your data or use it for advertising.'],
  ['Where it is stored', 'Everything you enter is stored on this device only. There is no account, and the app is excluded from Android’s automatic cloud backup. ' + (online ? 'Photos are analysed on the device unless you choose “Whole plate” (below), and are not kept after the scan.' : 'We run no server. Photos are analysed on the device, are never uploaded, and are not kept after the scan.')],
  ...(online ? [['Optional online photo check', 'This is off until you turn it on, and only people aged 18 and over can. If you choose “Whole plate”, each food photo you take in the scanner is made smaller, stripped of hidden details such as location, and sent encrypted to our photo checker on Cloudflare Workers AI, which may process it outside your country. An AI model names the foods and the answer comes back. We don’t store or log the photo, and Cloudflare states that it doesn’t keep it or use it to train AI. As with any internet service, Cloudflare sees your internet address, which is used to limit misuse. Your profile and diary are not sent. Photos of barcodes and labels are never sent. Turn it off at any time in Profile > Food photos.']] : []),
  ['What leaves the device', 'Common Indian products are found in a list inside the app. If a barcode isn’t there with its values, its number is sent to Open Food Facts (openfoodfacts.org), a public food database, which also sees your internet address, as any website does. Product photos load from there too. Your profile and meals are not sent' + (online ? '' : ', and neither are your photos') + '. If you use voice input, your phone’s or browser’s own speech service turns the audio into text and may process it online. If you export your data, the file goes only where you choose to save or share it.'],
  ['Permissions', 'Camera: to scan food, barcodes and labels. Microphone: only while you use voice input. Notifications: only if you turn on meal reminders. Internet: for product lookups' + (online ? ' and the optional online photo check' : '') + '. You can refuse any of them and still log food by hand.'],
  ['Keeping and deleting data', 'Your data stays on the device until you delete it. Profile > Privacy & data > Delete all erases everything at once, and uninstalling the app does the same. We hold no copy.'],
  ['Your rights (DPDP Act, 2023)', 'You can access, correct, export and erase your data at any time, and withdraw consent. Withdrawing consent pauses the app: nothing is analysed until you consent again, and you can still export or erase your data. The app has no analytics or tracking.'],
  ['Medical disclaimer', `${APP_NAME} provides general nutrition information for healthy adults. It is not a medical device and does not diagnose, treat, cure or prevent any medical condition, and it does not replace advice from a doctor or registered dietitian. Do not change medication or a prescribed diet based on this app. If you are pregnant, breastfeeding, under 18, or managing a medical condition, consult a professional.`],
  ['Responsible AI', 'Food recognition and portion estimates can be wrong. Every photo result shows a confidence score, says when it is unsure, and can be corrected. Recommendations are explainable: the app shows which nutrient gap each suggestion targets.'],
  ['Children', 'The app is intended for users aged 13 and over. Users under 18 should use it with a parent or guardian.'],
  ['Contact', `Questions, requests or complaints about privacy: ${SUPPORT_EMAIL}`],
]

export const POLICY = policyText(!!SCAN_URL)

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
export const policyPage = () => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Privacy policy · ${APP_NAME}</title>
<style>
body{margin:0;background:#f3f4f0;color:#121412;font:17px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:680px;margin:0 auto;padding:40px 20px 64px}
h1{font-size:32px;line-height:1.15;margin:0 0 4px}h2{font-size:19px;margin:28px 0 4px}p{margin:0}
.when{color:#5d625b}a{color:#2f6b17}
</style>
</head>
<body>
<main>
<h1>Privacy policy</h1>
<p class="when">${APP_NAME} · ${POLICY_DATE}</p>
${POLICY.map(([t, d]) => `<h2>${esc(t)}</h2>\n<p>${esc(d)}</p>`).join('\n')}
<p><a href="${CONTACT_URL}">${SUPPORT_EMAIL}</a></p>
</main>
</body>
</html>
`
