import { getMonthData, LOTS } from "./db.js";
import { getDeliveryCompletion, getMonthTotals } from "./matrix.js?v=2";
import { formatMoney } from "./ui.js";

const MONTH_FORMAT = new Intl.DateTimeFormat("en-PH", { month: "short", timeZone: "UTC" });
const PERIOD_FORMAT = new Intl.DateTimeFormat("en-PH", { month: "long", year: "numeric", timeZone: "UTC" });
const PERCENT_FORMAT = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 1 });
const COMPACT_PESOS = new Intl.NumberFormat("en-PH", {
  style: "currency", currency: "PHP", notation: "compact", maximumFractionDigits: 1
});

let chartLibrary;
let historyRequest;
let revision = 0;

function loadChartLibrary() {
  if (!chartLibrary) {
    chartLibrary = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/chart.js@4.6.1/dist/chart.umd.min.js";
      script.onload = () => resolve(window.Chart);
      script.onerror = () => {
        script.remove();
        reject(new Error("Chart.js could not be loaded."));
      };
      document.head.append(script);
    }).catch(error => {
      chartLibrary = undefined;
      throw error;
    });
  }
  return chartLibrary;
}

function getHistory(year, month) {
  const key = `${year}-${month}`;
  if (historyRequest?.key === key) return historyRequest;
  const periods = Array.from({ length: 6 }, (_, index) =>
    new Date(Date.UTC(year, month - 6 + index, 1))
  ).filter(date => date.getUTCFullYear() >= 2026);
  const values = Promise.all(periods.slice(0, -1).map(async date => {
    const monthKey = date.toISOString().slice(0, 7);
    const totals = getMonthTotals(await getMonthData(monthKey), LOTS);
    const proposed = Object.values(totals.lots).reduce((sum, lot) => sum + lot.proposedAmount, 0);
    return getDeliveryCompletion(proposed, totals.undeliveredAmount);
  }));
  historyRequest = { key, periods, values };
  return historyRequest;
}

function showChart(Chart, id, configuration, description) {
  const canvas = document.getElementById(id);
  canvas.setAttribute("aria-label", description);
  canvas.hidden = false;
  const existing = Chart.getChart(canvas);
  if (existing) {
    existing.data = configuration.data;
    existing.update("none");
  } else {
    new Chart(canvas, configuration);
  }
  document.getElementById(`${id}Status`).textContent = "";
}

function showChartStatus(id, message) {
  document.getElementById(id).hidden = true;
  document.getElementById(`${id}Status`).textContent = message;
}

export async function renderDashboardCharts(year, month, lots, proposed, undelivered) {
  const requestRevision = ++revision;
  const amountsId = "dashboardAmountsChart";
  const trendId = "dashboardTrendChart";
  const history = getHistory(year, month);
  const trendResult = history.values.then(values => ({ values }), error => ({ error }));
  const period = PERIOD_FORMAT.format(history.periods.at(-1));
  const baseOptions = { responsive: true, maintainAspectRatio: false, animation: false };

  try {
    const Chart = await loadChartLibrary();
    if (requestRevision !== revision) return;
    showChart(Chart, amountsId, {
      type: "bar",
      data: {
        labels: lots.map(lot => lot.label),
        datasets: [
          { label: "Proposed", data: lots.map(lot => lot.proposed), backgroundColor: "#2f6fbd", borderRadius: 4 },
          { label: "Delivered", data: lots.map(lot => lot.delivered), backgroundColor: "#26734d", borderRadius: 4 }
        ]
      },
      options: {
        ...baseOptions,
        scales: { x: { grid: { display: false } }, y: { beginAtZero: true, ticks: { callback: value => COMPACT_PESOS.format(value) } } },
        plugins: { legend: { position: "bottom" }, tooltip: { callbacks: { label: context => `${context.dataset.label}: ${formatMoney(context.parsed.y)}` } } }
      }
    }, `Proposed and delivered amounts for ${period}. ${lots.map(lot =>
      `${lot.label}: ${formatMoney(lot.proposed)} proposed, ${formatMoney(lot.delivered)} delivered`).join(". ")}`);

    if (Chart.getChart(trendId)?.$period !== period) showChartStatus(trendId, "Loading monthly history…");
    const result = await trendResult;
    if (requestRevision !== revision) return;
    if (result.error) {
      if (historyRequest === history) historyRequest = undefined;
      showChartStatus(trendId, "Unable to load monthly delivery history.");
      return;
    }
    const values = [...result.values, getDeliveryCompletion(proposed, undelivered)];
    if (values.every(value => value === null)) {
      showChartStatus(trendId, "No proposed value was recorded for these months.");
      return;
    }
    showChart(Chart, trendId, {
      type: "line",
      data: {
        labels: history.periods.map(date => MONTH_FORMAT.format(date)),
        datasets: [{ label: "Delivery completion", data: values, borderColor: "#2f6fbd", backgroundColor: "#2f6fbd", pointRadius: 4, spanGaps: false }]
      },
      options: {
        ...baseOptions,
        scales: { x: { grid: { display: false } }, y: { min: 0, max: 100, ticks: { callback: value => `${value}%` } } },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: context => `${PERCENT_FORMAT.format(context.parsed.y)}% complete` } } }
      }
    }, `Delivery completion by value. ${history.periods.map((date, index) =>
      `${PERIOD_FORMAT.format(date)}: ${values[index] === null ? "no proposed value" : `${PERCENT_FORMAT.format(values[index])}%`}`).join(". ")}`);
    Chart.getChart(trendId).$period = period;
  } catch (error) {
    if (requestRevision !== revision) return;
    console.error(error);
    showChartStatus(amountsId, "Unable to display delivery amounts chart.");
    showChartStatus(trendId, "Unable to display the delivery trend chart.");
  }
}

export function resetDashboardCharts() {
  revision += 1;
  historyRequest = undefined;
  for (const id of ["dashboardAmountsChart", "dashboardTrendChart"]) {
    window.Chart?.getChart(id)?.destroy();
    showChartStatus(id, "Loading chart…");
  }
}
