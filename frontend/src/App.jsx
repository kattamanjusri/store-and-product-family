import { useEffect, useState } from "react";
import "./App.css";

const API_URL = "http://127.0.0.1:8081";

function DailySalesChart({ data }) {
  const [activeIndex, setActiveIndex] = useState(null);

  const chartHeight = 300;
  const padding = { top: 25, right: 35, bottom: 48, left: 75 };

  const points = (Array.isArray(data) ? data : [])
    .map((item, index) => ({
      ...item,
      index,
      value: Number(item.predicted_sales),
    }))
    .filter((item) => Number.isFinite(item.value));

  if (points.length === 0) {
    return (
      <div className="chart-empty">
        No valid daily sales predictions are available to plot.
      </div>
    );
  }

  // Give each forecast day enough horizontal space.
  const chartWidth = Math.max(800, points.length * 48);
  const plotWidth = chartWidth - padding.left - padding.right;
  const plotHeight = chartHeight - padding.top - padding.bottom;

  const values = points.map((point) => point.value);
  const minValue = Math.min(0, ...values);
  const maxValue = Math.max(0, ...values);
  const valueRange = maxValue - minValue || 1;

  const xPosition = (index) =>
    points.length === 1
      ? padding.left + plotWidth / 2
      : padding.left + (index / (points.length - 1)) * plotWidth;

  const yPosition = (value) =>
    padding.top + ((maxValue - value) / valueRange) * plotHeight;

  const plottedPoints = points.map((point, index) => ({
    ...point,
    x: xPosition(index),
    y: yPosition(point.value),
  }));

  const linePath = plottedPoints
    .map((point, index) =>
      `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`
    )
    .join(" ");

  const baselineY = padding.top + plotHeight;
  const areaPath = [
    linePath,
    `L ${plottedPoints[plottedPoints.length - 1].x} ${baselineY}`,
    `L ${plottedPoints[0].x} ${baselineY}`,
    "Z",
  ].join(" ");

  const yTicks = Array.from(
    { length: 5 },
    (_, index) => minValue + (valueRange * index) / 4
  );

  // Show approximately eight date labels to reduce overlap.
  const labelInterval = Math.max(1, Math.ceil(points.length / 8));
  const activePoint = plottedPoints.find(
    (point) => point.index === activeIndex
  );

  const formatSales = (value) =>
    value.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  return (
    <div className="daily-chart">
      <div className="daily-chart-heading">
        <div>
          <h3>Daily Sales Trend</h3>
          <p>Explore predicted sales for each forecast date.</p>
        </div>
        <span className="chart-legend">
          <span className="chart-legend-dot" />
          Predicted sales
        </span>
      </div>

      {activePoint ? (
        <div className="chart-tooltip" aria-live="polite">
          <span>{activePoint.date}</span>
          <strong>{formatSales(activePoint.value)}</strong>
        </div>
      ) : (
        <div className="chart-tooltip chart-tooltip-hint">
          Hover over a chart point to inspect its prediction.
        </div>
      )}

      <div className="daily-chart-scroll">
        <svg
          className="daily-chart-svg"
          width={chartWidth}
          height={chartHeight}
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          style={{
            width: `${chartWidth}px`,
            minWidth: `${chartWidth}px`,
            maxWidth: "none",
            display: "block",
          }}
          role="img"
          aria-label="Interactive line chart showing daily predicted sales"
        >
          <defs>
            <linearGradient
              id="sales-area-gradient"
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop offset="0%" stopColor="#b77a48" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#b77a48" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {yTicks.map((tick, index) => {
            const y = yPosition(tick);
            return (
              <g key={index}>
                <line
                  x1={padding.left}
                  y1={y}
                  x2={chartWidth - padding.right}
                  y2={y}
                  className="chart-grid-line"
                />
                <text
                  x={padding.left - 12}
                  y={y + 4}
                  textAnchor="end"
                  className="chart-axis-label"
                >
                  {Math.abs(tick) >= 1000
                    ? `${(tick / 1000).toFixed(1)}k`
                    : Math.round(tick)}
                </text>
              </g>
            );
          })}

          <path d={areaPath} fill="url(#sales-area-gradient)" />
          <path d={linePath} className="chart-line" />

          {plottedPoints.map((point, index) => (
            <g key={`${point.date ?? "date"}-${index}`}>
              <circle
                cx={point.x}
                cy={point.y}
                r={activeIndex === point.index ? 9 : 6}
                className={
                  activeIndex === point.index
                    ? "chart-point chart-point-active"
                    : "chart-point"
                }
                tabIndex={0}
                role="button"
                aria-label={`${point.date}: predicted sales ${formatSales(point.value)}`}
                onMouseEnter={() => setActiveIndex(point.index)}
                onMouseLeave={() => setActiveIndex(null)}
                onFocus={() => setActiveIndex(point.index)}
                onBlur={() => setActiveIndex(null)}
              >
                <title>{`${point.date}: ${formatSales(point.value)}`}</title>
              </circle>

              {(index % labelInterval === 0 ||
                index === plottedPoints.length - 1) && (
                <text
                  x={point.x}
                  y={chartHeight - 17}
                  textAnchor="middle"
                  className="chart-axis-label"
                >
                  {String(point.date ?? "").slice(5)}
                </text>
              )}
            </g>
          ))}
        </svg>
      </div>

      <div className="chart-footer">
        <span>{points.length} daily predictions</span>
        <span>
          Total: {formatSales(values.reduce((total, value) => total + value, 0))}
        </span>
      </div>
    </div>
  );
}

