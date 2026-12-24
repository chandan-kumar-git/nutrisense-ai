"""Builds the offline list of Indian packaged foods that ships with the app (public/products/india.json).

Source: Open Food Facts, https://world.openfoodfacts.org, Open Database License (ODbL) 1.0.
The output is a derived database, so it is under the same licence.

  python scripts/build_indian_products.py india.tsv

`india.tsv` is the header plus every line of the daily export
https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz
whose barcode starts with 890 or that is sold in India. Volunteers typed these numbers, so each product is
checked before it is shipped; anything impossible or inconsistent is left out and stays a live lookup.
"""

import csv
import json
import re
import sys
from collections import Counter
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "public" / "products" / "india.json"
REPORT = Path(__file__).resolve().parents[1] / "reports" / "indian_products.json"
FIELDS = ["kcal", "protein", "carbs", "fat", "fiber", "sugar", "satFat", "sodium"]
OFF = {"protein": "proteins", "carbs": "carbohydrates", "fat": "fat", "fiber": "fiber", "sugar": "sugars", "satFat": "saturated-fat"}
ALLERGEN = {"milk": "dairy", "gluten": "gluten", "nuts": "nuts", "peanuts": "nuts", "eggs": "egg", "fish": "seafood", "crustaceans": "seafood", "molluscs": "seafood", "soybeans": "soy"}
# first match wins; used for "better options" and only compares like with like
CATEGORIES = [
    ("noodles", r"noodle|yippee|maggi(?!.*(sauce|ketchup|magic|cube|coconut))|ramen", r"en:(instant-)?noodles|pastas"),
    ("biscuit", r"biscuit|cookie|good ?day|marie|bourbon|parle[- ]?g|monaco|hide ?(&|and|n) ?seek|dark fantasy|oreo|krackjack|50[- ]?50|cracker|digestive|rusk|cream ?cracker|jim ?jam|milk ?bikis|nutri ?choice", r"en:biscuits"),
    ("chocolate", r"chocolate|dairy milk|kit ?kat|munch|5 ?star|perk|snickers|milky ?bar", r"en:chocolates|en:candies|en:bars"),
    ("chips", r"chips|lay.?s|kurkure|bingo|mad angles|nachos|doritos|pringles|wafers|crisps", r"en:crisps|en:chips-and-fries|en:extruded"),
    ("spread", r"peanut butter|nutella", r"en:peanut-butters"),
    ("namkeen", r"bhujia|namkeen|sev\b|mixture|aloo bhuj|moong dal|chivda|khatta meetha|gathiya|peanuts?", r"en:namkeen|en:salty-snacks"),
    ("milk", r"\bmilk\b(?!.*(chocolate|biscuit|cookie|shake|powder|cake|rusk))|taaza|toned", r"en:milks$"),
    ("yogurt", r"dahi|curd|yogh?urt|lassi|chaas|buttermilk", r"en:yogurts"),
    ("cheese", r"paneer|cheese", r"en:cheeses"),
    ("butter", r"butter(?!milk)|ghee|margarine|\boil\b", r"en:fats|en:vegetable-oils"),
    ("health-drink", r"horlicks|bournvita|boost|complan|protein powder|whey", r"en:dietary-supplements|malt"),
    ("drink", r"cola|coke|pepsi|sprite|thums|limca|fanta|frooti|maaza|slice|juice|appy|real |soda|7 ?up|mountain dew|energy drink|drink", r"en:beverages"),
    ("cereal", r"oats|corn ?flakes|muesli|granola|chocos|cereal", r"en:breakfast-cereals"),
    ("spread", r"jam|spread|honey|ketchup|sauce|mayonnaise|chutney|pickle", r"en:sauces|en:spreads|en:condiments"),
    ("bread", r"\bbread\b|\bbun\b|pav\b", r"en:breads"),
    ("staple", r"atta|flour|rice|dal\b|poha|suji|besan|rava", r"en:flours|en:rices|en:legumes"),
]


# Dry foods can't have less energy than this per 100 g; a lower number is a per-serving value typed in the wrong box.
LOW = "too little energy for this kind of food"
LEAST_KCAL = {"biscuit": 300, "chips": 300}


def number(v):
    try:
        f = float(v)
        return f if f == f else None
    except (TypeError, ValueError):
        return None


def ean_ok(code: str) -> bool:
    if not re.fullmatch(r"\d{8}|\d{12,14}", code):
        return False
    d = [int(c) for c in code][::-1]
    return (10 - sum(x * (3 if i % 2 else 1) for i, x in enumerate(d) if i) % 10) % 10 == d[0]


