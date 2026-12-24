<div align="center">

<img src="docs/brand/wordmark.webp" alt="Zaykly" width="100%">

**Snap or log a meal, find out which nutrients you're short on, and get Indian food suggestions that close the gap.**

AI Nutrition Detection and Diet Suggestion using Deep Learning · IDP P020 · Mentor: Dr. Vivek Sharma

[Try it in the browser](https://nutrisense-ai-p020.vercel.app) · [Download the Android APK](https://github.com/chandan-kumar-git/nutrisense-ai/releases/latest/download/Zaykly.apk) (41 MB)

<img src="docs/screenshots/desktop.png" alt="Zaykly in presentation mode: the phone app with the pipeline, navigator and activity panels" width="100%">

</div>

## What it does

Zaykly is not a calorie counter. It turns a photo or log of a meal into a decision: it estimates your requirements from your profile, finds possible gaps (iron, vitamin D, B12, protein, calcium, fiber…) and recommends specific Indian foods that close them, with the reason shown ("+38% iron").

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

<img src="docs/screenshots/tablet.png" alt="Zaykly on a tablet: side menu and two columns" width="100%">

## Install the Android app

Direct download: [Zaykly.apk](https://github.com/chandan-kumar-git/nutrisense-ai/releases/latest/download/Zaykly.apk). Allow *Install unknown apps* for your browser or file manager when the phone asks.

From the command line:

```bash
# Linux / macOS / Git Bash
curl -L -o Zaykly.apk https://github.com/chandan-kumar-git/nutrisense-ai/releases/latest/download/Zaykly.apk

# Windows PowerShell
iwr https://github.com/chandan-kumar-git/nutrisense-ai/releases/latest/download/Zaykly.apk -OutFile Zaykly.apk

# install on a phone connected over USB
adb install Zaykly.apk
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
| Profile and privacy | BMR, TDEE and RDA targets, consent withdrawal, JSON export and restore, erase-all, daily reminders (Android), [privacy policy](https://nutrisense-ai-p020.vercel.app/privacy.html) |
| Tablets | Side menu and columns on Fire tablets and other large screens |
| How the AI works | Steps, measured test results, what is and isn’t AI, limits |

## How it works

Everything runs on the phone except two things. When a barcode is not in the app’s own list, its number is sent to [Open Food Facts](https://world.openfoodfacts.org). And if the user turns on “Whole plate”, food photos are sent to an online model. There is no account.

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

MobileNetV3-Large, tested on 3,231 photos that were never used in training:

| | |
|---|---|
| Right on the first guess | **78.7%** |
| Right in the top 3 | 90.2% |
| Dishes it names by itself (otherwise it asks) | 61.8% |
| Right when it names a dish by itself | 95.2% |
| Other photos wrongly given a dish name | 3.8% |

It knows 55 dishes and was trained on 16,168 photos, after 3,318 near-copies were removed. Results depend on the photo: 88.3% on the SohlHealth set, 70.7% on Open Images and 64.6% on Wikimedia Commons, whose photos look most like everyday ones. The weakest dishes are upma (14%, only 14 test photos), dal tadka (50%), hummus (50%) and paneer butter masala (53%). Accuracy on real canteen and home plates has not been measured.

Version 2.0 reported 89.6% on easier photos. Some of its training photos had no clear licence, so this model was trained again without them. On 1,064 Commons and Open Images test photos of the 49 dishes both know, version 2.0 gets 55.3% right and this one 67.4%.

Details: [model card](ml/models/MODEL_CARD.md), [data sources and licences](ml/vision/README.md), [photo credits](ml/vision/photo_credits.csv).

### Whole plate (optional)

The user can choose to have food photos checked by an open online model, Gemma 4, which can find several foods on one plate. The code is in [`server/`](server/README.md): a small Cloudflare Worker on the free plan. It is only offered to adults who agree to send the photo, and the app falls back to its own model when the online check fails. On 100 test photos it named the right dish in 77; the model in the app got 67 of the same photos. Its instructions were changed once after a first run on those photos (72 right), so 77 may be slightly high.

### Packaged food

The app carries 32,327 Indian products from Open Food Facts (ODbL), so common packs work offline and by name. 16,394 have nutrition values that passed consistency checks; the rest are known by name only. For those, the app offers the same product in another pack size, or you scan the label once and it remembers. No list covers every product. Rebuild it with `ml/scripts/build_indian_products.py`.

Barcode reading was tested on 300 generated photos of real Indian product codes with blur, dim light, glare and odd angles: 258 were read correctly, 42 were not read, and none gave a wrong number. All 258 showed nutrition values without internet. These are not photos of real packets, so results on a phone will differ.

### What it does not do

- The model in the app names one dish per photo. It does not find several items on a thali or weigh portions; you set the portion.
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

The store bundle uses the id `com.zaykly.app` and needs your own `android/keystore.properties`.

### Release a new version

```bash
npm run release -- 2.2.0 "What changed"
```

This pulls the latest code, runs the tests, builds the APK and the signed Amazon and Google Play files, pushes, and publishes the APK on GitHub. The version number lives in `package.json` and is used everywhere. The website updates after every push to `main`. Store files are uploaded by hand in the store console. `--build-only` stops before anything is published.

## Design

Light grey ground, white 28px cards, a lime calendar card, lime-to-leaf gradient bars over hatched tracks, huge hairline numerals ("256 KCAL") and a black floating scan button. Type is Urbanist, self-hosted. The food photos are free-licensed images from Wikimedia Commons, credited in the app.

## Team

Interdisciplinary Design Project P020, mentor Dr. Vivek Sharma.

| CSE | Law | Management |
|---|---|---|
| Garveet Singh, Vishwas Ahuja, Chandan Kumar, Reedima | Prerna Singh, Mehak Kamboj | Kushagra Sharma |
