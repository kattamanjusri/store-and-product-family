import joblib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

bundle_path = ROOT / "models" / "xgboost_sales_bundle.pkl"

bundle = joblib.load(bundle_path)

print("\nMODEL FEATURES:")
for feature in bundle["features"]:
    print("-", feature)

print("\nCATEGORICAL FEATURES:")
for feature in bundle["categorical_features"]:
    print("-", feature)

print("\nMODEL METRICS:")
print(bundle["metrics"])