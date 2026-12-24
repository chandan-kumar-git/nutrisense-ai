"""
NutriSense AI · IDP P020: builds the photo dataset for the food classifier.

Reads the downloaded source files, keeps the classes the app can use, shrinks every photo to
256 px on its short side, removes copies, and writes train/val/test folders.

Why the copies matter: public food sets contain the same photo several times (resized, mirrored,
re-uploaded). If one copy is in train and another in test, the test score is inflated. Photos whose
ImageNet embeddings are almost identical are therefore put in one group, and a group is never split.

Usage
  python vision/prepare_dataset.py --raw <folder with sohl/ bharat/ f101/ neg/> [--workers 6]
Sources and licences are listed in vision/README.md.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import random
import zipfile
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SIZE = 256

# source label -> app class. Labels that are missing here are not used.
SOHL = {
    "aloo_gobi": "aloo_gobi", "palak_paneer": "palak_paneer", "shahi_paneer": "paneer_butter_masala", "kadai_paneer": "kadai_paneer",
    "ras_malai": "ras_malai", "paani_puri": "pani_puri", "pakode": "pakora", "burger": "burger", "dum_aloo": "dum_aloo", "aloo_masala": "aloo_masala",
    "modak": "modak", "coconut_chutney": "coconut_chutney", "green_chutney": "green_chutney", "butter_naan": "naan", "fish_curry": "fish_curry",
    "jalebi": "jalebi", "idli": "idli", "samosa": "samosa", "rajma_curry": "rajma", "kaathi_rolls": "kathi_roll", "gulab_jamun": "gulab_jamun",
    "chicken_curry": "chicken_curry", "kheer": "kheer", "kulfi": "kulfi", "poha": "poha", "dal_makhani": "dal_makhani", "mutton_curry": "mutton_curry",
    "biryani": "biryani", "chapati": "roti", "ghevar": "ghevar", "fried_rice": "fried_rice", "kebab": "kebab", "masala_dosa": "dosa",
    "bhindi_masala": "bhindi", "dhokla": "dhokla", "chai": "chai", "chole_bhature": "chole_bhature", "pav_bhaji": "pav_bhaji", "momos": "momos",
    "white_rice": "rice", "lassi": "lassi", "chole": "chole", "pizza": "pizza",
}
BHARAT = {
    "biryani": "biryani", "cholebhature": "chole_bhature", "dal": "dal_tadka", "dhokla": "dhokla", "dosa": "dosa", "jalebi": "jalebi",
    "kathiroll": "kathi_roll", "naan": "naan", "pakora": "pakora", "panipuri": "pani_puri", "pavbhaji": "pav_bhaji", "vadapav": "vada_pav",
}
FOOD101 = {
    "pizza": "pizza", "hamburger": "burger", "french_fries": "fries", "fried_rice": "fried_rice", "samosa": "samosa", "omelette": "omelette",
    "ice_cream": "ice_cream", "caesar_salad": "caesar_salad", "greek_salad": "green_salad", "grilled_salmon": "salmon", "hummus": "hummus",
    "club_sandwich": "sandwich", "grilled_cheese_sandwich": "sandwich", "spaghetti_bolognese": "pasta_red", "spaghetti_carbonara": "pasta_white",
}
# too close to one of our classes to be a fair example of "some other food"
FOOD101_SKIP = {"chicken_curry", "dumplings", "gyoza", "frozen_yogurt", "lobster_roll_sandwich", "pulled_pork_sandwich", "garlic_bread", "caprese_salad", "beet_salad", "bread_pudding", "falafel"}
INDOOR_FOOD = ("bakery", "bar", "buffet", "deli", "fastfood", "grocery", "restaurant", "kitchen", "dining", "winecellar", "florist")
OTHER_PER_CLASS = 9      # photos per remaining Food-101 class for "other_food"
MAX_PER_CLASS = 620


def shrink(job):
    """Decode, fix orientation, resize, save. Returns (path, class, source) or None for unreadable files."""
    from PIL import Image, ImageOps

    data, cls, source, out = job
    try:
        im = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
        if min(im.size) < 64:
            return None
        s = SIZE / min(im.size)
        if s < 1:
            im = im.resize((round(im.width * s), round(im.height * s)), Image.BICUBIC, reducing_gap=2.0)
        name = f"{source}_{hashlib.sha1(data).hexdigest()[:16]}.jpg"
        path = Path(out) / cls / name
        im.save(path, quality=88)
        return str(path), cls, source
    except Exception:  # noqa: BLE001 - a corrupt download must not stop the build
        return None


def rows(folder: Path, columns=("image", "label")):
    import pyarrow.parquet as pq

    for f in sorted(folder.glob("*.parquet")):
        pf = pq.ParquetFile(f)
        meta = json.loads(pf.schema_arrow.metadata.get(b"huggingface", b"{}")) if pf.schema_arrow.metadata else {}
        names = meta.get("info", {}).get("features", {}).get("label", {}).get("names")
        for batch in pf.iter_batches(batch_size=64, columns=list(columns)):
            for im, lab in zip(batch.column(0).to_pylist(), batch.column(1).to_pylist()):
                yield im["bytes"], (names[lab] if names and isinstance(lab, int) else lab)


def jobs(raw: Path, out: Path):
    for data, lab in rows(raw / "sohl"):
        if lab in SOHL:
            yield data, SOHL[lab], "sohl", str(out)
    for data, lab in rows(raw / "bharat"):
        if lab in BHARAT:
            yield data, BHARAT[lab], "bharat", str(out)
    other = Counter()
    for data, lab in rows(raw / "f101"):
        if lab in FOOD101:
            yield data, FOOD101[lab], "f101", str(out)
        elif lab not in FOOD101_SKIP and other[lab] < OTHER_PER_CLASS:
            other[lab] += 1
            yield data, "other_food", "f101", str(out)
    for data, _ in rows(raw / "neg"):
        yield data, "not_food", "imagenette", str(out)
    for z in sorted((raw / "neg").glob("*.zip")):
        with zipfile.ZipFile(z) as zf:
            for n in zf.namelist():
                if n.lower().endswith((".jpg", ".jpeg", ".png")) and not any(w in n.lower() for w in INDOOR_FOOD):
                    yield zf.read(n), "not_food", "indoor", str(out)


def embed(paths: list[str]):
    """ImageNet MobileNetV3 embeddings, used only to find copies."""
    import torch
    from PIL import Image
    from torchvision import models, transforms

    dev = "cuda" if torch.cuda.is_available() else "cpu"
    net = models.mobilenet_v3_large(weights=models.MobileNet_V3_Large_Weights.IMAGENET1K_V2)
    net.classifier = torch.nn.Identity()
    net.eval().to(dev)
    tf = transforms.Compose([transforms.Resize(224), transforms.CenterCrop(224), transforms.ToTensor(), transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225])])

    class DS(torch.utils.data.Dataset):
        def __len__(self):
            return len(paths)

        def __getitem__(self, i):
            return tf(Image.open(paths[i]))

    out = []
    with torch.no_grad(), torch.autocast(dev, enabled=dev == "cuda"):
        for x in torch.utils.data.DataLoader(DS(), batch_size=128, num_workers=0):
            x = x.to(dev)
            out.append(torch.nn.functional.normalize((net(x) + net(x.flip(3))).float(), dim=1).cpu())  # mirror-proof
    return torch.cat(out), dev


def group_copies(paths: list[str], threshold: float):
    import torch

    emb, dev = embed(paths)
    parent = list(range(len(paths)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    e = emb.to(dev)
    for s in range(0, len(paths), 1024):
        hits = (e[s:s + 1024] @ e.T > threshold).nonzero().cpu().tolist()
        for a, b in hits:
            if a + s < b:
                parent[find(a + s)] = find(b)
    return [find(i) for i in range(len(paths))]


def main() -> None:
    ap = argparse.ArgumentParser(description="Build the food photo dataset")
    ap.add_argument("--raw", type=Path, required=True)
    ap.add_argument("--out", type=Path, default=ROOT / "data" / "images")
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--threshold", type=float, default=0.93, help="cosine similarity above which two photos count as copies")
    ap.add_argument("--seed", type=int, default=2026)
    args = ap.parse_args()

    pool = args.out / "_pool"
    for c in {*SOHL.values(), *BHARAT.values(), *FOOD101.values(), "other_food", "not_food"}:
        (pool / c).mkdir(parents=True, exist_ok=True)
    items = {}
    with ProcessPoolExecutor(args.workers) as ex:
        batch = []

        def flush():
            for r in ex.map(shrink, batch, chunksize=16):
                if r:
                    items[r[0]] = r
            batch.clear()

        for j in jobs(args.raw, pool):
            batch.append(j)
            if len(batch) >= 1536:  # bounded, so the raw bytes never pile up in memory
                flush()
        flush()
    items = sorted(items.values())
    print(f"{len(items)} readable photos after removing byte-identical files")

    groups = group_copies([p for p, _, _ in items], args.threshold)
    members = defaultdict(list)
    for (p, c, s), g in zip(items, groups):
        members[g].append((p, c, s))
    rng = random.Random(args.seed)
    by_class = defaultdict(list)
    conflicts = copies = 0
    for g in sorted(members):
        m = members[g]
        labels = Counter(c for _, c, _ in m)
        if len(labels) > 1:      # the same photo under two names: the label cannot be trusted
            conflicts += len(m)
            continue
        copies += len(m) - 1
        by_class[m[0][1]].append(m)

    report = {"threshold": args.threshold, "copies_grouped": copies, "dropped_conflicting_labels": conflicts, "classes": {}}
    for c, gs in sorted(by_class.items()):
        rng.shuffle(gs)
        gs = gs[:MAX_PER_CLASS]
        n = len(gs)
        n_test, n_val = round(n * 0.15), round(n * 0.10)
        parts = {"test": gs[:n_test], "val": gs[n_test:n_test + n_val], "train": gs[n_test + n_val:]}
        report["classes"][c] = {}
        for split, sel in parts.items():
            d = args.out / split / c
            d.mkdir(parents=True, exist_ok=True)
            for m in sel:        # one photo per group everywhere
                src = Path(m[0][0])
                src.replace(d / src.name)
            report["classes"][c][split] = len(sel)
    report["totals"] = {s: sum(v[s] for v in report["classes"].values()) for s in ("train", "val", "test")}
    (ROOT / "reports").mkdir(exist_ok=True)
    (ROOT / "reports" / "vision_dataset.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report["totals"]), f"| copies removed {copies} | conflicting labels dropped {conflicts}")
    print({c: v["train"] for c, v in report["classes"].items()})


if __name__ == "__main__":
    main()
