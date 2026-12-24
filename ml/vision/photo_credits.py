"""Writes photo_credits.csv: author, licence and page of every Commons and Open Images photo in the dataset."""
import argparse
import csv
import hashlib
from pathlib import Path

ap = argparse.ArgumentParser()
ap.add_argument("--raw", type=Path, required=True)
ap.add_argument("--data", type=Path, default=Path(__file__).resolve().parents[1] / "data" / "images")
a = ap.parse_args()

used = {f.name: (f.parts[-3], f.parts[-2]) for s in ("train", "val", "test") for f in (a.data / s).glob("*/*.jpg")}
rows, seen = [], set()
for source in ("commons", "openimages"):
    with open(a.raw / source / "credits.csv", encoding="utf8", newline="") as fh:
        credits = {(r["class"], r["file"]): r for r in csv.DictReader(fh)}
    for f in (a.raw / source).glob("*/*.jpg"):
        name = f"{source}_{hashlib.sha1(f.read_bytes()).hexdigest()[:16]}.jpg"
        c = credits.get((f.parent.name, f.name))
        if name in used and c and name not in seen:
            seen.add(name)
            rows.append([used[name][1], used[name][0], c["author"], c["licence"], c["page"]])
missing = [n for n in used if not n.startswith("sohl") and n not in seen]
out = Path(__file__).with_name("photo_credits.csv")
with open(out, "w", encoding="utf8", newline="") as fh:
    w = csv.writer(fh, lineterminator="\n")
    w.writerow(["class", "split", "author", "licence", "page"])
    w.writerows(sorted(rows))
print(f"{len(rows)} photos credited, {len(missing)} without a credit -> {out}")
