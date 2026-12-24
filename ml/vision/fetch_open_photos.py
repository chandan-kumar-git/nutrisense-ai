"""
Zaykly · IDP P020: downloads food photos that each carry their own open licence.

Two sources, and the author, page and licence of every photo are written to credits.csv:
  Open Images V7      photos listed as CC BY 2.0, labels checked by people
  Wikimedia Commons   photos in dish categories, only CC0, public domain, CC BY and CC BY-SA

Usage
  python vision/fetch_open_photos.py openimages --labels <folder with the csv files> --raw <folder>
  python vision/fetch_open_photos.py commons --raw <folder>

Label files (https://storage.googleapis.com/openimages/...), saved under these names:
  cls.csv     v7/oidv7-class-descriptions.csv
  va-lab.csv  v7/oidv7-val-annotations-human-imagelabels.csv     va-img.csv  2018_04/validation/validation-images-with-rotation.csv
  te-lab.csv  v7/oidv7-test-annotations-human-imagelabels.csv    te-img.csv  2018_04/test/test-images-with-rotation.csv
  tr-lab.csv  v5/train-annotations-human-imagelabels-boxable.csv tr-img.csv  2018_04/train/train-images-boxable-with-rotation.csv
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import random
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

AGENT = {"User-Agent": "food-photo-fetch/1.0"}
SIDE = 320  # photos are stored with this short side; training uses 224

# Open Images label -> app class
OPEN_IMAGES = {
    "Hamburger": "burger", "Cheeseburger": "burger", "Veggie burger": "burger", "Pizza": "pizza", "Sicilian pizza": "pizza",
    "Salad": "salad", "Caesar salad": "salad", "Greek salad": "salad", "Spinach salad": "salad", "Garden salad": "salad",
    "Ice cream": "ice_cream", "Gelato": "ice_cream", "Fried rice": "fried_rice", "Thai fried rice": "fried_rice", "Yeung chow fried rice": "fried_rice",
    "French fries": "fries", "Omelette": "omelette", "Pasta": "pasta", "Spaghetti": "pasta", "Sandwich": "sandwich", "Ham and cheese sandwich": "sandwich",
    "Fried noodles": "noodles", "Chow mein": "noodles", "Chinese noodles": "noodles", "Biryani": "biryani", "Pakora": "pakora", "Momo": "momos",
}
# with one of these the photo is a poor example of its class
CONFUSING = {"Fruit salad", "Pasta salad", "Potato salad", "Egg salad", "Noodle soup", "Soup", "Ramen", "Pho", "Burrito", "Taco", "Wrap roti", "Hot dog"}
# foods the app has no class for; they teach the model to say "some other food"
OTHER_FOOD = ("Sushi", "Taco", "Soup", "Cake", "Cookie", "Doughnut", "Pancake", "Steak", "Burrito", "Croissant", "Waffle", "Fruit", "Vegetable", "Bread", "Seafood", "Cheese",
              "Egg", "Cupcake", "Hot dog", "Oyster", "Strawberry", "Banana", "Apple", "Cocktail", "Muffin", "Roast chicken", "Barbecue", "Noodle soup", "Chocolate", "Breakfast")
# close to one of our dishes, so not fair as "other food"
TOO_CLOSE = {"Curry", "Rice", "Flatbread", "Naan", "Roti", "Chapati", "Indian cuisine", "Steamed rice", "White rice", "Kebab", "Dumpling", "Fried food", "Tea", "Red curry", "Paratha",
             "Roti prata", "Korma", "Raita", "Tandoori chicken", "Chicken tikka", "Falafel", "Noodle", "Lassi", "Masala chai", "Gravy", "Stew", "Milkshake", "Frozen dessert"}
FOODISH = re.compile(r"food|dish|cuisine|drink|dessert|fruit|vegetable|tableware|plate|bowl|cup|meal|ingredient|bread|cake|restaurant|kitchen|baking|snack|beverage|breakfast|lunch|dinner|brunch|"
                     r"cook|recipe|produce|meat|cheese|rice|noodle|soup|salad|sandwich|coffee|tea\b|juice|wine|beer|alcohol|sweet|chocolate|spice|herb|market|grocery|supermarket|bakery|buffet|candy|egg|milk", re.I)

# app class -> Commons categories. Not the chutneys: those photos mostly show the dosa or idli beside them.
COMMONS = {
    "aloo_gobi": ["Aloo gobi"], "aloo_masala": ["Potato curries of India"], "bhindi": ["Bhindi masala", "Okra dishes of India"], "biryani": ["Biryani", "Hyderabadi biryani"],
    "chai": ["Masala chai", "Chai"], "chicken_curry": ["Chicken curries"], "chole": ["Chana masala"], "chole_bhature": ["Chole bhature"],
    "dal_makhani": ["Dal makhani"], "dal_tadka": ["Dal tadka", "Dal"], "dhokla": ["Dhokla", "Khaman"], "dosa": ["Dosa", "Masala dosa"], "dum_aloo": ["Dum Aloo"],
    "fish_curry": ["Fish curries", "Fish curries of India"], "fried_rice": ["Fried rice"], "ghevar": ["Ghevar"],
    "gulab_jamun": ["Gulab jamun"], "idli": ["Idli"], "jalebi": ["Jalebi"], "kadai_paneer": ["Kadai paneer"], "kathi_roll": ["Kati roll"], "kheer": ["Kheer", "Payasam"], "kulfi": ["Kulfi"],
    "lassi": ["Lassi"], "modak": ["Modak"], "momos": ["Momos"], "mutton_curry": ["Mutton curry"], "naan": ["Naan"], "pakora": ["Pakora"], "palak_paneer": ["Palak paneer"],
    "paneer_butter_masala": ["Shahi paneer"], "pani_puri": ["Panipuri"], "pav_bhaji": ["Pav bhaji"], "poha": ["Poha"], "rajma": ["Rajma"], "ras_malai": ["Rasmalai"], "rice": ["Cooked rice", "Steamed rice"],
    "roti": ["Chapati", "Roti"], "samosa": ["Samosas"], "vada_pav": ["Vada pav"], "omelette": ["Omelettes"], "noodles": ["Chow mein", "Hakka noodles"], "paratha": ["Paratha", "Aloo paratha"],
    "upma": ["Upma"], "hummus": ["Hummus"],
}
OPEN_LICENCE = re.compile(r"^(cc0|public domain|pd\b|cc[ -]by([ -]sa)?[ -]\d)", re.I)


def get(url: str, tries: int = 5) -> bytes:
    for i in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=40).read()
        except urllib.error.HTTPError as e:
            if e.code in (403, 404):
                raise
            time.sleep(max(float(e.headers.get("Retry-After") or 0), 5 * (i + 1)))
        except OSError:
            time.sleep(1.5 * (i + 1))
    raise OSError(url)


def save(job):
    from PIL import Image, ImageOps

    url, path, turn, credit = job
    if path.exists():
        return credit
    try:
        im = Image.open(io.BytesIO(get(url)))
        im.draft("RGB", (SIDE * 2, SIDE * 2))
        im = ImageOps.exif_transpose(im).convert("RGB")
        if turn:
            im = im.rotate(turn, expand=True)
        if min(im.size) < 200:
            return None
        k = SIDE / min(im.size)
        if k < 1:
            im = im.resize((round(im.width * k), round(im.height * k)), Image.BICUBIC)
        path.parent.mkdir(parents=True, exist_ok=True)
        im.save(path, quality=90)
        return credit
    except Exception:  # noqa: BLE001 - one missing photo must not stop the download
        return None


def run(jobs, out: Path, workers: int):
    with ThreadPoolExecutor(workers) as ex:
        done = [c for c in ex.map(save, jobs) if c]
    write_credits(done, len(jobs), out)


def write_credits(done, asked: int, out: Path):
    with open(out / "credits.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["file", "class", "author", "licence", "page"])
        w.writerows(sorted(done))
    n = defaultdict(int)
    for c in done:
        n[c[1]] += 1
    print(f"{len(done)} of {asked} photos |", dict(sorted(n.items())))


def open_images(labels: Path, out: Path, per_class: int, seed: int) -> None:
    names = {r[0]: r[1] for r in csv.reader(open(labels / "cls.csv", encoding="utf8"))}
    rng = random.Random(seed)
    picked = defaultdict(list)
    for split, folder in (("va", "validation"), ("te", "test"), ("tr", "train")):
        tags = defaultdict(set)
        with open(labels / f"{split}-lab.csv", encoding="utf8") as f:
            next(f)
            for line in f:
                i, _, lab, conf = line.rstrip().split(",")[:4]
                if conf[0] == "1":
                    tags[i].add(names.get(lab, "?"))
        for i, t in tags.items():
            cls = {OPEN_IMAGES[x] for x in t if x in OPEN_IMAGES}
            if len(cls) == 1 and not t & CONFUSING:
                picked[cls.pop()].append((folder, i))
            elif not cls and not t & TOO_CLOSE:
                kinds = [x for x in OTHER_FOOD if x in t]
                if kinds:
                    picked["other_food:" + rng.choice(kinds)].append((folder, i))
                elif folder != "train" and len(t) >= 3 and not any(FOODISH.search(x) for x in t):
                    picked["not_food"].append((folder, i))
    want = {}
    for c in sorted(picked):
        base, _, kind = c.partition(":")
        n = per_class if not kind else -(-per_class // len(OTHER_FOOD)) + 4
        for key in rng.sample(sorted(picked[c]), min(n, len(picked[c]))):
            want[key] = base
    jobs = []
    for split, folder in (("va", "validation"), ("te", "test"), ("tr", "train")):
        with open(labels / f"{split}-img.csv", encoding="utf8", newline="") as f:
            for r in csv.DictReader(f):
                c = want.get((folder, r["ImageID"]))
                if c and r["License"].startswith("https://creativecommons.org/licenses/by/2.0"):
                    name = f"{r['ImageID']}.jpg"
                    jobs.append((f"https://open-images-dataset.s3.amazonaws.com/{folder}/{name}", out / c / name, float(r["Rotation"] or 0), (name, c, r["Author"], "CC BY 2.0", r["OriginalLandingURL"])))
    run(jobs, out, 24)


def commons(out: Path, per_class: int) -> None:
    def api(**p):
        time.sleep(1.5)      # one request at a time with a pause, as Wikimedia asks
        q = json.loads(get("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode({"action": "query", "format": "json", **p}), tries=8))
        if "error" in q:
            raise SystemExit(f"Wikimedia Commons refused: {q['error']}")
        return q

    def files(cat: str):
        p, found = {}, []
        while True:
            q = api(generator="categorymembers", gcmtitle="Category:" + cat, gcmtype="file", gcmlimit=50, prop="imageinfo", iiprop="url|mime|extmetadata", iiurlwidth=500,
                    iiextmetadatafilter="LicenseShortName|Artist", **p)
            for x in q.get("query", {}).get("pages", {}).values():
                info = (x.get("imageinfo") or [{}])[0]
                lic = info.get("extmetadata", {}).get("LicenseShortName", {}).get("value", "")
                if info.get("mime") == "image/jpeg" and OPEN_LICENCE.match(lic):
                    who = re.sub(r"<[^>]+>|\s+", " ", info["extmetadata"].get("Artist", {}).get("value", "unknown")).strip()[:80]
                    found.append((x["pageid"], info.get("thumburl") or info["url"], who, lic, info["descriptionurl"]))
            if "continue" not in q or len(found) >= per_class:
                return found
            p = q["continue"]

    def subcats(cat: str):
        q = api(list="categorymembers", cmtitle="Category:" + cat, cmtype="subcat", cmlimit=50)
        skip = re.compile(r"video|making|preparation|cook|people|shop|restaurant|vendor|seller|stall|maker|packag|by country|logo|ingredient|history|festival", re.I)
        return [c["title"][9:] for c in q.get("query", {}).get("categorymembers", []) if not skip.search(c["title"])]

    def collect(item):
        cls, cats = item
        seen = {}
        for c in cats:
            for f in files(c):
                seen.setdefault(f[0], f)
        for c in cats:       # one level down only if the dish still has few photos
            for s in subcats(c) if len(seen) < per_class // 3 else []:
                for f in files(s) if len(seen) < per_class // 2 else []:
                    seen.setdefault(f[0], f)
        return cls, list(seen.values())[:per_class]

    # the lists are saved as they come, so a stopped run does not ask Wikimedia again
    cache = out / "list.json"
    found = json.loads(cache.read_text(encoding="utf8")) if cache.exists() else {}
    work = []
    with ThreadPoolExecutor(4) as ex:
        for item in COMMONS.items():
            c = item[0]
            if c not in found:
                found[c] = collect(item)[1]
                cache.write_text(json.dumps(found), encoding="utf8")
            work += [(i, ex.submit(save, (u, out / c / f"{i}.jpg", 0, (f"{i}.jpg", c, who, lic, page)))) for i, u, who, lic, page in found[c]]
            print(c, len(found[c]), flush=True)
        count = defaultdict(int)
        for i, _ in work:
            count[i] += 1
        done = []
        for i, w in work:
            credit = w.result()
            if credit and count[i] == 1:
                done.append(credit)
            elif credit:      # filed under two dishes: it shows both, so it is no use for either
                (out / credit[1] / credit[0]).unlink(missing_ok=True)
    write_credits(done, len(work), out)


def main() -> None:
    ap = argparse.ArgumentParser(description="Download openly licensed food photos")
    ap.add_argument("source", choices=["openimages", "commons"])
    ap.add_argument("--raw", type=Path, required=True)
    ap.add_argument("--labels", type=Path)
    ap.add_argument("--per-class", type=int, default=620)
    ap.add_argument("--seed", type=int, default=2026)
    a = ap.parse_args()
    out = a.raw / a.source
    out.mkdir(parents=True, exist_ok=True)
    if a.source == "openimages":
        open_images(a.labels, out, a.per_class, a.seed)
    else:
        commons(out, min(a.per_class, 200))


if __name__ == "__main__":
    main()
