<div align="center">

<img src="docs/brand/wordmark.webp" alt="NutriSense AI" width="100%">

**Snap or log a meal, find out which nutrients you're short on, and get Indian food suggestions that close the gap.**

AI Nutrition Detection and Diet Suggestion using Deep Learning · IDP P020 · Mentor: Dr. Vivek Sharma

[Try it in the browser](https://nutrisense-ai-p020.vercel.app) · [Download the Android APK](https://github.com/chandan-kumar-git/nutrisense-ai/releases/latest/download/NutriSense-AI.apk) (40.7 MB)

<img src="docs/screenshots/desktop.png" alt="NutriSense AI in presentation mode: the phone app with the pipeline, navigator and activity panels" width="100%">

</div>

## What it does

NutriSense is not a calorie counter. It turns a photo or log of a meal into a decision: it estimates your requirements from your profile, finds possible gaps (iron, vitamin D, B12, protein, calcium, fiber…) and recommends specific Indian foods that close them, with the reason shown ("+38% iron").

```
profile → scan / log meal → requirement estimation → gap analysis → recommendations → coaching
```

## Screens

<table>
  <tr>
    <td align="center" width="25%"><img src="docs/screenshots/a03-home.png" width="200" alt="Home"><br><sub><b>Home</b><br>calories, macros, 7-day check</sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/a08-scanresult.png" width="200" alt="Scan result"><br><sub><b>Scan result</b><br>dish, confidence, alternatives</sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/a09-meal.png" width="200" alt="Meal details"><br><sub><b>Meal details</b><br>portions, micronutrients, swaps</sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/a13-nutrients.png" width="200" alt="Nutrient gaps"><br><sub><b>Nutrient profile</b><br>11-nutrient gap analysis</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/a19-coach.png" width="200" alt="AI Coach"><br><sub><b>AI Coach</b><br>English and Hinglish</sub></td>
    <td align="center"><img src="docs/screenshots/a17-plan.png" width="200" alt="Meal plan"><br><sub><b>Meal plan</b><br>7 days, built around your gaps</sub></td>
    <td align="center"><img src="docs/screenshots/a11-progress.png" width="200" alt="Progress"><br><sub><b>Progress</b><br>day to year, score trend</sub></td>
    <td align="center"><img src="docs/screenshots/a15-diary.png" width="200" alt="Food diary"><br><sub><b>Food diary</b><br>grouped by meal</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/a20-goal.png" width="200" alt="Calorie goal"><br><sub><b>Calorie goal</b><br>slider with live macro split</sub></td>
    <td align="center"><img src="docs/screenshots/a21-profile.png" width="200" alt="Profile"><br><sub><b>Profile</b><br>targets, privacy, export</sub></td>
    <td align="center"><img src="docs/screenshots/mobile.png" width="200" alt="Mobile web"><br><sub><b>Mobile web</b><br>full screen on a phone</sub></td>
    <td align="center"><img src="docs/screenshots/a22-product.png" width="200" alt="Packaged product"><br><sub><b>Packaged product</b><br>values, warnings, better options</sub></td>
  </tr>
</table>

## Install the Android app

Direct download: [NutriSense-AI.apk](https://github.com/chandan-kumar-git/nutrisense-ai/releases/latest/download/NutriSense-AI.apk). Allow *Install unknown apps* for your browser or file manager when the phone asks.

From the command line:

```bash
# Linux / macOS / Git Bash
curl -L -o NutriSense-AI.apk https://github.com/chandan-kumar-git/nutrisense-ai/releases/latest/download/NutriSense-AI.apk

# Windows PowerShell
iwr https://github.com/chandan-kumar-git/nutrisense-ai/releases/latest/download/NutriSense-AI.apk -OutFile NutriSense-AI.apk

# install on a phone connected over USB
adb install NutriSense-AI.apk
```

## Features

| Screen | What it does |
|---|---|
| Onboarding | Six steps: about you, body (live BMI), activity, diet and allergies, goal, consent (DPDP-style). Ends with your daily target. |
| Home | Calorie ring and macros, 7-day nutrient check, a meal idea for the next meal, today's meals, water tracker, weekly score |
| Scan | Food, barcode and nutrition-label modes, live camera or photo upload. Shows its confidence, asks when unsure, and says when there is no food |
| Meal details | Small/medium/large portions, 10 micronutrients, smart swaps, add to any meal slot |
| Packaged food | Offline list of Indian products, search that forgives spelling, traffic-light labels, better options, allergy warnings, teach the app a new pack |
| Add food | 100+ Indian foods, "fits my diet" filter, sort by nutrient density, ready-made meals |
| Nutrient profile | 11-nutrient gap analysis (adequate / needs attention / higher priority) with an action plan and food sources |
| AI Coach | Chat in English and Hinglish, 25+ intents, voice input, tappable meal cards, medical-boundary handling |
| Meal plan | 7-day plan optimised for your gaps, swap any meal, grocery list, export |
| Profile and privacy | BMR, TDEE and RDA targets, consent status, working consent withdrawal, JSON data export, erase-all, daily reminders (Android) |
| How the AI works | Steps, measured test results, what is and isn’t AI, limits |

## How it works

Everything runs on the phone except one thing: when a barcode is not in the app’s own list, its number is sent to [Open Food Facts](https://world.openfoodfacts.org). There is no server of ours and no account.

| Part | How it is done | Code |
|---|---|---|
| Naming the dish in a photo | Convolutional network fine-tuned on food photos, run with ONNX Runtime | `src/engine/vision.js`, `ml/vision/` |
| Barcodes | ZXing-C++; two views of the photo must agree | `src/engine/barcode.js` |
| Packaged products | 32,327 Indian products in the app, then Open Food Facts online | `src/services/catalog.js`, `src/services/products.js` |
| Nutrition labels | Tesseract OCR; energy is cross-checked against protein, carbs and fat | `src/engine/ocr.js`, `src/engine/labelParse.js` |
| Daily needs and gaps | Mifflin-St Jeor energy, ICMR-NIN 2020 RDAs, 7-day average | `src/engine/nutrition.js` |
| Meal ideas, 7-day plan, swaps | Ranking by nutrients per calorie, filtered by diet and allergies | `src/engine/recommend.js` |
| Coach | Written rules in English and Hinglish. It is **not** a language model | `src/engine/brain.js`, `src/engine/coach.js` |
| Food values | 125 foods × 14 nutrients | `src/data/foods.js` |

### Food recognition results

EfficientNet-B0, tested once on 2,732 photos that were never used in training:

| | |
|---|---|
| Right on the first guess | **89.6%** |
| Right in the top 3 | 97.1% |
| Dishes it names by itself (otherwise it asks) | 88.8% |
| Right when it names a dish by itself | 94.9% |
| Other photos wrongly given a dish name | 4.1% |

It knows 49 dishes and was trained on 13,659 photos, after 3,730 duplicates were removed. The weakest are chicken curry (44%), rajma (70%), dum aloo (71%), dal makhani (76%). The test photos come from the same public collections as the training photos, so expect lower accuracy on real canteen and home plates; that has not been measured yet. Details: [model card](ml/models/MODEL_CARD.md), [data sources and licences](ml/vision/README.md).

### Packaged food

The app carries 32,327 Indian products from Open Food Facts (ODbL), so common packs work offline and by name. 16,394 have nutrition values that passed consistency checks; the rest are known by name only. For those, the app offers the same product in another pack size, or you scan the label once and it remembers. No list covers every product. Rebuild it with `ml/scripts/build_indian_products.py`.

Barcode reading was tested on 300 generated photos of real Indian product codes with blur, dim light, glare and odd angles: 258 were read correctly, 42 were not read, and none gave a wrong number. All 258 showed nutrition values without internet. These are not photos of real packets, so results on a phone will differ.

### What it does not do

- It names one dish per photo. It does not find several items on a thali or weigh portions; you set the portion.
- 9 foods are computed from the Indian Nutrient Databank. The other 116 were compiled from IFCT 2017 and USDA references without noting each entry. Of 39 we compared with the databank, 22 are within 25% on energy; rich curries, lassi and kheer are much higher than its recipes (`ml/data/knowledge_base/source_check.json`).
- Product data is typed in by volunteers. Check it against the pack, above all for allergies.
- Label reading needs a flat, sharp, well-lit photo. Creased or glossy packs often fail, so every value can be edited before it is saved.
- The nutrient-gap and recommender models in [`ml/`](ml/README.md) were trained on **simulated** users. They are research work and are not used in the app.

> General guidance, not a medical diagnosis.

## Run locally

```bash
git clone https://github.com/chandan-kumar-git/nutrisense-ai.git
cd nutrisense-ai
npm install
npm run dev        # http://localhost:5173
```

On a desktop the app runs inside a phone frame with side panels (pipeline, navigator, and what just ran with real timings). Tap **Explore with a demo profile** to load made-up meals; the app labels them as sample data and can remove them.

Run the tests with `npm test`.

Build the APK yourself:

```bash
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
# -> android/app/build/outputs/apk/debug/app-debug.apk
```

## Design

Light grey ground, white 28px cards, a lime calendar card, lime-to-leaf gradient bars over hatched tracks, huge hairline numerals ("256 KCAL") and a black floating scan button. Type is Urbanist, self-hosted. The food photos are free-licensed images from Wikimedia Commons, credited in the app.

## Team

Interdisciplinary Design Project P020, mentor Dr. Vivek Sharma.

| CSE | Law | Management |
|---|---|---|
| Garveet Singh, Vishwas Ahuja, Chandan Kumar, Reedima | Prerna Singh, Mehak Kamboj | Kushagra Sharma |
