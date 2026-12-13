"""Train the regional random forests and write them as JSON for the Node server.

    pip install -r training/requirements.txt
    python training/train_models.py

Also rewrites the reference predictions in app/tests/fixtures.json.
"""
import json
import random
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split

ROOT = Path(__file__).resolve().parent.parent
BOUNDS = {"sundarbans": (21.0, 23.5, 87.5, 90.5), "andaman": (10.5, 14.0, 91.5, 94.0)}


def sundarbans_data():
    df = pd.read_csv(ROOT / "data" / "sundarbans_training_data_2023.csv")
    return df[["NDVI", "lat", "lon"]].values, df["carbon_tC_ha"].values


def andaman_data():
    # TARGETS ARE SYNTHETIC: 125 + 80*NDVI + 15*EVI, not field plot measurements.
    df = pd.read_csv(ROOT / "data" / "bluechain_andaman_mangrove_lite2.csv")
    df = df[(df["longitude"] > 90) & (df["latitude"] < 14)]
    target = 125.0 + 80.0 * df["NDVI"] + 15.0 * df["EVI"]
    if "carbon_tC_ha" in df.columns:
        target = df["carbon_tC_ha"]
    return df[["NDVI", "latitude", "longitude"]].values, target.values


def train(region, X, y):
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)
    model = RandomForestRegressor(n_estimators=300, random_state=42)
    model.fit(X_train, y_train)
    predicted = model.predict(X_test)
    print(f"{region}: {len(X)} rows, R2 {r2_score(y_test, predicted):.2f}, "
          f"MAE {mean_absolute_error(y_test, predicted):.2f}, "
          f"RMSE {np.sqrt(mean_squared_error(y_test, predicted)):.2f} tC/ha")
    trees = []
    for estimator in model.estimators_:
        t = estimator.tree_
        trees.append({"left": t.children_left.tolist(), "right": t.children_right.tolist(),
                      "feature": t.feature.tolist(), "threshold": t.threshold.tolist(),
                      "value": [round(float(v), 6) for v in t.value[:, 0, 0]]})
    path = ROOT / "app" / "models" / f"{region}.json"
    path.write_text(json.dumps({"trees": trees}, separators=(",", ":")))
    return model


def main():
    random.seed(42)
    predictions = []
    for region, load in (("sundarbans", sundarbans_data), ("andaman", andaman_data)):
        model = train(region, *load())
        lat0, lat1, lon0, lon1 = BOUNDS[region]
        rows = [[random.uniform(0.2, 0.95), random.uniform(lat0, lat1), random.uniform(lon0, lon1)]
                for _ in range(100)]
        predictions += [{"region": region, "x": row, "y": float(y)}
                        for row, y in zip(rows, model.predict(np.array(rows)))]

    path = ROOT / "app" / "tests" / "fixtures.json"
    fixtures = json.loads(path.read_text())
    fixtures["predictions"] = predictions
    path.write_text(json.dumps(fixtures, separators=(",", ":")))


if __name__ == "__main__":
    main()
