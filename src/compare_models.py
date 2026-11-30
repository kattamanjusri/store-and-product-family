from pathlib import Path
import json
import time

import joblib
import numpy as np
import pandas as pd

from sklearn.base import clone
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import OrdinalEncoder
from sklearn.pipeline import Pipeline
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LinearRegression
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import (
    mean_absolute_error,
    mean_squared_error,
    r2_score,
)

# =====================================================
# 1. PATHS AND CONFIGURATION
# =====================================================

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "dataset"
MODELS = ROOT / "models"
OUTPUTS = ROOT / "outputs"

OUTPUTS.mkdir(parents=True, exist_ok=True)

MAX_TRAIN_ROWS = 300_000
MAX_VALIDATION_ROWS = 100_000
VALIDATION_DAYS = 60

FEATURES = [
    "store_nbr",
    "family",
    "onpromotion",
    "city",
    "state",
    "type",
    "cluster",
    "is_holiday",
    "year",
    "month",
    "day",
    "day_of_week",
]

CATEGORICAL = ["family", "city", "state", "type"]
NUMERIC = [f for f in FEATURES if f not in CATEGORICAL]


# =====================================================
# 2. LOAD AND PREPARE DATA
# =====================================================

print("Loading datasets...")

df = pd.read_csv(
    DATA / "train.csv",
    parse_dates=["date"],
)

stores = pd.read_csv(DATA / "stores.csv")

holidays = pd.read_csv(
    DATA / "holidays_events.csv",
    parse_dates=["date"],
)

df = df.merge(
    stores,
    on="store_nbr",
    how="left",
    validate="many_to_one",
)

holiday_dates = set(
    holidays["date"].dropna().dt.strftime("%Y-%m-%d")
)

df["is_holiday"] = (
    df["date"].dt.strftime("%Y-%m-%d")
    .isin(holiday_dates)
    .astype(int)
)

df["year"] = df["date"].dt.year
df["month"] = df["date"].dt.month
df["day"] = df["date"].dt.day
df["day_of_week"] = df["date"].dt.dayofweek

df["onpromotion"] = (
    pd.to_numeric(df["onpromotion"], errors="coerce")
    .fillna(0)
)

df["sales"] = pd.to_numeric(
    df["sales"],
    errors="coerce",
)

df = df.dropna(subset=["date", "sales"]).copy()


# =====================================================
# 3. CHRONOLOGICAL TRAINING / VALIDATION SPLIT
# =====================================================

max_date = df["date"].max()

validation_start = (
    max_date - pd.Timedelta(days=VALIDATION_DAYS - 1)
).normalize()

train_df = df[df["date"] < validation_start].copy()
valid_df = df[df["date"] >= validation_start].copy()

if len(train_df) > MAX_TRAIN_ROWS:
    train_df = train_df.sample(
        n=MAX_TRAIN_ROWS,
        random_state=42,
    )

if len(valid_df) > MAX_VALIDATION_ROWS:
    valid_df = valid_df.sample(
        n=MAX_VALIDATION_ROWS,
        random_state=42,
    )

X_train = train_df[FEATURES].copy()
X_valid = valid_df[FEATURES].copy()

y_train = train_df["sales"].astype(float)
y_valid = valid_df["sales"].astype(float)

print("Training rows:", len(X_train))
print("Validation rows:", len(X_valid))
print("Validation start:", valid_df["date"].min().date())
print("Validation end:", valid_df["date"].max().date())


# =====================================================
# 4. LOAD EXISTING XGBOOST MODEL BUNDLE
# =====================================================

bundle_path = MODELS / "xgboost_sales_bundle.pkl"

if not bundle_path.exists():
    raise FileNotFoundError(
        "XGBoost bundle not found. "
        "Run src/train_model.py first."
    )

bundle = joblib.load(bundle_path)

xgb_model = bundle["model"]
xgb_encoder = bundle["encoder"]

X_valid_xgb = X_valid.copy()