function ForecastForm({
  store,
  setStore,
  family,
  setFamily,
  startDate,
  setStartDate,
  endDate,
  setEndDate,
  promotion,
  setPromotion,
  stores,
  families,
  optionsLoading,
  optionsError,
  loading,
  error,
  onSubmit,
}) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>Generate a sales forecast</h2>
          <p>Configure the store, product family, forecast period and promotion level.</p>
        </div>
        <span className="panel-icon">↗</span>
      </div>

      <form className="forecast-form" onSubmit={onSubmit}>
        <label>
          Store number
          <select
            value={store}
            onChange={(event) => setStore(event.target.value)}
            disabled={optionsLoading || stores.length === 0}
            required
          >
            {stores.map((storeNumber) => (
              <option key={storeNumber} value={String(storeNumber)}>
                Store {storeNumber}
              </option>
            ))}
          </select>
        </label>

        <label>
          Product family
          <select
            value={family}
            onChange={(event) => setFamily(event.target.value)}
            disabled={optionsLoading || families.length === 0}
            required
          >
            {families.map((productFamily) => (
              <option key={productFamily} value={productFamily}>
                {productFamily}
              </option>
            ))}
          </select>
        </label>

        <label>
          Start date
          <input
            type="date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
            required
          />
        </label>

        <label>
          End date
          <input
            type="date"
            min={startDate}
            value={endDate}
            onChange={(event) => setEndDate(event.target.value)}
            required
          />
        </label>

        <label>
          Promotion value
          <input
            type="number"
            min="0"
            step="1"
            value={promotion}
            onChange={(event) => setPromotion(event.target.value)}
            required
          />
        </label>

        <button type="submit" disabled={loading || optionsLoading}>
          {loading ? "Generating Forecast..." : "Generate Forecast →"}
        </button>
      </form>

      {optionsLoading && (
        <p className="options-status" role="status">
          Loading stores and product families...
        </p>
      )}
      {optionsError && (
        <div className="error-message" role="alert">
          <strong>Options unavailable:</strong> {optionsError}
        </div>
      )}
      {error && (
        <div className="error-message" role="alert">
          <strong>Forecast failed:</strong> {error}
        </div>
      )}
    </section>
  );
}

