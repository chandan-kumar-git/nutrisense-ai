# Food image classifier

Names the dish in a photo. It is trained on real photos and runs inside the app with ONNX Runtime, so photos never leave the phone.

Results are in [`../models/MODEL_CARD.md`](../models/MODEL_CARD.md) (section 3) and `../reports/vision_metrics.json`. Both are written by the training script, not by hand.

## What it knows

49 dishes, listed in `../data/knowledge_base/scan_classes.json`, plus two reject classes: `other_food` and `not_food`. The app does not name a dish when the photo falls into those or when confidence is low.

It gives one label per photo. It does not find several items on one plate and it does not weigh portions.

## Photo sources

| Source | Used for | Licence |
|---|---|---|
| [SohlHealth/enhanced-indian-food-classification](https://huggingface.co/datasets/SohlHealth/enhanced-indian-food-classification) | most Indian dishes | CC BY 4.0 |
| [bharat-raghunathan/indian-foods-dataset](https://huggingface.co/datasets/bharat-raghunathan/indian-foods-dataset) | 12 Indian dishes | CC0 |
| [ethz/food101](https://huggingface.co/datasets/ethz/food101), part of it | pizza, burger, salads, `other_food` | none stated; the photos come from Foodspotting |
| [frgfm/imagenette](https://huggingface.co/datasets/frgfm/imagenette) | `not_food` | Apache 2.0 |
| [keremberke/indoor-scene-classification](https://huggingface.co/datasets/keremberke/indoor-scene-classification) | `not_food` | MIT |

Food-101 states no licence for its photos, so treat this model as coursework and research. Check the rights, or retrain without that source, before any commercial use. The photos themselves are not in this repository.

Not covered, because the parts of Food-101 used here do not contain them: fries, omelette, pasta, sandwich, salmon.

## Train it again

```bash
pip install -r requirements.txt torch torchvision pillow pyarrow onnx onnxruntime
python vision/prepare_dataset.py --raw <folder with sohl/ bharat/ f101/ neg/>
python vision/train_food_classifier.py        # about 25 minutes on a 4 GB RTX 3050
python -m nutrisense_ml.report                # refreshes the model card
```

`prepare_dataset.py` removes copies before splitting. The public sets contain the same photo many times over, and a copy in both train and test would inflate the score.

`train_food_classifier.py` trains MobileNetV3-Large and EfficientNet-B0, keeps the better one on validation photos, calibrates its confidence, scores it once on the test photos, and writes the ONNX file the app loads (`public/models/`).

## Next step

Photograph 200 or more real canteen and home plates, with consent, and score the model on them before adding any to training. That is the number that matters, and it does not exist yet.
