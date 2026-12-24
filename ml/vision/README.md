# Food image classifier

Names the dish in a photo. It is trained on real photos and runs inside the app with ONNX Runtime, so photos never leave the phone.

Results are in [`../models/MODEL_CARD.md`](../models/MODEL_CARD.md) (section 3) and `../reports/vision_metrics.json`. Both are written by the training script, not by hand.

## What it knows

55 dishes, listed in `../data/knowledge_base/scan_classes.json`, plus two reject classes: `other_food` and `not_food`. The app does not name a dish when the photo falls into those or when confidence is low.

It gives one label per photo. It does not find several items on one plate and it does not weigh portions.

## Photo sources

| Source | Used for | Licence |
|---|---|---|
| [Wikimedia Commons](https://commons.wikimedia.org) dish categories | almost every dish | per photo: CC0, public domain, CC BY or CC BY-SA |
| [Open Images V7](https://storage.googleapis.com/openimages/web/index.html) | pizza, burger, salad, fries, pasta, sandwich, noodles, ice cream and others; `other_food`; `not_food` | listed per photo as CC BY 2.0 |
| [SohlHealth/enhanced-indian-food-classification](https://huggingface.co/datasets/SohlHealth/enhanced-indian-food-classification) | most Indian dishes | CC BY 4.0, as stated by its publisher |

`photo_credits.csv` lists the author, page and licence of every Commons and Open Images photo used. The photos themselves are not in this repository.

**What is still uncertain.** The SohlHealth set states CC BY 4.0 but does not say where its photos came from. We could not check that further. The networks start from ImageNet weights published by torchvision.

**Removed in version 2.1.** Food-101 (no licence for the photos), The Massive Indian Food Dataset (labelled CC0, but its page says the photos were scraped from Google Images), Imagenette and the indoor scenes set (research photos).

## Train it again

```bash
pip install -r requirements.txt torch torchvision pillow pyarrow onnx onnxruntime
python vision/fetch_open_photos.py commons --raw <raw>
python vision/fetch_open_photos.py openimages --raw <raw> --labels <folder with the label files>
# and the SohlHealth parquet files in <raw>/sohl
python vision/prepare_dataset.py --raw <raw>
python vision/photo_credits.py --raw <raw>    # who took each photo
python vision/train_food_classifier.py        # about 30 minutes on a 4 GB RTX 3050
python -m nutrisense_ml.report                # refreshes the model card
```

`prepare_dataset.py` removes copies before splitting. The public sets contain the same photo many times over, and a copy in both train and test would inflate the score.

`train_food_classifier.py` trains MobileNetV3-Large and EfficientNet-B0, keeps the better one on validation photos, calibrates its confidence, scores it once on the test photos, and writes the ONNX file the app loads (`public/models/`).

## Next step

Photograph 200 or more real canteen and home plates, with consent, and score the model on them before adding any to training. That is the number that matters, and it does not exist yet.
