"""One-off: convert the scikit-learn forests to JSON, and record Python results
for the Node tests to match. Run from the repository root: venv/bin/python app/scripts/export_models.py"""
import json
import random
import sys

import joblib
import numpy as np

sys.path.append(".")
from src.credit_scorer import calculate_credit_score
from src.gmw_validator import get_validator

BOUNDS = {"sundarbans": (21.0, 23.5, 87.5, 90.5), "andaman": (10.5, 14.0, 91.5, 94.0)}
random.seed(42)
fixtures = {"predictions": [], "scores": [], "zones": []}

for region, (lat0, lat1, lon0, lon1) in BOUNDS.items():
    model = joblib.load(f"model_{region}.pkl")
    model.n_jobs = 1
    trees = []
    for estimator in model.estimators_:
        t = estimator.tree_
        trees.append({"left": t.children_left.tolist(), "right": t.children_right.tolist(),
                      "feature": t.feature.tolist(), "threshold": t.threshold.tolist(),
                      "value": [round(float(v), 6) for v in t.value[:, 0, 0]]})
    with open(f"app/models/{region}.json", "w") as f:
        json.dump({"trees": trees}, f, separators=(",", ":"))
    rows = [[random.uniform(0.2, 0.95), random.uniform(lat0, lat1), random.uniform(lon0, lon1)] for _ in range(100)]
    for row, y in zip(rows, model.predict(np.array(rows))):
        fixtures["predictions"].append({"region": region, "x": row, "y": float(y)})

for _ in range(50):
    args = dict(ndvi=random.uniform(0.2, 1), carbon_density=random.uniform(50, 250),
                cloud_cover=random.uniform(0, 15), gmw_validated=True, is_ground_truth=False,
                restoration_fraction=0.5, model_confidence=random.choice([0.5, 0.8]),
                typology_mean=random.choice([173.34, 196.36]))
    result = calculate_credit_score(**args)
    fixtures["scores"].append({"args": args, "total": result["total_score"], "grade": result["grade"]})

validator = get_validator()
points = [(random.uniform(10, 24), random.uniform(68, 94)) for _ in range(300)]
for f in validator.features:  # points around every zone edge
    x0, y0, x1, y1 = f["shape"].bounds
    points += [(y0 + d, (x0 + x1) / 2) for d in (-0.02, -0.007, -0.009, 0.01)]
    points += [((y0 + y1) / 2, x1 + d) for d in (-0.01, 0.007, 0.009, 0.02)]
for lat, lon in points:
    fixtures["zones"].append({"lat": lat, "lon": lon, "zone": validator.validate(lat, lon)["gmw_zone"]})

with open("app/tests/fixtures.json", "w") as f:
    json.dump(fixtures, f, separators=(",", ":"))
print("exported")