function ForecastResults({ forecastData, loading, error, formatNumber }) {
  return (
    <section className="panel results-panel">
      <div>
        <h2>Forecast results</h2>
        <p>
          {forecastData
            ? "Predictions returned by your forecasting API."
            : "Submit the form above to generate daily sales predictions."}
        </p>
      </div>

      {loading && (
        <div className="empty-state" role="status">
          <h3>Generating your forecast...</h3>
          <p>Please wait while the model processes your request.</p>
        </div>
      )}

      {!loading && !forecastData && !error && (
        <div className="empty-state">
          <div className="chart-symbol">▥</div>
          <h3>Ready to forecast</h3>
          <p>Choose your store, product family and dates, then generate a prediction.</p>
        </div>
      )}

      {!loading && forecastData && (
        <>
          <div className="stats-grid result-stats">
            <article className="stat-card">
              <p>Total predicted sales</p>
              <h2>{formatNumber(forecastData.total_predicted_sales)}</h2>
            </article>
            <article className="stat-card">
              <p>Average daily sales</p>
              <h2>{formatNumber(forecastData.average_daily_sales)}</h2>
            </article>
            <article className="stat-card">
              <p>Forecast days</p>
              <h2>{forecastData.forecast_days ?? forecastData.forecast.length}</h2>
            </article>
            <article className="stat-card">
              <p>Store / Product</p>
              <h2>{forecastData.store_nbr} / {forecastData.family}</h2>
            </article>
          </div>

          <div className="chart-panel">
            <DailySalesChart data={forecastData.forecast} />
          </div>

          <div className="forecast-table-wrapper">
            <table className="forecast-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Predicted sales</th>
                </tr>
              </thead>
              <tbody>
                {forecastData.forecast.map((item, index) => (
                  <tr key={item.date ?? index}>
                    <td>{item.date}</td>
                    <td>{formatNumber(item.predicted_sales)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function LocalEventsPanel({
  eventsData,
  loading,
  error,
  onLoad,
  store,
  startDate,
  endDate,
}) {
  const events = Array.isArray(eventsData?.events) ? eventsData.events : [];
  const indianEvents = Array.isArray(eventsData?.indian_events) ? eventsData.indian_events : [];

  return (
    <section className="panel analysis-intro">
      <div className="panel-heading">
        <div>
          <h2>Local Events & Holiday Analysis</h2>
          <p>
            Review recorded holidays and events during the selected forecast period
            for the selected store.
          </p>
        </div>
        <span className="panel-icon">📅</span>
      </div>

      <div className="analysis-summary">
        <strong>Selected analysis</strong>
        <span>Store: {store || "—"}</span>
        <span>Period: {startDate || "—"} to {endDate || "—"}</span>
      </div>

      <div style={{ marginTop: 20, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        <p style={{ margin: 0 }}>
          Load dataset events and Indian holidays for the selected date range.
        </p>
        <button
          type="button"
          onClick={onLoad}
          disabled={loading || !store || !startDate || !endDate || endDate < startDate}
          style={{
            border: 0,
            borderRadius: 8,
            padding: "12px 16px",
            background: "#b77a48",
            color: "#fffaf3",
            fontWeight: 700,
            cursor: loading ? "wait" : "pointer",
            opacity: loading ? 0.7 : 1,
          }}
        >
          {loading ? "Loading events…" : "Load events + Indian holidays →"}
        </button>
      </div>

      {error && (
        <div className="error-message" role="alert" style={{ marginTop: 18 }}>
          <strong>Events unavailable:</strong> {error}
        </div>
      )}

      {loading && (
        <div className="empty-state" role="status" style={{ marginTop: 18 }}>
          <h3>Loading holiday and event data…</h3>
          <p>Please wait while the API retrieves events for this period.</p>
        </div>
      )}

      {!loading && eventsData && !error && (
        <div style={{ marginTop: 22 }}>
          <div className="stats-grid result-stats">
            <article className="stat-card">
              <p>Recorded events</p>
              <h2>{Number(eventsData.event_count ?? events.length)}</h2>
            </article>
            <article className="stat-card">
              <p>Store</p>
              <h2>{eventsData.store_nbr ?? store}</h2>
            </article>
            <article className="stat-card">
              <p>Start date</p>
              <h2 style={{ fontSize: 18 }}>{eventsData.start_date ?? startDate}</h2>
            </article>
            <article className="stat-card">
              <p>End date</p>
              <h2 style={{ fontSize: 18 }}>{eventsData.end_date ?? endDate}</h2>
            </article>
          </div>

          {events.length > 0 ? (
            <div className="forecast-table-wrapper" style={{ marginTop: 20 }}>
              <table className="forecast-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Event</th>
                    <th>Type</th>
                    <th>Locale</th>
                    <th>Locale name</th>
                    <th>Transferred</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((event, index) => (
                    <tr key={`${event.date ?? "event"}-${event.description ?? index}-${index}`}>
                      <td>{event.date ?? "—"}</td>
                      <td>{event.description || "—"}</td>
                      <td>{event.type || "—"}</td>
                      <td>{event.locale || "—"}</td>
                      <td>{event.locale_name || "—"}</td>
                      <td>{event.transferred ? "Yes" : "No"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state" style={{ marginTop: 20 }}>
              <h3>No events returned for this period</h3>
              <p>The API did not find any matching event records for the selected dates and store.</p>
            </div>
          )}

          <section className="panel" style={{ marginTop: 22, padding: 20, background: "#fffaf3" }}>
            <div className="panel-heading" style={{ marginBottom: 14 }}>
              <div>
                <h2>Indian Holidays & Andhra Pradesh Festivals</h2>
                <p>
                  Display-only calendar for Indian national holidays and Andhra Pradesh festivals.
                  These events are not used by the Ecuador-trained forecasting model.
                </p>
              </div>
              <span className="panel-icon">🇮🇳</span>
            </div>

            <div className="stats-grid result-stats">
              <article className="stat-card">
                <p>Indian holidays in period</p>
                <h2>{Number(eventsData.indian_event_count ?? indianEvents.length)}</h2>
              </article>
              <article className="stat-card">
                <p>Calendar coverage</p>
                <h2 style={{ fontSize: 17 }}>National + Andhra Pradesh</h2>
              </article>
            </div>

            {indianEvents.length > 0 ? (
              <div className="forecast-table-wrapper" style={{ marginTop: 18 }}>
                <table className="forecast-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Holiday / festival</th>
                      <th>Type</th>
                      <th>Region</th>
                      <th>Forecast impact</th>
                    </tr>
                  </thead>
                  <tbody>
                    {indianEvents.map((event, index) => (
                      <tr key={`india-${event.date}-${event.description}-${index}`}>
                        <td>{event.date || "—"}</td>
                        <td>{event.description || "—"}</td>
                        <td>{event.type || "—"}</td>
                        <td>{event.locale_name || "—"}</td>
                        <td>Display only</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-state" style={{ marginTop: 18 }}>
                <h3>No Indian holidays listed for these dates</h3>
                <p>Try a date range containing a national holiday or a listed festival. Fixed-date holidays are included annually; movable festival dates are currently curated for 2017.</p>
              </div>
            )}
            {eventsData.indian_calendar_note && (
              <p style={{ marginTop: 12, fontSize: 12, color: "#806b58" }}>
                {eventsData.indian_calendar_note}
              </p>
            )}
          </section>

          {eventsData.note && (
            <p style={{ marginTop: 14, fontSize: 12, color: "#806b58" }}>
              {eventsData.note}
            </p>
          )}
          <p style={{ marginTop: 10, fontSize: 11, color: "#806b58" }}>
            Event records provide context for interpreting forecasts. Their presence does not
            prove that an event caused sales to rise or fall.
          </p>
        </div>
      )}
    </section>
  );
}

function App() {
  const [activeSection, setActiveSection] = useState("dashboard");

  const [store, setStore] = useState("1");
  const [family, setFamily] = useState("BEVERAGES");
  const [startDate, setStartDate] = useState("2017-08-16");
  const [endDate, setEndDate] = useState("2017-08-22");
  const [promotion, setPromotion] = useState("0");

  const [stores, setStores] = useState([]);
  const [families, setFamilies] = useState([]);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [optionsError, setOptionsError] = useState("");

  const [forecastData, setForecastData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [storeComparison, setStoreComparison] = useState([]);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonError, setComparisonError] = useState("");
  const [promotionComparison, setPromotionComparison] = useState([]);
  const [promotionComparisonLoading, setPromotionComparisonLoading] = useState(false);
  const [promotionComparisonError, setPromotionComparisonError] = useState("");
  const [eventsData, setEventsData] = useState(null);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsError, setEventsError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadOptions() {
      try {
        setOptionsLoading(true);
        setOptionsError("");
        const response = await fetch(`${API_URL}/api/options`);
        if (!response.ok) {
          throw new Error(`Failed to load options (${response.status}).`);
        }

        const data = await response.json();
        if (!Array.isArray(data.stores) || !Array.isArray(data.product_families)) {
          throw new Error("The API response does not contain valid stores and product families.");
        }
        if (cancelled) return;

        setStores(data.stores);
        setFamilies(data.product_families);

        if (data.stores.length > 0) {
          setStore((current) =>
            data.stores.includes(Number(current)) ? current : String(data.stores[0])
          );
        }
        if (data.product_families.length > 0) {
          setFamily((current) =>
            data.product_families.includes(current) ? current : data.product_families[0]
          );
        }
      } catch (err) {
        if (!cancelled) {
          setOptionsError(
            err instanceof TypeError
              ? "Could not connect to FastAPI to load store and product-family options."
              : err.message || "Unable to load options."
          );
        }
      } finally {
        if (!cancelled) setOptionsLoading(false);
      }
    }

    loadOptions();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleForecast(event) {
    event.preventDefault();
    setError("");
    setForecastData(null);

    if (!store || Number(store) < 1 || Number(store) > 54) {
      setError("Please select a store number between 1 and 54.");
      return;
    }
    if (!family) {
      setError("Please select a product family.");
      return;
    }
    if (!startDate || !endDate || endDate < startDate) {
      setError("Please select valid dates. The end date must be on or after the start date.");
      return;
    }
    if (!Number.isFinite(Number(promotion)) || Number(promotion) < 0) {
      setError("Promotion value must be zero or greater.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/forecast`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          store_nbr: Number(store),
          family,
          start_date: startDate,
          end_date: endDate,
          onpromotion: Number(promotion),
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail =
          typeof data.detail === "string"
            ? data.detail
            : data.detail
              ? JSON.stringify(data.detail)
              : `Request failed with status ${response.status}`;
        throw new Error(detail);
      }
      if (!Array.isArray(data.forecast)) {
        throw new Error("The API response did not contain a valid forecast array.");
      }
      setForecastData(data);
    } catch (err) {
      setError(
        err instanceof TypeError
          ? "Could not connect to FastAPI. Make sure the backend is running on port 8081 and CORS allows http://localhost:5173."
          : err.message || "An unexpected error occurred."
      );
    } finally {
      setLoading(false);
    }
  }

  function formatNumber(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "—";
    return number.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  async function handleCompareStores() {
    setComparisonError("");
    setStoreComparison([]);

    if (!startDate || !endDate || endDate < startDate) {
      setComparisonError("Please choose a valid date range before comparing stores.");
      return;
    }
    if (!family) {
      setComparisonError("Please select a product family before comparing stores.");
      return;
    }
    if (!Array.isArray(stores) || stores.length === 0) {
      setComparisonError("Store options have not loaded yet. Please try again in a moment.");
      return;
    }

    // Compare a manageable group of stores first; the user can change the selected store in the form.
    const selectedStores = stores.slice(0, Math.min(8, stores.length));
    setComparisonLoading(true);
    try {
      const results = await Promise.all(
        selectedStores.map(async (storeNumber) => {
          const response = await fetch(`${API_URL}/api/forecast`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              store_nbr: Number(storeNumber),
              family,
              start_date: startDate,
              end_date: endDate,
              onpromotion: Number(promotion) || 0,
            }),
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) {
            const detail = typeof data.detail === "string" ? data.detail : `Request failed (${response.status})`;
            throw new Error(`Store ${storeNumber}: ${detail}`);
          }
          const total = Number(data.total_predicted_sales);
          if (!Number.isFinite(total)) {
            throw new Error(`Store ${storeNumber}: the API did not return a valid total predicted sales value.`);
          }
          return { store_nbr: Number(storeNumber), total_predicted_sales: total };
        })
      );
      results.sort((a, b) => b.total_predicted_sales - a.total_predicted_sales);
      setStoreComparison(results);
    } catch (err) {
      setComparisonError(
        err instanceof TypeError
          ? "Could not connect to FastAPI. Check that the backend is running on port 8081."
          : err.message || "Unable to compare stores."
      );
    } finally {
      setComparisonLoading(false);
    }
  }

  async function handleComparePromotions() {
    setPromotionComparisonError("");
    setPromotionComparison([]);

    if (!store || !family || !startDate || !endDate || endDate < startDate) {
      setPromotionComparisonError("Please choose a store, product family, and valid date range first.");
      return;
    }

    // Scenario values are user-facing examples of promotion counts, not discount percentages.
    const scenarios = [0, 1, 2, 5];
    setPromotionComparisonLoading(true);
    try {
      const results = await Promise.all(
        scenarios.map(async (promotionValue) => {
          const response = await fetch(`${API_URL}/api/forecast`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              store_nbr: Number(store),
              family,
              start_date: startDate,
              end_date: endDate,
              onpromotion: promotionValue,
            }),
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) {
            const detail = typeof data.detail === "string"
              ? data.detail
              : `Request failed (${response.status})`;
            throw new Error(`Promotion value ${promotionValue}: ${detail}`);
          }
          const total = Number(data.total_predicted_sales);
          if (!Number.isFinite(total)) {
            throw new Error(`Promotion value ${promotionValue}: the API did not return a valid total.`);
          }
          return {
            promotion_value: promotionValue,
            total_predicted_sales: total,
            average_daily_sales: Number(data.average_daily_sales),
          };
        })
      );

      const baseline = results.find((item) => item.promotion_value === 0)?.total_predicted_sales ?? 0;
      const enriched = results.map((item) => ({
        ...item,
        difference_from_no_promotion: item.total_predicted_sales - baseline,
        percentage_change_from_no_promotion: baseline !== 0
          ? ((item.total_predicted_sales - baseline) / Math.abs(baseline)) * 100
          : null,
      }));
      setPromotionComparison(enriched);
    } catch (err) {
      setPromotionComparisonError(
        err instanceof TypeError
          ? "Could not connect to FastAPI. Check that the backend is running on port 8081."
          : err.message || "Unable to compare promotion scenarios."
      );
    } finally {
      setPromotionComparisonLoading(false);
    }
  }

  async function handleLoadEvents() {
    setEventsError("");
    setEventsData(null);

    if (!store || !startDate || !endDate || endDate < startDate) {
      setEventsError("Please select a store and a valid date range first.");
      return;
    }

    setEventsLoading(true);
    try {
      const params = new URLSearchParams({
        start_date: startDate,
        end_date: endDate,
        store_nbr: String(Number(store)),
      });
      const response = await fetch(`${API_URL}/api/holidays?${params.toString()}`);
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const detail = typeof data.detail === "string"
          ? data.detail
          : `Request failed with status ${response.status}`;
        throw new Error(detail);
      }

      if (!Array.isArray(data.events)) {
        throw new Error("The holidays API response did not contain an events array.");
      }

      setEventsData(data);
    } catch (err) {
      setEventsError(
        err instanceof TypeError
          ? "Could not connect to FastAPI. Make sure the backend is running on port 8081."
          : err.message || "Unable to load event data."
      );
    } finally {
      setEventsLoading(false);
    }
  }

  const sectionDetails = {
    dashboard: {
      eyebrow: "RETAIL ANALYTICS / OVERVIEW",
      title: "Sales Forecasting Dashboard",
      subtitle: "Forecast retail demand by store and product family.",
    },
    forecasting: {
      eyebrow: "RETAIL ANALYTICS / FORECASTING",
      title: "Sales Forecasting",
      subtitle: "Generate daily predictions using the connected XGBoost forecasting API.",
    },
    stores: {
      eyebrow: "RETAIL ANALYTICS / STORES",
      title: "Store Analysis",
      subtitle: "Explore predictions for an individual store by selecting a store and generating a forecast.",
    },
    families: {
      eyebrow: "RETAIL ANALYTICS / PRODUCT FAMILIES",
      title: "Product-Family Analysis",
      subtitle: "Explore predictions for a product family by selecting it and generating a forecast.",
    },
    promotions: {
      eyebrow: "RETAIL ANALYTICS / PROMOTIONS",
      title: "Promotion Analysis",
      subtitle: "Compare predicted sales under different promotion-count scenarios for the same store and product family.",
    },
    events: {
      eyebrow: "RETAIL ANALYTICS / LOCAL EVENTS",
      title: "Local Events & Holiday Analysis",
      subtitle: "Review recorded holidays and event dates alongside your store-level forecast period.",
    },
  };

  const details = sectionDetails[activeSection] ?? sectionDetails.dashboard;
  const showModelMetrics = activeSection === "dashboard";
  const showForecastForm = ["dashboard", "forecasting", "stores", "families", "promotions"].includes(activeSection);
  const showForecastResults = ["dashboard", "forecasting", "stores", "families", "promotions"].includes(activeSection);

  const navItems = [
    { id: "dashboard", label: "📊 Sales Dashboard" },
    { id: "forecasting", label: "📈 Forecasting" },
    { id: "stores", label: "🏬 Store Analysis" },
    { id: "families", label: "📦 Product Families" },
    { id: "promotions", label: "🏷️ Promotion Analysis" },
    { id: "events", label: "📅 Local Events" },
  ];

  return (
    <div className="dashboard">
      <aside className="sidebar">
        <h2>Retail<span>Forecast</span></h2>
        <p className="menu-label">WORKSPACE</p>

        <nav className="sidebar-nav" aria-label="Main navigation">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`menu-item ${activeSection === item.id ? "active" : ""}`}
              onClick={() => setActiveSection(item.id)}
              aria-current={activeSection === item.id ? "page" : undefined}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="status-dot" />
          FastAPI Backend
          <small>Port 8081</small>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <p className="eyebrow">{details.eyebrow}</p>
            <h1>{details.title}</h1>
            <p className="subtitle">{details.subtitle}</p>
          </div>
          <div className="model-badge">● XGBoost Model</div>
        </header>

        {showModelMetrics && (
          <section className="stats-grid">
            <article className="stat-card">
              <p>Forecasting Model</p>
              <h2>XGBoost</h2>
              <span>Selected prediction model</span>
            </article>
            <article className="stat-card">
              <p>Validation R²</p>
              <h2>95.25%</h2>
              <span>Historical validation result</span>
            </article>
            <article className="stat-card">
              <p>Validation MAE</p>
              <h2>107.48</h2>
              <span>Mean absolute error</span>
            </article>
            <article className="stat-card">
              <p>Validation RMSE</p>
              <h2>284.78</h2>
              <span>Root mean squared error</span>
            </article>
          </section>
        )}

        {activeSection === "stores" && (
          <section className="panel analysis-intro">
            <h2>Store analysis</h2>
            <p>
              Choose a store in the forecast form below. After generating a forecast,
              the chart and table show the daily predictions for that selected store
              and product family.
            </p>
            {forecastData && (
              <div className="analysis-summary">
                <strong>Current forecast:</strong> Store {forecastData.store_nbr} · {forecastData.family}
                <span>Total predicted sales: {formatNumber(forecastData.total_predicted_sales)}</span>
              </div>
            )}
            <div style={{ marginTop: 22, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
              <div>
                <h3 style={{ margin: "0 0 6px", color: "#65452f", fontSize: 16 }}>Compare stores</h3>
                <p style={{ margin: 0 }}>Compare total predicted sales for the first 8 available stores using the selected product family, dates, and promotion value.</p>
              </div>
              <button type="button" onClick={handleCompareStores} disabled={comparisonLoading || optionsLoading || stores.length === 0} style={{ border: 0, borderRadius: 8, padding: "12px 16px", background: "#b77a48", color: "#fffaf3", fontWeight: 700, cursor: comparisonLoading ? "wait" : "pointer", opacity: comparisonLoading ? 0.7 : 1 }}>
                {comparisonLoading ? "Comparing stores…" : "Compare stores →"}
              </button>
            </div>
            {comparisonError && <div className="error-message"><strong>Comparison error:</strong> {comparisonError}</div>}
            {storeComparison.length > 0 && (
              <div style={{ marginTop: 22 }}>
                <div className="analysis-summary">
                  <strong>Store comparison · {family}</strong>
                  <span>Date range: {startDate} to {endDate} · Promotion value: {Number(promotion) || 0}</span>
                  <span>Highest forecast: Store {storeComparison[0].store_nbr} · {formatNumber(storeComparison[0].total_predicted_sales)}</span>
                </div>
                <div style={{ display: "grid", gap: 14, marginTop: 20 }}>
                  {storeComparison.map((item, index) => {
                    const maxValue = Math.max(...storeComparison.map((row) => row.total_predicted_sales), 1);
                    const width = Math.max(2, (item.total_predicted_sales / maxValue) * 100);
                    return (
                      <div key={item.store_nbr} style={{ display: "grid", gridTemplateColumns: "90px minmax(0, 1fr) 125px", gap: 12, alignItems: "center" }}>
                        <span style={{ color: "#65452f", fontSize: 13, fontWeight: 600 }}>{index === 0 ? "🏆 " : ""}Store {item.store_nbr}</span>
                        <div style={{ height: 16, borderRadius: 99, overflow: "hidden", background: "#ead9c3" }}>
                          <div style={{ width: `${width}%`, height: "100%", borderRadius: 99, background: "#b77a48" }} />
                        </div>
                        <strong style={{ color: "#986039", textAlign: "right", fontSize: 13 }}>{formatNumber(item.total_predicted_sales)}</strong>
                      </div>
                    );
                  })}
                </div>
                <p style={{ marginTop: 18, fontSize: 11, color: "#806b58" }}>These are model predictions for the selected inputs, not actual observed sales. This comparison currently covers up to 8 stores.</p>
              </div>
            )}
          </section>
        )}

        {activeSection === "families" && (
          <section className="panel analysis-intro">
            <h2>Product-family analysis</h2>
            <p>
              Choose a product family in the forecast form below. After generating a
              forecast, review its daily predicted sales and total for the selected
              store and date range.
            </p>
            {forecastData && (
              <div className="analysis-summary">
                <strong>Current forecast:</strong> {forecastData.family} · Store {forecastData.store_nbr}
                <span>Total predicted sales: {formatNumber(forecastData.total_predicted_sales)}</span>
              </div>
            )}
          </section>
        )}

        {activeSection === "promotions" && (
          <section className="panel analysis-intro">
            <h2>Promotion scenario comparison</h2>
            <p>
              Compare the model's predicted total sales for promotion values 0, 1, 2, and 5,
              keeping the selected store, product family, and forecast dates the same.
            </p>
            <div className="analysis-summary">
              <strong>Selected scenario:</strong> Store {store} · {family}
              <span>Forecast period: {startDate} to {endDate}</span>
              <span>Promotion value means the numeric <code>onpromotion</code> input used by the model; it is not a discount percentage.</span>
            </div>
            <div style={{ marginTop: 22, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
              <div>
                <h3 style={{ margin: "0 0 6px", color: "#65452f", fontSize: 16 }}>Compare promotion levels</h3>
                <p style={{ margin: 0 }}>Generate four forecasts with all other inputs held constant.</p>
              </div>
              <button
                type="button"
                onClick={handleComparePromotions}
                disabled={promotionComparisonLoading || optionsLoading || !store || !family}
                style={{ border: 0, borderRadius: 8, padding: "12px 16px", background: "#b77a48", color: "#fffaf3", fontWeight: 700, cursor: promotionComparisonLoading ? "wait" : "pointer", opacity: promotionComparisonLoading ? 0.7 : 1 }}
              >
                {promotionComparisonLoading ? "Comparing scenarios…" : "Compare promotions →"}
              </button>
            </div>
            {promotionComparisonError && (
              <div className="error-message" role="alert"><strong>Comparison error:</strong> {promotionComparisonError}</div>
            )}
            {promotionComparisonLoading && (
              <div className="empty-state" role="status">
                <h3>Comparing promotion scenarios…</h3>
                <p>Please wait while the forecasting API returns four predictions.</p>
              </div>
            )}
            {promotionComparison.length > 0 && (
              <div style={{ marginTop: 22 }}>
                {(() => {
                  const baseline = promotionComparison.find((item) => item.promotion_value === 0);
                  const highest = [...promotionComparison].sort((a, b) => b.total_predicted_sales - a.total_predicted_sales)[0];
                  const maxValue = Math.max(...promotionComparison.map((item) => item.total_predicted_sales), 1);
                  return (
                    <>
                      <div className="analysis-summary">
                        <strong>Highest predicted total: promotion value {highest.promotion_value}</strong>
                        <span>Total predicted sales: {formatNumber(highest.total_predicted_sales)}</span>
                        {baseline && <span>No-promotion reference total: {formatNumber(baseline.total_predicted_sales)}</span>}
                      </div>
                      <div style={{ display: "grid", gap: 18, marginTop: 20 }}>
                        {promotionComparison.map((item) => (
                          <div key={item.promotion_value}>
                            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, marginBottom: 7, color: "#65452f", fontSize: 13 }}>
                              <strong>Promotion value {item.promotion_value}{item.promotion_value === 0 ? " · Reference" : ""}</strong>
                              <strong>{formatNumber(item.total_predicted_sales)}</strong>
                            </div>
                            <div style={{ height: 16, borderRadius: 99, overflow: "hidden", background: "#ead9c3" }}>
                              <div style={{ width: `${Math.max(2, item.total_predicted_sales / maxValue * 100)}%`, height: "100%", borderRadius: 99, background: item.promotion_value === highest.promotion_value ? "#986039" : "#b77a48" }} />
                            </div>
                            <p style={{ margin: "6px 0 0", fontSize: 12, color: "#806b58" }}>
                              {item.promotion_value === 0
                                ? "Reference scenario with onpromotion = 0."
                                : `Difference from reference: ${item.difference_from_no_promotion >= 0 ? "+" : ""}${formatNumber(item.difference_from_no_promotion)}${item.percentage_change_from_no_promotion === null ? "" : ` (${item.percentage_change_from_no_promotion >= 0 ? "+" : ""}${item.percentage_change_from_no_promotion.toFixed(2)}%)`}.`}
                            </p>
                          </div>
                        ))}
                      </div>
                      <div className="forecast-table-wrapper">
                        <table className="forecast-table">
                          <thead><tr><th>Promotion value</th><th>Total predicted sales</th><th>Average daily sales</th><th>Difference vs 0</th><th>% change vs 0</th></tr></thead>
                          <tbody>
                            {promotionComparison.map((item) => (
                              <tr key={`promotion-table-${item.promotion_value}`}>
                                <td>{item.promotion_value}</td>
                                <td>{formatNumber(item.total_predicted_sales)}</td>
                                <td>{formatNumber(item.average_daily_sales)}</td>
                                <td>{item.difference_from_no_promotion >= 0 ? "+" : ""}{formatNumber(item.difference_from_no_promotion)}</td>
                                <td>{item.percentage_change_from_no_promotion === null ? "—" : `${item.percentage_change_from_no_promotion >= 0 ? "+" : ""}${item.percentage_change_from_no_promotion.toFixed(2)}%`}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <p style={{ marginTop: 14, fontSize: 11, color: "#806b58" }}>
                        These are model predictions, not proof of a causal promotion effect. Promotion values are counts/inputs expected by your model, not discount percentages. Higher predicted sales do not necessarily mean higher profit.
                      </p>
                    </>
                  );
                })()}
              </div>
            )}
          </section>
        )}

        {activeSection === "events" && (
          <LocalEventsPanel
            eventsData={eventsData}
            loading={eventsLoading}
            error={eventsError}
            onLoad={handleLoadEvents}
            store={store}
            startDate={startDate}
            endDate={endDate}
          />
        )}

        {showForecastForm && (
          <ForecastForm
            store={store}
            setStore={setStore}
            family={family}
            setFamily={setFamily}
            startDate={startDate}
            setStartDate={setStartDate}
            endDate={endDate}
            setEndDate={setEndDate}
            promotion={promotion}
            setPromotion={setPromotion}
            stores={stores}
            families={families}
            optionsLoading={optionsLoading}
            optionsError={optionsError}
            loading={loading}
            error={error}
            onSubmit={handleForecast}
          />
        )}

        {showForecastResults && (
          <ForecastResults
            forecastData={forecastData}
            loading={loading}
            error={error}
            formatNumber={formatNumber}
          />
        )}

        <footer>
          STORE AND PRODUCT-FAMILY SALES FORECASTING UNDER PROMOTIONS AND LOCAL EVENTS
          <br />
          React + Vite + FastAPI + XGBoost
        </footer>
      </main>
    </div>
  );
}

export default App;