X_valid_xgb[CATEGORICAL] = xgb_encoder.transform(
    X_valid_xgb[CATEGORICAL].astype(str)
)

print("\nEvaluating existing XGBoost model...")

start_time = time.time()

xgb_predictions = xgb_model.predict(X_valid_xgb)

xgb_elapsed = time.time() - start_time


# =====================================================
# 5. DEFINE COMPARISON MODELS
# =====================================================

preprocessor = ColumnTransformer(
    transformers=[
        (
            "categorical",
            Pipeline([
                (
                    "imputer",
                    SimpleImputer(strategy="most_frequent"),
                ),
                (
                    "encoder",
                    OrdinalEncoder(
                        handle_unknown="use_encoded_value",
                        unknown_value=-1,
                    ),
                ),
            ]),
            CATEGORICAL,
        ),
        (
            "numeric",
            Pipeline([
                (
                    "imputer",
                    SimpleImputer(strategy="median"),
                ),
            ]),
            NUMERIC,
        ),
    ],
    remainder="drop",
)

models = {
    "Linear Regression": Pipeline([
        ("preprocessing", clone(preprocessor)),
        ("model", LinearRegression()),
    ]),

    "Random Forest": Pipeline([
        ("preprocessing", clone(preprocessor)),
        (
            "model",
            RandomForestRegressor(
                n_estimators=100,
                max_depth=20,
                min_samples_leaf=2,
                max_features=0.8,
                n_jobs=-1,
                random_state=42,
            ),
        ),
    ]),
}


# =====================================================
# 6. MODEL EVALUATION
# =====================================================

results = []


def evaluate(name, actual, predicted, elapsed):
    predicted = np.asarray(predicted)

    mae = mean_absolute_error(actual, predicted)

    rmse = float(
        np.sqrt(mean_squared_error(actual, predicted))
    )

    r2 = r2_score(actual, predicted)

    result = {
        "model": name,
        "MAE": round(float(mae), 4),
        "RMSE": round(rmse, 4),
        "R2": round(float(r2), 6),
        "fit_and_prediction_seconds": round(elapsed, 2),
    }

    results.append(result)

    print(f"\n{name}")
    print("-" * 38)
    print(f"MAE : {mae:.4f}")
    print(f"RMSE: {rmse:.4f}")
    print(f"R2  : {r2:.6f}")
    print(f"Time: {elapsed:.2f} seconds")


# Evaluate the existing trained XGBoost model.
evaluate(
    "XGBoost",
    y_valid,
    xgb_predictions,
    xgb_elapsed,
)


# =====================================================
# 7. TRAIN AND EVALUATE OTHER MODELS
# =====================================================

for name, model in models.items():

    print(f"\nTraining {name}...")

    start_time = time.time()

    model.fit(X_train, y_train)

    predictions = model.predict(X_valid)

    elapsed = time.time() - start_time

    evaluate(
        name,
        y_valid,
        predictions,
        elapsed,
    )


# =====================================================
# 8. SAVE MODEL COMPARISON RESULTS
# =====================================================

results_df = pd.DataFrame(results).sort_values(
    "RMSE",
    ascending=True,
)

csv_path = OUTPUTS / "model_comparison_results.csv"
json_path = OUTPUTS / "model_comparison_results.json"

results_df.to_csv(
    csv_path,
    index=False,
)

report = {
    "validation_period": {
        "start": str(valid_df["date"].min().date()),
        "end": str(valid_df["date"].max().date()),
        "rows": int(len(valid_df)),
        "training_rows": int(len(train_df)),
    },
    "models": results,
    "ranking_by_rmse": results_df["model"].tolist(),
}

with open(json_path, "w", encoding="utf-8") as file:
    json.dump(report, file, indent=4)

print("\n========== MODEL RANKING BY RMSE ==========")

print(
    results_df[
        ["model", "MAE", "RMSE", "R2"]
    ].to_string(index=False)
)

print("\nSaved files:")
print(csv_path)
print(json_path)

print("\nModel comparison completed successfully.")