def values(r: dict) -> dict:
    g = lambda k: number(r.get(f"{k}_100g"))  # noqa: E731
    kj = g("energy-kj") if g("energy-kj") is not None else g("energy")
    v = {k: g(o) for k, o in OFF.items()}
    v["kcal"] = g("energy-kcal") if g("energy-kcal") is not None else (kj / 4.184 if kj is not None else None)
    v["sodium"] = g("sodium") * 1000 if g("sodium") is not None else None
    return v


def problem(v: dict) -> str | None:
    """Why these numbers can't be right, or None."""
    e, p, c, f = v["kcal"], v["protein"], v["carbs"], v["fat"]
    if e is None:
        return "no energy value"
    if None in (p, c, f):
        return "protein, carbs or fat missing"
    if not 0 <= e <= 905 or any(x < 0 or x > 100.5 for x in (p, c, f)) or p + c + f > 103:
        return "impossible amounts"
    est = 4 * p + 4 * c + 9 * f - 2 * (v["fiber"] or 0)
    if abs(est - e) > max(25, 0.2 * max(e, est)):
        return "energy does not fit protein, carbs and fat"
    if (v["sugar"] or 0) > c + 1.5 or (v["satFat"] or 0) > f + 1.5 or (v["sodium"] or 0) > 40000:
        return "a part is larger than the whole"
    return None


def category(name: str, brand: str, tags: list[str]) -> str:
    s, t = f"{brand} {name}".lower(), " ".join(tags)
    for cat, by_name, _ in CATEGORIES:
        if re.search(rf"\b(?:{by_name})", s):  # from the start of a word: "classic" is not lassi
            return cat
    for cat, _, by_tag in CATEGORIES:
        if re.search(by_tag, t):
            return cat
    return ""


def main() -> None:
    csv.field_size_limit(10**8)
    with open(sys.argv[1], encoding="utf-8", newline="") as f:
        source = {r["code"]: r for r in csv.DictReader(f, delimiter="\t", quoting=csv.QUOTE_NONE)}
    rows, why, named = [], Counter(), 0
    for code, r in source.items():
        name = re.sub(r"\s+", " ", r["product_name"] or "").strip()
        brand = re.sub(r"^\w\w:", "", (r["brands"] or "").split(",")[0]).strip()
        if not ean_ok(code):
            why["barcode fails its check digit"] += 1
            continue
        if len(name) < 2:
            why["no name"] += 1
            continue
        named += 1
        v = values(r)
        tags, analysis = (r["categories_tags"] or "").split(","), (r["ingredients_analysis_tags"] or "").split(",")
        cat = category(name, brand, tags)
        bad = problem(v)
        if not bad and v["kcal"] < LEAST_KCAL.get(cat, 0):
            bad = LOW
        if bad:
            why[bad] += 1
            if bad not in ("no energy value", LOW):
                continue
        q = r["quantity"] or ""
        ml = bool(re.search(r"\d\s*(ml|cl|l|ltr|litre)\b", q, re.I))
        pack, serv = number(r["product_quantity"]), number(r["serving_quantity"])
        diet = next((d for t, d in (("en:vegan", "vegan"), ("en:non-vegetarian", "nonveg"), ("en:vegetarian", "veg")) if t in analysis), "")
        al = sorted({ALLERGEN[t.split(":")[-1].strip()] for t in (r["allergens"] or "").split(",") if t.split(":")[-1].strip() in ALLERGEN})
        nums = None if bad else [None if v[k] is None else round(v[k], 0 if k in ("kcal", "sodium") else 1) for k in FIELDS]
        nums = nums and [int(x) if x is not None and x == int(x) else x for x in nums]
        rows.append([code, name[:70], brand[:30], q[:16], int(ml), round(pack) if pack and 0 < pack < 20000 else 0, round(serv, 1) if serv and 0 < serv <= 1000 else 0,
                     cat, diet, ",".join(al), nums, number(r.get("unique_scans_n")) or 0, number(r.get("completeness")) or 0])
    rows.sort(key=lambda x: (not x[0].startswith("890"), -x[11], -x[12], x[1].lower()))
    rows = [x[:11] for x in rows]
    full = sum(x[10] is not None for x in rows)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"source": "Open Food Facts", "licence": "ODbL 1.0", "fields": FIELDS, "rows": rows}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    report = {"in_source": len(source), "barcodes_starting_890": sum(c.startswith("890") for c in source), "named": named, "shipped": len(rows), "shipped_with_checked_values": full,
              "shipped_name_only": len(rows) - full, "not_usable_because": dict(why.most_common()), "categories": dict(Counter(x[7] or "other" for x in rows if x[10]).most_common()),
              "size_mb": round(OUT.stat().st_size / 1e6, 2)}
    REPORT.write_text(json.dumps(report, indent=1))
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
