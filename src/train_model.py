
from pathlib import Path
import json
import warnings

import joblib
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from sklearn.preprocessing import OrdinalEncoder
from sklearn.metrics import (
    mean_absolute_error,
    mean_squared_error,
    r2_score,
)
from xgboost import XGBRegressor

warnings.filterwarnings("ignore", category=FutureWarning)

# =====================================================
# 1. PROJECT PATHS
# =====================================================

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "dataset"
MODELS = ROOT / "models"
OUTPUTS = ROOT / "outputs"

MODELS.mkdir(parents=True, exist_ok=True)
OUTPUTS.mkdir(parents=True, exist_ok=True)

TRAIN_FILE = DATA / "train.csv"
STORES_FILE = DATA / "stores.csv"
HOLIDAYS_FILE = DATA / "holidays_events.csv"

# Maximum rows used to keep training manageable.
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

CATEGORICAL_FEATURES = [
    "family",
    "city",
    "state",
    "type",
]

# =====================================================
# 2. LOAD DATA
# =====================================================

print("Loading datasets...")

train = pd.read_csv(
    TRAIN_FILE,
    parse_dates=["date"],
)

stores = pd.read_csv(STORES_FILE)

holidays = pd.read_csv(
    HOLIDAYS_FILE,
    parse_dates=["date"],
)

print("Original training rows:", len(train))
print("Date range:", train["date"].min(), "to", train["date"].max())

# =====================================================
# 3. MERGE STORE INFORMATION
# =====================================================

df = train.merge(
    stores,
    on="store_nbr",
    how="left",
    validate="many_to_one",
)

if df["city"].isna().any():
    raise ValueError("Some sales rows have no matching store metadata.")

# Use actual holiday/event dates.
holiday_dates = sorted(
    holidays["date"].dropna().dt.normalize().unique()
)

df["is_holiday"] = (
    df["date"].dt.normalize().isin(holiday_dates)
).astype("int8")

# =====================================================
# 4. FEATURE ENGINEERING
# =====================================================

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

df = df.dropna(subset=["sales", "date"]).copy()

# =====================================================
# 5. CHRONOLOGICAL TRAIN / VALIDATION SPLIT
# =====================================================

max_date = df["date"].max()
validation_start = (
    max_date - pd.Timedelta(days=VALIDATION_DAYS - 1)
).normalize()

train_df = df[df["date"] < validation_start].copy()
valid_df = df[df["date"] >= validation_start].copy()

if train_df.empty or valid_df.empty:
    raise ValueError(
        "Not enough date coverage for the chronological split."
    )

# Sample only AFTER separating by date.
# This keeps the validation period later than the training period.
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

print("\nTraining rows:", len(train_df))
print("Validation rows:", len(valid_df))
print("Validation begins:", validation_start.date())

# =====================================================
# 6. FIT REUSABLE CATEGORICAL ENCODER
# =====================================================

encoder = OrdinalEncoder(
    handle_unknown="use_encoded_value",
    unknown_value=-1,
)

X_train = train_df[FEATURES].copy()
X_valid = valid_df[FEATURES].copy()

y_train = train_df["sales"].astype(float)
y_valid = valid_df["sales"].astype(float)

X_train[CATEGORICAL_FEATURES] = encoder.fit_transform(
    X_train[CATEGORICAL_FEATURES].astype(str)
)

X_valid[CATEGORICAL_FEATURES] = encoder.transform(
    X_valid[CATEGORICAL_FEATURES].astype(str)
)

# =====================================================
# 7. TRAIN XGBOOST
# =====================================================

print("\nTraining XGBoost model...")

model = XGBRegressor(
    n_estimators=200,
    learning_rate=0.08,
    max_depth=8,
    subsample=0.8,
    colsample_bytree=0.8,
    objective="reg:squarederror",
    eval_metric="rmse",
    tree_method="hist",
    n_jobs=-1,
    random_state=42,
)

model.fit(X_train, y_train)

# =====================================================
# 8. EVALUATE MODEL
# =====================================================

predictions = model.predict(X_valid)

mae = mean_absolute_error(y_valid, predictions)

rmse = float(np.sqrt(
    mean_squared_error(y_valid, predictions)
))

r2 = r2_score(y_valid, predictions)

metrics = {
    "model": "XGBoost",
    "mae": round(float(mae), 4),
    "rmse": round(rmse, 4),
    "r2": round(float(r2), 6),
    "training_rows": int(len(train_df)),
    "validation_rows": int(len(valid_df)),
    "training_end_date": str(
        train_df["date"].max().date()
    ),
    "validation_start_date": str(
        valid_df["date"].min().date()
    ),
    "validation_end_date": str(
        valid_df["date"].max().date()
    ),
    "features": FEATURES,
}

print("\n========== VALIDATION RESULTS ==========")
print("MAE  :", metrics["mae"])
print("RMSE :", metrics["rmse"])
print("R2   :", metrics["r2"])

# =====================================================
# 9. SAVE EVALUATION METRICS
# =====================================================

with open(
    OUTPUTS / "model_metrics.json",
    "w",
    encoding="utf-8",
) as file:
    json.dump(metrics, file, indent=4)

# =====================================================
# 10. SAVE ACTUAL VS PREDICTED GRAPH
# =====================================================

plot_df = pd.DataFrame({
    "date": valid_df["date"].to_numpy(),
    "actual": y_valid.to_numpy(),
    "predicted": predictions,
})

# Show a readable sample in chronological order.
plot_df = plot_df.sort_values("date").head(500)

plt.figure(figsize=(12, 5))
plt.plot(
    plot_df["date"],
    plot_df["actual"],
    label="Actual sales",
    linewidth=1,
)
plt.plot(
    plot_df["date"],
    plot_df["predicted"],
    label="Predicted sales",
    linewidth=1,
)

plt.title("XGBoost: Actual vs Predicted Sales")
plt.xlabel("Date")
plt.ylabel("Sales")
plt.legend()
plt.grid(True, alpha=0.3)
plt.tight_layout()

plt.savefig(
    OUTPUTS / "sales_forecast.png",
    dpi=150,
)
plt.close()

# =====================================================
# 11. SAVE MODEL AND PREPROCESSING TOGETHER
# =====================================================

# The bundle ensures inference uses the same encoder,
# feature order, and holiday calendar as training.
bundle = {
    "model": model,
    "encoder": encoder,
    "features": FEATURES,
    "categorical_features": CATEGORICAL_FEATURES,
    "holiday_dates": [
        pd.Timestamp(date).strftime("%Y-%m-%d")
        for date in holiday_dates
    ],
    "metrics": metrics,
    "validation_days": VALIDATION_DAYS,
}

joblib.dump(
    bundle,
    MODELS / "xgboost_sales_bundle.pkl",
)

# Keep the standalone model for compatibility with existing files.
joblib.dump(
    model,
    MODELS / "xgboost_sales_model.pkl",
)

print("\n========== SAVED FILES ==========")
print("Model:", MODELS / "xgboost_sales_model.pkl")
print("Model bundle:", MODELS / "xgboost_sales_bundle.pkl")
print("Metrics:", OUTPUTS / "model_metrics.json")
print("Graph:", OUTPUTS / "sales_forecast.png")
print("\nTraining and validation completed.")
