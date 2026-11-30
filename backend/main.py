from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field


# =====================================================
# PROJECT PATHS
# =====================================================
ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "dataset"
MODELS = ROOT / "models"
OUTPUTS = ROOT / "outputs"

BUNDLE_FILE = MODELS / "xgboost_sales_bundle.pkl"
TRAIN_FILE = DATA / "train.csv"
STORES_FILE = DATA / "stores.csv"
HOLIDAYS_FILE = DATA / "holidays_events.csv"
METRICS_FILE = OUTPUTS / "model_metrics.json"


# =====================================================
# FASTAPI APP
# =====================================================
app = FastAPI(
    title="Retail Sales Forecasting API",
    description=(
        "Store and Product-Family Sales Forecasting "
        "under Promotions and Local Events"
    ),
    version="1.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =====================================================
# LOAD DATA AND MODEL
# =====================================================
try:
    stores_df = pd.read_csv(STORES_FILE)
    train_df = pd.read_csv(
        TRAIN_FILE,
        usecols=["store_nbr", "family", "date", "onpromotion"],
        parse_dates=["date"],
    )

    # Load the full event dataset so the API can return event descriptions
    # and their scope, while retaining the same holiday-date flag used by
    # the existing forecasting implementation.
    holidays_df = pd.read_csv(HOLIDAYS_FILE, parse_dates=["date"])
    holidays_df = holidays_df.dropna(subset=["date"]).copy()
    holidays_df["date"] = holidays_df["date"].dt.normalize()

    # Tolerate missing optional columns in alternative versions of the file.
    for column in ["type", "locale", "locale_name", "description", "transferred"]:
        if column not in holidays_df.columns:
            holidays_df[column] = None

    store_metadata = stores_df.set_index("store_nbr").to_dict(orient="index")
    product_families = sorted(train_df["family"].dropna().unique().tolist())

    # Keep this global date flag consistent with the existing API/model pipeline.
    holiday_dates = set(holidays_df["date"].dt.strftime("%Y-%m-%d").tolist())

    bundle = joblib.load(BUNDLE_FILE)
    model = bundle["model"]
    encoder = bundle["encoder"]
    features = bundle["features"]
    categorical_features = bundle["categorical_features"]
    metrics = bundle.get("metrics", {})

    MODEL_LOAD_ERROR = None

except Exception as exc:
    MODEL_LOAD_ERROR = str(exc)
    stores_df = pd.DataFrame()
    train_df = pd.DataFrame()
    holidays_df = pd.DataFrame(
        columns=["date", "type", "locale", "locale_name", "description", "transferred"]
    )
    store_metadata = {}
    product_families = []
    holiday_dates = set()
    model = None
    encoder = None
    features = []
    categorical_features = []
    metrics = {}


# =====================================================
# REQUEST SCHEMA
# =====================================================
class ForecastRequest(BaseModel):
    store_nbr: int = Field(ge=1, le=1000)
    family: str
    start_date: str
    end_date: str
    onpromotion: int = Field(default=0, ge=0)


# =====================================================
# SHARED HELPERS
# =====================================================
def require_model():
    if MODEL_LOAD_ERROR:
        raise HTTPException(
            status_code=503,
            detail=(
                "Model or dataset loading failed. Check the training script and files. "
                f"Details: {MODEL_LOAD_ERROR}"
            ),
        )


def parse_date_range(start_date: str, end_date: str, max_days: int = 366):
    try:
        start = pd.Timestamp(start_date).normalize()
        end = pd.Timestamp(end_date).normalize()
    except (ValueError, TypeError):
        raise HTTPException(status_code=400, detail="Dates must use YYYY-MM-DD format")

    if end < start:
        raise HTTPException(status_code=400, detail="end_date must be on or after start_date")

    if (end - start).days + 1 > max_days:
        raise HTTPException(
            status_code=400,
            detail=f"Choose a date range of {max_days} days or fewer",
        )
    return start, end


def event_applies_to_store(event, store):
    """Check event scope against store metadata where possible.

    National events apply to all stores. Regional events are matched to the
    store state, and local events to the store city. Unknown locale values are
    retained rather than silently discarded.
    """
    locale = str(event.get("locale", "")).strip().lower()
    locale_name = str(event.get("locale_name", "")).strip().casefold()

    if locale == "national":
        return True
    if locale == "regional":
        return locale_name == str(store.get("state", "")).strip().casefold()
    if locale == "local":
        return locale_name == str(store.get("city", "")).strip().casefold()
    return True


# Indian holiday calendar used ONLY by the Local Events display.
# These records are intentionally separate from holidays_df/holiday_dates,
# so they do not alter the Ecuador-trained forecasting model or its features.
INDIAN_FIXED_HOLIDAYS = [
    (1, 26, "Republic Day", "National Holiday", "India"),
    (8, 15, "Independence Day", "National Holiday", "India"),
    (10, 2, "Gandhi Jayanti", "National Holiday", "India"),
    (11, 1, "Andhra Pradesh Formation Day", "State Holiday", "Andhra Pradesh"),
    (12, 25, "Christmas", "Festival", "India / Andhra Pradesh"),
]

# Curated movable festival dates for years with a verified local list.
# 2017 aligns with the final year of the historical Ecuador sales dataset.
# 2026 dates are based on the Andhra Pradesh Government holiday notification
# (G.O. Rt. No. 2276, dated 04-12-2025). These records are display-only.
INDIAN_FESTIVALS_BY_YEAR = {
    2017: [
        ("2017-01-13", "Bhogi", "Andhra Pradesh Festival", "Andhra Pradesh"),
        ("2017-01-14", "Makara Sankranti / Pongal", "Harvest Festival", "Andhra Pradesh"),
        ("2017-01-15", "Kanuma", "Andhra Pradesh Festival", "Andhra Pradesh"),
        ("2017-03-29", "Ugadi", "Telugu New Year", "Andhra Pradesh"),
        ("2017-04-05", "Sri Rama Navami", "Religious Festival", "Andhra Pradesh"),
        ("2017-08-25", "Vinayaka Chavithi (Ganesh Chaturthi)", "Religious Festival", "Andhra Pradesh"),
        ("2017-09-02", "Bakrid / Eid al-Adha", "Religious Festival", "India"),
        ("2017-09-30", "Vijaya Dashami (Dussehra)", "Religious Festival", "Andhra Pradesh"),
        ("2017-10-19", "Deepavali (Diwali)", "Festival of Lights", "India / Andhra Pradesh"),
    ],
    2026: [
        ("2026-01-14", "Bhogi", "Andhra Pradesh Festival", "Andhra Pradesh"),
        ("2026-01-15", "Makara Sankranti / Pongal", "Harvest Festival", "Andhra Pradesh"),
        ("2026-01-16", "Kanuma", "Andhra Pradesh Festival", "Andhra Pradesh"),
        ("2026-02-15", "Maha Sivarathri", "Religious Festival", "Andhra Pradesh"),
        ("2026-03-03", "Holi", "Festival", "India / Andhra Pradesh"),
        ("2026-03-19", "Ugadi", "Telugu New Year", "Andhra Pradesh"),
        ("2026-03-20", "Eid-ul-Fitr (Ramzan)", "Religious Festival", "India / Andhra Pradesh"),
        ("2026-03-27", "Sri Rama Navami", "Religious Festival", "Andhra Pradesh"),
        ("2026-04-03", "Good Friday", "Christian Holiday", "India / Andhra Pradesh"),
        ("2026-04-14", "Dr. B. R. Ambedkar's Birthday", "Public Holiday", "India / Andhra Pradesh"),
        ("2026-05-27", "Eid-ul-Adha (Bakrid)", "Religious Festival", "India / Andhra Pradesh"),
        ("2026-06-25", "Muharram", "Religious Festival", "India / Andhra Pradesh"),
        ("2026-08-21", "Varalakshmi Vratham", "Religious Festival", "Andhra Pradesh"),
        ("2026-08-25", "Milad-un-Nabi", "Religious Festival", "India / Andhra Pradesh"),
        ("2026-09-04", "Sri Krishna Ashtami", "Religious Festival", "Andhra Pradesh"),
        ("2026-09-14", "Vinayaka Chavithi", "Religious Festival", "Andhra Pradesh"),
        ("2026-10-18", "Durgashtami", "Religious Festival", "Andhra Pradesh"),
        ("2026-10-20", "Vijaya Dasami (Dussehra)", "Religious Festival", "Andhra Pradesh"),
        ("2026-11-08", "Deepavali (Diwali)", "Festival of Lights", "India / Andhra Pradesh"),
    ],
}


def get_indian_holidays(start, end):
    """Return display-only Indian holidays; never feed these into the model."""
    records = []

    # Fixed-date national/state observances are generated for every requested year.
    for year in range(start.year, end.year + 1):
        for month, day, name, kind, region in INDIAN_FIXED_HOLIDAYS:
            date_value = pd.Timestamp(year=year, month=month, day=day)
            if start <= date_value <= end:
                records.append({
                    "date": date_value.strftime("%Y-%m-%d"),
                    "description": name,
                    "type": kind,
                    "locale": "National" if region == "India" else "State / Regional",
                    "locale_name": region,
                    "transferred": False,
                    "source": "Annual fixed-date display calendar",
                    "affects_forecast": False,
                })

    # Movable festivals are included only for years with curated dates.
    for year in range(start.year, end.year + 1):
        for date_text, name, kind, region in INDIAN_FESTIVALS_BY_YEAR.get(year, []):
            date_value = pd.Timestamp(date_text)
            if start <= date_value <= end:
                records.append({
                    "date": date_text,
                    "description": name,
                    "type": kind,
                    "locale": "National" if region == "India" else "State / Regional",
                    "locale_name": region,
                    "transferred": False,
                    "source": f"Curated {year} holiday list",
                    "affects_forecast": False,
                })

    # Remove duplicate rows if a fixed-date entry and curated list overlap.
    unique = {(item["date"], item["description"]): item for item in records}
    return sorted(unique.values(), key=lambda item: (item["date"], item["description"]))


def serialize_event(row):
    date_value = row.get("date")
    date_text = pd.Timestamp(date_value).strftime("%Y-%m-%d") if pd.notna(date_value) else None
    transferred = row.get("transferred")
    if pd.isna(transferred):
        transferred_value = None
    elif isinstance(transferred, str):
        transferred_value = transferred.strip().lower() in {"true", "1", "yes"}
    else:
        transferred_value = bool(transferred)

    def clean(value):
        return None if pd.isna(value) else str(value)

    return {
        "date": date_text,
        "type": clean(row.get("type")),
        "locale": clean(row.get("locale")),
        "locale_name": clean(row.get("locale_name")),
        "description": clean(row.get("description")),
        "transferred": transferred_value,
    }


# =====================================================
# BASIC ENDPOINTS
# =====================================================
@app.get("/")
def home():
    return {
        "message": "Retail Sales Forecasting API is running",
        "status": "success",
        "documentation": "/docs",
    }


@app.get("/health")
def health():
    return {
        "status": "healthy" if MODEL_LOAD_ERROR is None else "degraded",
        "model_loaded": model is not None,
        "event_data_loaded": not holidays_df.empty,
        "load_error": MODEL_LOAD_ERROR,
    }


# =====================================================
# OPTIONS FOR REACT
# =====================================================
@app.get("/api/options")
def get_options():
    if stores_df.empty or train_df.empty:
        raise HTTPException(status_code=503, detail="Store or training data could not be loaded")

    return {
        "stores": sorted(int(x) for x in train_df["store_nbr"].dropna().unique()),
        "product_families": product_families,
        "store_count": int(stores_df["store_nbr"].nunique()),
        "product_family_count": len(product_families),
        "message": "Forecast options loaded successfully",
    }


# =====================================================
# MODEL METRICS
# =====================================================
@app.get("/api/metrics")
def get_metrics():
    require_model()
    return metrics


# =====================================================
# HOLIDAY / LOCAL EVENT ENDPOINT
# =====================================================
@app.get("/api/holidays")
def get_holidays(
    start_date: str = Query(..., description="Start date in YYYY-MM-DD format"),
    end_date: str = Query(..., description="End date in YYYY-MM-DD format"),
    store_nbr: int | None = Query(default=None, ge=1, le=1000),
):
    """Return event details in a date range, optionally scoped to a store.

    Supported query example:
    /api/holidays?start_date=2017-08-01&end_date=2017-08-31&store_nbr=1
    """
    if holidays_df.empty:
        raise HTTPException(status_code=503, detail="Holiday/event data could not be loaded")

    start, end = parse_date_range(start_date, end_date, max_days=366)
    selected = holidays_df[
        (holidays_df["date"] >= start) & (holidays_df["date"] <= end)
    ].copy()

    if store_nbr is not None:
        if store_nbr not in store_metadata:
            raise HTTPException(status_code=404, detail="Store number was not found")

        store = store_metadata[store_nbr]

        # Avoid DataFrame.apply() on an empty frame: pandas can return an
        # empty DataFrame instead of a Boolean Series, dropping the columns.
        if not selected.empty:
            applies_mask = selected.apply(
                lambda row: event_applies_to_store(row, store),
                axis=1,
            )
            selected = selected.loc[applies_mask].copy()

    # Keep a stable schema even when the date range has no matching events.
    if "date" not in selected.columns:
        selected = pd.DataFrame(
            columns=[
                "date", "type", "locale", "locale_name",
                "description", "transferred",
            ]
        )

    if not selected.empty:
        selected = selected.sort_values(
            ["date", "type", "locale_name"],
            na_position="last",
        )

    events = [serialize_event(row) for _, row in selected.iterrows()]
    indian_events = get_indian_holidays(start, end)

    return {
        "start_date": start.strftime("%Y-%m-%d"),
        "end_date": end.strftime("%Y-%m-%d"),
        "store_nbr": store_nbr,
        "event_count": len(events),
        "events": events,
        "indian_event_count": len(indian_events),
        "indian_events": indian_events,
        "indian_calendar_note": (
            "Indian holidays are shown for context only and do not affect the Ecuador-trained model. "
            "Fixed-date observances are generated annually; movable festival dates are curated for 2017 and 2026 only. "
            "For other years, check the official Andhra Pradesh holiday notification before relying on movable festival dates."
        ),
        "note": (
            "Dataset events are filtered by national, regional, and local scope when a store is selected. "
            "Indian holidays are displayed separately and do not change forecasts. Event presence does not prove a causal effect on sales."
        ),
    }


# =====================================================
# SALES FORECAST
# =====================================================
@app.post("/api/forecast")
def forecast_sales(request: ForecastRequest):
    require_model()

    if request.store_nbr not in store_metadata:
        raise HTTPException(status_code=404, detail="Store number was not found")

    if request.family not in product_families:
        raise HTTPException(status_code=400, detail="Invalid product family")

    start, end = parse_date_range(request.start_date, request.end_date, max_days=90)
    days = (end - start).days + 1
    store = store_metadata[request.store_nbr]
    dates = pd.date_range(start=start, end=end, freq="D")

    df = pd.DataFrame({
        "store_nbr": request.store_nbr,
        "family": request.family,
        "onpromotion": request.onpromotion,
        "city": store["city"],
        "state": store["state"],
        "type": store["type"],
        "cluster": store["cluster"],
        # Preserve the existing model feature construction for compatibility.
        "is_holiday": [
            int(date.strftime("%Y-%m-%d") in holiday_dates) for date in dates
        ],
        "year": dates.year,
        "month": dates.month,
        "day": dates.day,
        "day_of_week": dates.dayofweek,
    })

    try:
        df[categorical_features] = encoder.transform(df[categorical_features].astype(str))
        X = df[features]
        predictions = np.maximum(model.predict(X), 0)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Forecast prediction failed: {exc}")

    results = [
        {
            "date": date.strftime("%Y-%m-%d"),
            "predicted_sales": round(float(value), 2),
            "is_holiday": int(date.strftime("%Y-%m-%d") in holiday_dates),
        }
        for date, value in zip(dates, predictions)
    ]

    return {
        "store_nbr": request.store_nbr,
        "family": request.family,
        "start_date": start.strftime("%Y-%m-%d"),
        "end_date": end.strftime("%Y-%m-%d"),
        "forecast_days": days,
        "onpromotion": request.onpromotion,
        "total_predicted_sales": round(float(predictions.sum()), 2),
        "average_daily_sales": round(float(predictions.mean()), 2),
        "holiday_days_in_period": sum(item["is_holiday"] for item in results),
        "forecast": results,
    }
