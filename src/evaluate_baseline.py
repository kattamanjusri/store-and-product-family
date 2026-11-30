
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from sklearn.metrics import (
    mean_absolute_error,
    mean_squared_error,
    r2_score,
)

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "dataset"
MODELS = ROOT / "models"

# Load the saved training bundle.
bundle = joblib.load(MODELS / "xgboost_sales_bundle.pkl")

model = bundle["model"]
encoder = bundle["encoder"]
features = bundle["features"]
categorical_features = bundle["categorical_features"]

# Recreate the chronological split used in training.
df = pd.read_csv(
    DATA / "train.csv",
    parse_dates=["date"],
)

stores = pd.read_csv(DATA / "stores.csv")

df = df.merge(
    stores,
    on="store_nbr",
    how="left",
    validate="many_to_one",
)

df["is_holiday"] = 0
holidays = pd.read_csv(
    DATA / "holidays_events.csv",
    parse_dates=["date"],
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

df = df.dropna(subset=["sales", "date"]).copy()

validation_start = (
    df["date"].max() - pd.Timedelta(days=59)
).normalize()

train_df = df[df["date"] < validation_start].copy()
valid_df = df[df["date"] >= validation_start].copy()

# Reproduce the same sampling procedure.
if len(train_df) > 300_000:
    train_df = train_df.sample(
        n=300_000,
        random_state=42,
    )

if len(valid_df) > 100_000:
    valid_df = valid_df.sample(
        n=100_000,
        random_state=42,
    )

# Evaluate the saved XGBoost model.
X_valid = valid_df[features].copy()

X_valid[categorical_features] = encoder.transform(
    X_valid[categorical_features].astype(str)
)

actual = valid_df["sales"].to_numpy()
predicted = model.predict(X_valid)

# Baseline: historical mean sales per store and family.
group_means = train_df.groupby(
    ["store_nbr", "family"]
)["sales"].mean()

global_mean = float(train_df["sales"].mean())

baseline = pd.Series(
    list(zip(valid_df["store_nbr"], valid_df["family"])),
    index=valid_df.index,
).map(group_means)

baseline = baseline.fillna(global_mean).to_numpy()

def report(name, y_true, y_pred):
    print(f"\n{name}")
    print("-" * 35)
    print(f"MAE : {mean_absolute_error(y_true, y_pred):.4f}")
    print(
        f"RMSE: "
        f"{np.sqrt(mean_squared_error(y_true, y_pred)):.4f}"
    )
    print(f"R2  : {r2_score(y_true, y_pred):.6f}")

report("XGBoost", actual, predicted)
report("Historical-mean baseline", actual, baseline)

print("\nValidation period:")
print(valid_df["date"].min().date(), "to",
      valid_df["date"].max().date())
print("Validation rows:", len(valid_df))
