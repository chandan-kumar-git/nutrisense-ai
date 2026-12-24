"""
Zaykly · IDP P020: builds the photo dataset for the food classifier.

Reads the downloaded source files, keeps the classes the app can use, shrinks every photo to
256 px on its short side, removes copies, and writes train/val/test folders.

Why the copies matter: public food sets contain the same photo several times (resized, mirrored,
re-uploaded). If one copy is in train and another in test, the test score is inflated. Photos whose
ImageNet embeddings are almost identical are therefore put in one group, and a group is never split.

Usage
  python vision/prepare_dataset.py --raw <folder with sohl/ openimages/ commons/> [--workers 6]
Sources and licences are listed in vision/README.md.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import random
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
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
# openimages/ and commons/ come from fetch_open_photos.py, already sorted into class folders
OPEN = ("openimages", "commons")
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
    for source in OPEN:
        for f in sorted((raw / source).glob("*/*.jpg")):
            yield f.read_bytes(), f.parent.name, source, str(out)


SHOWS_FOOD = ["a close photo of {}, a dish", "a plate or bowl of food", "a cup or glass of a drink", "several dishes on a table", "bread, snacks or sweets, ready to eat"]
SHOWS_ELSE = ["a photo of people", "a street, shop front or building", "a market stall or a kitchen seen from far away", "raw ingredients, leaves, seeds or powder", "a printed page, a sign or a package",
              "an animal or a plant", "a landscape or a room", "empty cooking pots or utensils"]


def shows_food(items, limit: float = 0.5):
    """Dish categories on Wikimedia Commons also hold street scenes, cooks and raw ingredients. CLIP drops the
    photos that don't show food. It only decides food or not; the dish name always comes from the source."""
    import open_clip
    import torch
    from PIL import Image

    dev = "cuda" if torch.cuda.is_available() else "cpu"
    net, _, tf = open_clip.create_model_and_transforms("ViT-B-32", pretrained="laion2b_s34b_b79k", device=dev)
    net.eval()
    tok = open_clip.get_tokenizer("ViT-B-32")
    by = defaultdict(list)
    for i, (_, c, src) in enumerate(items):
        if src in OPEN and c not in ("not_food", "other_food"):
            by[c].append(i)
    bad = set()
    with torch.no_grad(), ThreadPoolExecutor(6) as ex:
        for c, idx in sorted(by.items()):
            words = [t.format(c.replace("_", " ")) for t in SHOWS_FOOD] + SHOWS_ELSE
            t = torch.nn.functional.normalize(net.encode_text(tok(words).to(dev)), dim=1)
            for k in range(0, len(idx), 128):
                part = idx[k:k + 128]
                x = torch.stack(list(ex.map(lambda i: tf(Image.open(items[i][0]).convert("RGB")), part))).to(dev)
                p = (100 * torch.nn.functional.normalize(net.encode_image(x), dim=1) @ t.T).softmax(1)[:, :len(SHOWS_FOOD)].sum(1)
                bad.update(i for i, v in zip(part, p.tolist()) if v < limit)
    return bad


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
    for c in {*SOHL.values(), *(d.name for s in OPEN for d in (args.raw / s).iterdir() if d.is_dir())}:
        (pool / c).mkdir(parents=True, exist_ok=True)
    for x in ("train", "val", "test"):
        if (args.out / x).exists():
            raise SystemExit(f"{args.out / x} already exists. Move it away first, so old and new photos don't mix.")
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

    bad = shows_food(items)
    no_food = dict(Counter(items[i][1] for i in bad))
    items = [x for i, x in enumerate(items) if i not in bad]
    print(f"{len(bad)} photos that don't show food removed: {no_food}", flush=True)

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

    report = {"threshold": args.threshold, "copies_grouped": copies, "dropped_conflicting_labels": conflicts, "dropped_no_food": no_food, "classes": {}}
    for c, gs in sorted(by_class.items()):
        rng.shuffle(gs)
        gs.sort(key=lambda m: m[0][2] == "sohl")    # over the limit, keep the photos whose origin is known
        gs = gs[:MAX_PER_CLASS]
        rng.shuffle(gs)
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
    report["sources"] = {x: dict(Counter(f.name.split("_")[0] for f in (args.out / x).glob("*/*.jpg"))) for x in ("train", "val", "test")}
    report["totals"] = {s: sum(v[s] for v in report["classes"].values()) for s in ("train", "val", "test")}
    (ROOT / "reports").mkdir(exist_ok=True)
    (ROOT / "reports" / "vision_dataset.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report["totals"]), f"| copies removed {copies} | conflicting labels dropped {conflicts}")
    print({c: v["train"] for c, v in report["classes"].items()})


if __name__ == "__main__":
    main()
