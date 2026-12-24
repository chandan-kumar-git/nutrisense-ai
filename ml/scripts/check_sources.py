"""Compares the app's food values with the Indian Nutrient Databank (INDB), dish by dish.

INDB: Vijayakumar et al., recipes computed from IFCT 2017 and other tables,
https://github.com/lindsayjaacks/Indian-Nutrient-Databank-INDB-
The spreadsheet is not redistributed here. Download INDB.xlsx and run:
  python scripts/check_sources.py path/to/INDB.xlsx

The pairs below were chosen by hand: same dish, similar recipe. Deep-fried foods are left out because
INDB counts all the frying oil as eaten. A difference is not proof of an error: recipes vary.
"""

import json
import statistics as st
import sys
from pathlib import Path

import pandas as pd

KB = Path(__file__).resolve().parents[1] / "data" / "knowledge_base"
PAIRS = {
    "poha": "BFP045", "upma": "BFP043", "idli": "ASC144", "masala_dosa": "ASC146", "sambar": "ASC167", "coconut_chutney": "ASC386",
    "aloo_paratha": "ASC098", "paneer_paratha": "ASC105", "besan_chilla": "OSR100", "boiled_eggs": "ASC056", "egg_bhurji": "ASC059",
    "cereal": "ASC051", "methi_thepla": "OSR104", "dalia": "ASC486", "lassi": "ASC021", "palak_dal": "BFP172", "palak_paneer": "ASC215",
    "paneer_butter_masala": "ASC222", "paneer_tikka": "ASC381", "baingan_bharta": "ASC177", "sarson_saag": "ASC217", "khichdi": "ASC487",
    "veg_biryani": "ASC123", "veg_pulao": "ASC114", "roti": "ASC096", "makki_roti": "ASC150", "egg_curry": "BFP240", "chicken_curry": "ASC240",
    "butter_chicken": "ASC242", "tandoori_chicken": "ASC241", "mutton_curry": "ASC234", "prawn_curry": "BFP230", "egg_sandwich": "ASC024",
    "veg_sandwich": "BFP456", "dhokla": "BFP440", "pav_bhaji": "OSR112", "pizza": "ASC376", "fried_rice": "ASC129", "kheer": "ASC282",
}
COLS = {"kcal": "energy_kcal", "protein": "protein_g", "carbs": "carb_g", "fat": "fat_g"}


def main() -> None:
    indb = pd.read_excel(sys.argv[1]).set_index("food_code")
    foods = {f["id"]: f for f in json.loads((KB / "foods.json").read_text(encoding="utf-8"))}
    rows = []
    for fid, code in PAIRS.items():
        f, r = foods[fid], indb.loc[code]
        k = f["grams"] / 100
        rows.append({"id": fid, "indb": code, "indb_name": r["food_name"].strip(), "grams": f["grams"],
                     "app": {n: f["n"][n] for n in COLS}, "indb_values": {n: round(float(r[c]) * k, 1) for n, c in COLS.items()},
                     "kcal_diff_pct": round((f["n"]["kcal"] / (float(r[COLS["kcal"]]) * k) - 1) * 100)})
    d = [abs(x["kcal_diff_pct"]) for x in rows]
    summary = {"foods_in_app": len(foods), "taken_from_indb": sum("source" in f for f in foods.values()), "compared": len(rows),
               "median_abs_kcal_diff_pct": round(st.median(d)), "within_25_pct": sum(x <= 25 for x in d),
               "over_50_pct": [x["id"] for x in rows if abs(x["kcal_diff_pct"]) > 50]}
    (KB / "source_check.json").write_text(json.dumps({"summary": summary, "foods": rows}, indent=1, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(summary, indent=1))
    for x in sorted(rows, key=lambda x: -abs(x["kcal_diff_pct"]))[:16]:
        print(f'{x["id"]:22}{x["app"]["kcal"]:>6} vs {x["indb_values"]["kcal"]:>6}  {x["kcal_diff_pct"]:+}%  {x["indb_name"][:45]}')


if __name__ == "__main__":
    main()
