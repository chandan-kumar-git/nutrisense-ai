# Online photo check

A small Cloudflare Worker behind the app's optional "Whole plate" choice. It gets one photo, asks an open vision model (Gemma 4) which foods from the app's list are on the plate, and returns their names. Photos are not logged or stored.

The app works without it. If the Worker is down, slow or over its daily allowance, the app names the dish with its own model.

## Put it online (free plan, no card)

1. Make an account at dash.cloudflare.com.
2. In this folder: `npx wrangler login`, then `npx wrangler deploy`.
3. Put the printed address in `SCAN_URL` in `src/data/app.js` and rebuild the app. The choice, the privacy policy and the model card then include the online check.

## Limits

- The free plan gives 10,000 Neurons a day for the whole account. When they run out, requests fail until the next day and nothing is charged. One photo uses 10 to 15, so about 650 to 900 photos a day.
- 8 photos a minute per internet address. This is approximate.
- The food list and the question are fixed in the Worker, so it can't be used as a general chatbot.
- To use another model, change `MODEL` in `wrangler.jsonc`.

## Measure it

`node server/check.mjs <address> <folder>` sends photos sorted in folders named after the app's dishes and reports how often the right food is in the answer. Do this before you make any accuracy claim.

Measured on 24 December 2026 with 100 test photos, two per dish: the right dish was named in 77. The median answer took about 1 second, the slowest 5% more than 5 seconds. A first version got 72 of the same photos; its wording and answer format were then changed using other photos. It often confuses close relatives, such as kadai paneer and paneer butter masala.

Reasoning is switched off (`enable_thinking: false`). With it on, answers took 20 to 30 seconds and sometimes never came.
