import {
  addUnit,
  ensureMonthData,
  ensureYear,
  getAllMonthData,
  getAuditLogs,
  getLotReportData,
  getAvailableYears,
  getMonthData,
  getPreviousMonthKey,
  getUnits,
  LOTS,
  makeId,
  saveMonthData,
  subscribeToItemCatalog,
  subscribeToMonthData
} from "./db.js";
import {
  auth,
  authReady,
  getMember,
  isAdminEmail,
  LOGIN_SESSION_KEY,
  memberRefFor,
  normalizeEmail,
  onAuthStateChanged,
  loginUser,
  registerUser,
  resetPassword,
  signInWithGoogle,
  signOutUser
} from "./auth.js";
import { db } from "./firebase-config.js";
import {
  addDoc,
  collection,
  serverTimestamp,
  setDoc
} from "../vendor/firebase/10.12.2/firebase-firestore.js";
import {
  addComment,
  addReply,
  canDeleteComment,
  canEditComment,
  commentCellKey,
  commentTargetLabel,
  deleteComment,
  ensureDisplayName,
  getAllCommentsWithReplies,
  getAllNotifications,
  getReadCommentIds,
  getReadNotificationIds,
  markAllNotificationsRead,
  markCommentRead,
  markNotificationRead,
  setCommentResolved,
  subscribeToComments,
  subscribeToNotifications,
  subscribeToReplies,
  updateComment
} from "./comments.js";
import { buildLotReport, downloadLotReport, exportAllData, exportCurrentLot, printLotReport } from "./export.js";
import { getDeliveryCompletion, getDeliveryStatus, getItemTotals, getRowStatus } from "./matrix.js?v=2";
import { formatDate, formatMoney, formatQuantity, renderItemChoices, renderLotTabs, renderMatrix } from "./ui.js";
import { renderDashboardCharts, resetDashboardCharts } from "./dashboard-charts.js?v=2";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];
const APP_VIEWS = new Set([
  "matrix", "overview", "catch-up-logs", "comments", "notifications", "login-history",
  "users", "config", "export", "audit", "restricted"
]);
const FREEZE_HEADER_STORAGE_KEY = "foodstuff-freeze-header";
const FREEZE_PANES_STORAGE_KEY = "foodstuff-freeze-panes";
const today = new Date();
const state = {
  year: Math.max(2026, today.getFullYear()),
  monthNumber: today.getFullYear() < 2026 ? 10 : today.getMonth() + 1,
  lotId: LOTS[0].id,
  monthData: null,
  units: [],
  configurationError: false,
  configurationLoaded: false,
  toastTimer: null,
  comments: [],
  notifications: [],
  unsubscribeComments: null,
  unsubscribeMonth: null,
  unsubscribeNotifications: null,
  unsubscribeItemCatalog: null,
  itemCatalog: new Map(),
  unsubscribeReplies: null,
  matrixCardIndex: 0,
  activeCellRef: null,
  activeCommentId: null,
  replies: [],
  overviewHighlightItemId: ""
};

const navigationParams = new URLSearchParams(window.location.search);
const navigationYear = Number(navigationParams.get("year"));
const navigationMonth = Number(navigationParams.get("month"));
if (Number.isInteger(navigationYear) && navigationYear >= 2026) state.year = navigationYear;
if (Number.isInteger(navigationMonth) && navigationMonth >= 1 && navigationMonth <= 12) {
  state.monthNumber = navigationMonth;
}
if (LOTS.some(lot => lot.id === navigationParams.get("lot"))) {
  state.lotId = navigationParams.get("lot");
}
let pendingNavigation = navigationParams.has("itemId")
  ? {
    itemId: navigationParams.get("itemId"),
    columnKey: navigationParams.get("columnKey"),
    deliveryDateId: navigationParams.get("deliveryDateId"),
    catchUpId: navigationParams.get("catchUpId"),
    commentId: navigationParams.get("commentId")
  }
  : null;
let contextVersion = 0;
let persistenceQueue = Promise.resolve();
let latestSaveRequest = 0;
let authStateGeneration = 0;
let pendingAccessTimer = null;
let currentUser = null;
let messageAfterSignOut = "";
let registrationInProgress = false;
let loginInProgress = false;

function activeView() {
  const requested = window.location.hash.slice(1);
  return requested || "matrix";
}

function setActiveView(view = activeView(), updateHash = false) {
  const allowedView = APP_VIEWS.has(view) ? view : "matrix";
  if (!APP_VIEWS.has(view) && window.location.hash) {
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}#matrix`
    );
  }
  const adminOnlyView = ["login-history", "users", "audit", "config"].includes(allowedView);
  const nextView = adminOnlyView && !isAdminEmail(currentUser?.email) ? "restricted" : allowedView;
  if (updateHash && window.location.hash !== `#${nextView}`) {
    window.history.pushState(null, "", `#${nextView}`);
  }

  const viewChanged = document.querySelector("[data-app-view]:not([hidden])")?.dataset.appView !== nextView;
  document.querySelectorAll("[data-app-view]").forEach(section => {
    section.hidden = section.dataset.appView !== nextView;
  });
  if (viewChanged) window.scrollTo(0, 0);
  document.getElementById("appShell").classList.toggle("catchup-summary-print", nextView === "catch-up-logs");
  const hideWorkspacePeriod = ["audit", "comments", "users", "login-history", "config", "export"].includes(nextView);
  document.getElementById("workspacePeriod").hidden = hideWorkspacePeriod;
  document.getElementById("selectedYearHeading").hidden = hideWorkspacePeriod;
  if (nextView === "matrix") highlightOverviewItemInMatrix();
  document.querySelectorAll("[data-view-link]").forEach(link => {
    const selected = link.dataset.viewLink === nextView;
    link.classList.toggle("active", selected);
    if (selected) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  const embeddedFrame = document.querySelector(`[data-app-view="${nextView}"] iframe[data-src]`);
  if (embeddedFrame && !embeddedFrame.dataset.loaded) {
    embeddedFrame.dataset.loaded = "true";
    embeddedFrame.src = embeddedFrame.dataset.src;
  }
  document.getElementById("commentsPanelToggle").setAttribute(
    "aria-expanded",
    String(nextView === "notifications")
  );
  setSidebarOpen(false);
  if (nextView === "config") renderConfigurationView();
  if (nextView === "overview") renderSummaryTable();
  if (nextView === "catch-up-logs") renderCatchupLogs();
  if (nextView === "export") prepareLotReport();
  const viewTitles = {
    matrix: "Monthly Matrix",
    overview: "Dashboard",
    "catch-up-logs": "Catch-up Logs and Delivery Summary",
    comments: "Comments Center",
    notifications: "Notifications",
    "login-history": "Login History",
    users: "Users & Access",
    config: "Configuration",
    export: "Print / Export",
    audit: "Activity Logs",
    restricted: "Access restricted"
  };
  document.title = `${viewTitles[nextView] || "Foodstuff Delivery Monitoring"} · DSWD Sanctuary Center`;
}

function setViewState(id, message, kind = "") {
  const element = document.getElementById(id);
  if (!element) return;
  element.textContent = message;
  element.classList.toggle("state-error", kind === "error");
  element.classList.toggle("state-success", kind === "success");
  element.hidden = !message;
}

function getOverviewRecords() {
  return LOTS.flatMap(lot => {
    const lotData = state.monthData?.lots?.[lot.id] || { items: [], deliveryDates: [] };
    return lotData.items.map(item => {
      const totals = getItemTotals(item, lotData.deliveryDates);
      return {
        item,
        lot,
        totals,
        status: getRowStatus(totals),
        orderedAmount: totals.proposedAmount
      };
    });
  });
}

function getVisibleOverviewRecords(records) {
  const search = document.getElementById("overviewItemSearch").value.trim().toLocaleLowerCase();
  const selectedLot = document.getElementById("overviewLotFilter").value;
  const selectedStatus = document.querySelector("[data-overview-status].active")?.dataset.overviewStatus || "all";
  return records.filter(record => (
    (!search || String(record.item.name || "").toLocaleLowerCase().includes(search))
    && (!selectedLot || selectedLot === record.lot.id)
    && (selectedStatus === "all" || selectedStatus === record.status)
  ));
}

function overviewRecordStatusText(record) {
  const unit = record.item.unit || "";
  const status = getDeliveryStatus(record.totals);
  if (record.totals.overDelivered) {
    return `${status} by ${formatQuantity(record.totals.actual - record.totals.proposed)}${unit ? ` ${unit}` : ""}`;
  }
  if (status === "Partially Delivered") {
    return `${status} · ${formatQuantity(record.totals.undelivered)}${unit ? ` ${unit}` : ""} remaining · Last delivery: ${formatDate(record.totals.lastDeliveryDate)}`;
  }
  return status;
}

function highlightOverviewItemInMatrix() {
  if (!state.overviewHighlightItemId) return;
  const row = [...document.querySelectorAll("#matrixBody tr[data-item-id]")]
    .find(candidate => candidate.dataset.itemId === state.overviewHighlightItemId);
  if (!row || row.closest("[hidden]")) return;
  showMatrixCardFor(row);
  state.overviewHighlightItemId = "";
  row.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
  row.classList.add("summary-item-flash");
  window.setTimeout(() => row.classList.remove("summary-item-flash"), 1900);
}

function downloadOverviewCsv() {
  const records = getVisibleOverviewRecords(getOverviewRecords());
  const rows = [[
    "Lot", "Item", "Unit", "Unit price (PHP)", "Ordered quantity",
    "Delivered quantity", "Delivered amount (PHP)", "Undelivered quantity",
    "Undelivered amount (PHP)", "Status"
  ]];
  for (const record of records) {
    const unit = record.item.unit || "";
    rows.push([
      record.lot.description ? `${record.lot.name} ${record.lot.description}` : record.lot.name,
      record.item.name || "Unnamed item",
      unit,
      Number(record.item.unitPrice || 0),
      record.totals.proposed,
      record.totals.actual,
      record.totals.actualAmount,
      record.totals.undelivered,
      record.totals.undeliveredAmount,
      overviewRecordStatusText(record)
    ]);
  }
  const csv = rows.map(row => row.map(value =>
    `"${String(value ?? "").replaceAll('"', '""')}"`
  ).join(",")).join("\r\n");
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `foodstuff-overview-${state.year}-${String(state.monthNumber).padStart(2, "0")}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

const completionFormat = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 1 });

function renderDeliveryCompletion(label, progress, proposed, undelivered) {
  const percentage = getDeliveryCompletion(proposed, undelivered);
  label.textContent = percentage === null ? "No proposed value" : `${completionFormat.format(percentage)}%`;
  progress.value = percentage ?? 0;
  progress.classList.toggle("is-complete", percentage === 100);
}

function renderSummaryTable() {
  const body = document.getElementById("summaryRows");
  const table = document.getElementById("overviewTable");
  const emptyState = document.getElementById("overviewEmptyState");
  const cards = document.getElementById("lotSummary");
  const metrics = document.getElementById("dashboardMetrics");
  const lotFilter = document.getElementById("overviewLotFilter");
  if (!body || !table || !emptyState || !cards || !lotFilter) return;
  if (!state.monthData) {
    metrics.hidden = true;
    setViewState("overviewViewState", "Loading monthly overview…");
    return;
  }

  if (lotFilter.options.length === 1) {
    for (const lot of LOTS) {
      const option = document.createElement("option");
      option.value = lot.id;
      option.textContent = lot.description ? `${lot.name} · ${lot.description}` : lot.name;
      lotFilter.append(option);
    }
  }

  const monthDate = new Date(Date.UTC(state.year, state.monthNumber - 1, 1, 12));
  document.getElementById("overviewPeriod").textContent =
    new Intl.DateTimeFormat("en-PH", { month: "long", year: "numeric", timeZone: "Asia/Manila" }).format(monthDate);
  cards.replaceChildren();
  body.replaceChildren();
  if (state.configurationError) {
    metrics.hidden = true;
    table.hidden = true;
    emptyState.hidden = true;
    setViewState("overviewViewState", "Unable to load monthly overview data.", "error");
    return;
  }
  const selectedLot = lotFilter.value;
  const activeSearch = document.getElementById("overviewItemSearch").value.trim();
  const selectedStatus = document.querySelector("[data-overview-status].active")?.dataset.overviewStatus || "all";
  const allRecords = getOverviewRecords();
  const visibleRecords = getVisibleOverviewRecords(allRecords);
  const visibleRecordsByLot = new Map(LOTS.map(lot => [lot.id, []]));
  let orderedAmount = 0;
  let deliveredAmount = 0;
  let undeliveredAmount = 0;
  const lotAmounts = [];

  for (const lot of LOTS) {
    const records = allRecords.filter(record => record.lot.id === lot.id);
    const lotUndeliveredAmount = records.reduce((sum, record) => sum + record.totals.undeliveredAmount, 0);
    const lotProposedAmount = records.reduce((sum, record) => sum + record.totals.proposedAmount, 0);
    const lotDeliveredAmount = records.reduce((sum, record) => sum + record.totals.actualAmount, 0);
    lotAmounts.push({ label: lot.name, proposed: lotProposedAmount, delivered: lotDeliveredAmount });
    const card = document.createElement("button");
    card.type = "button";
    card.className = `lot-summary-card${selectedLot === lot.id ? " selected" : ""}`;
    card.setAttribute("aria-pressed", String(selectedLot === lot.id));
    const lotName = document.createElement("strong");
    lotName.textContent = lot.description ? `${lot.name} · ${lot.description}` : lot.name;
    const completion = document.createElement("span");
    completion.className = "dashboard-lot-completion";
    const progress = document.createElement("progress");
    progress.className = "dashboard-progress";
    progress.max = 100;
    progress.setAttribute("aria-hidden", "true");
    renderDeliveryCompletion(completion, progress, lotProposedAmount, lotUndeliveredAmount);
    card.append(lotName, completion, progress);
    card.addEventListener("click", () => {
      lotFilter.value = lot.id;
      setActiveView("catch-up-logs", true);
      renderSummaryTable();
      const target = table.hidden
        ? emptyState
        : document.getElementById(`overview-lot-${lot.id}`) || emptyState;
      target?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    cards.append(card);

    visibleRecordsByLot.set(lot.id, visibleRecords.filter(record => record.lot.id === lot.id));
    orderedAmount += lotProposedAmount;
    deliveredAmount += lotDeliveredAmount;
    undeliveredAmount += lotUndeliveredAmount;
  }

  document.getElementById("dashboardProposed").textContent = formatMoney(orderedAmount);
  document.getElementById("dashboardDelivered").textContent = formatMoney(deliveredAmount);
  document.getElementById("dashboardUndelivered").textContent = formatMoney(undeliveredAmount);
  renderDeliveryCompletion(document.getElementById("dashboardCompletion"),
    document.getElementById("dashboardProgress"), orderedAmount, undeliveredAmount);
  metrics.hidden = false;
  if (activeView() === "overview") {
    renderDashboardCharts(state.year, state.monthNumber, lotAmounts, orderedAmount, undeliveredAmount);
  }

  table.hidden = visibleRecords.length === 0;
  emptyState.hidden = visibleRecords.length > 0;
  emptyState.textContent = allRecords.length
    ? "No items match these filters."
    : "No items entered for this month";

  for (const lot of LOTS) {
    const records = visibleRecordsByLot.get(lot.id);
    const showEmptyLot = !activeSearch
      && selectedStatus === "all"
      && (!selectedLot || selectedLot === lot.id);
    if (!records.length && !showEmptyLot) continue;
    const heading = document.createElement("tr");
    heading.className = "summary-lot-heading";
    heading.id = `overview-lot-${lot.id}`;
    const headingCell = document.createElement("th");
    headingCell.scope = "rowgroup";
    headingCell.colSpan = 9;
    headingCell.textContent = lot.description ? `${lot.name} ${lot.description}` : lot.name;
    heading.append(headingCell);
    body.append(heading);

    if (!records.length) {
      const emptyLotRow = document.createElement("tr");
      emptyLotRow.className = "summary-no-items";
      const emptyLotCell = document.createElement("td");
      emptyLotCell.colSpan = 9;
      emptyLotCell.textContent = "No items entered in this lot for the selected month.";
      emptyLotRow.append(emptyLotCell);
      body.append(emptyLotRow);
    }

    let lotDeliveredAmount = 0;
    let lotUndeliveredAmount = 0;
    for (const record of records) {
      const { item, totals, status } = record;
      const row = document.createElement("tr");
      row.className = "summary-item-row";
      const itemCell = document.createElement("td");
      const openItem = document.createElement("button");
      openItem.type = "button";
      openItem.className = "summary-item-link";
      openItem.textContent = item.name || "Unnamed item";
      openItem.addEventListener("click", () => {
        resetMatrixFilters();
        state.lotId = lot.id;
        state.overviewHighlightItemId = item.id;
        render();
        subscribeToCurrentContext();
        setActiveView("matrix", true);
      });
      itemCell.append(openItem);
      const unit = item.unit || "";
      const cells = [
        itemCell,
        unit,
        formatMoney(Number(item.unitPrice || 0)),
        `${formatQuantity(totals.proposed)}${unit ? ` ${unit}` : ""}`,
        `${formatQuantity(totals.actual)}${unit ? ` ${unit}` : ""}`,
        formatMoney(totals.actualAmount),
        `${formatQuantity(totals.undelivered)}${unit ? ` ${unit}` : ""}`,
        formatMoney(totals.undeliveredAmount)
      ];
      for (const [index, value] of cells.entries()) {
        const cell = index === 0 ? itemCell : document.createElement("td");
        if (index > 0) cell.textContent = value;
        if (index === 1) cell.classList.add("summary-unit-cell");
        if ([2, 3, 4, 5, 6, 7].includes(index)) cell.classList.add("summary-number");
        row.append(cell);
      }
      const statusCell = document.createElement("td");
      statusCell.className = "summary-status-cell";
      const statusBadge = document.createElement("span");
      statusBadge.className = `summary-status summary-status-${status}`;
      statusBadge.textContent = totals.overDelivered ? getDeliveryStatus(totals) : overviewRecordStatusText(record);
      statusCell.append(statusBadge);
      if (totals.overDelivered) {
        const overDeliveryNote = document.createElement("small");
        overDeliveryNote.className = "summary-overdelivery";
        overDeliveryNote.textContent = `Over-delivered by ${formatQuantity(totals.actual - totals.proposed)}${unit ? ` ${unit}` : ""}`;
        statusCell.append(overDeliveryNote);
      }
      row.append(statusCell);
      body.append(row);
      lotDeliveredAmount += totals.actualAmount;
      lotUndeliveredAmount += totals.undeliveredAmount;
    }

    const subtotal = document.createElement("tr");
    subtotal.className = "summary-lot-subtotal";
    const subtotalLabel = document.createElement("th");
    subtotalLabel.scope = "row";
    subtotalLabel.colSpan = 5;
    subtotalLabel.textContent = `${lot.name} subtotal`;
    const deliveredSubtotal = document.createElement("td");
    deliveredSubtotal.className = "summary-number";
    deliveredSubtotal.textContent = formatMoney(lotDeliveredAmount);
    const emptySubtotal = document.createElement("td");
    const undeliveredSubtotal = document.createElement("td");
    undeliveredSubtotal.className = "summary-number";
    undeliveredSubtotal.textContent = formatMoney(lotUndeliveredAmount);
    const statusSubtotal = document.createElement("td");
    subtotal.append(subtotalLabel, deliveredSubtotal, emptySubtotal, undeliveredSubtotal, statusSubtotal);
    body.append(subtotal);
  }

  const foot = document.getElementById("summaryFoot");
  foot.replaceChildren();
  const totalRow = document.createElement("tr");
  totalRow.className = "summary-month-total";
  const totalLabel = document.createElement("th");
  totalLabel.scope = "row";
  totalLabel.colSpan = 3;
  totalLabel.textContent = "Month grand total";
  totalRow.append(totalLabel);
  for (const [label, amount, span] of [
    ["Ordered amount", orderedAmount, 2],
    ["Delivered amount", deliveredAmount, 1],
    ["", 0, 1],
    ["Undelivered amount", undeliveredAmount, 1],
    ["", 0, 1]
  ]) {
    const cell = document.createElement("td");
    cell.colSpan = span;
    cell.className = "summary-number";
    if (label) {
      const totalDescription = document.createElement("small");
      totalDescription.textContent = label;
      const totalValue = document.createElement("strong");
      totalValue.textContent = formatMoney(amount);
      cell.append(totalDescription, totalValue);
    }
    totalRow.append(cell);
  }
  foot.append(totalRow);

  setViewState("overviewViewState", "");
}

function renderConfigurationView() {
  const units = document.getElementById("configurationUnits");
  const lots = document.getElementById("configurationLots");
  if (!units || !lots) return;
  units.replaceChildren();
  lots.replaceChildren();
  if (state.configurationError) setViewState("configViewState", "Unable to load configuration data. Check your connection and try again.", "error");
  else if (!state.configurationLoaded) setViewState("configViewState", "Loading configuration…");
  else if (!state.units.length) setViewState("configViewState", "No records yet");
  else setViewState("configViewState", "");
  for (const unit of state.units) {
    const item = document.createElement("li");
    item.textContent = unit;
    units.append(item);
  }
  for (const lot of LOTS) {
    const item = document.createElement("li");
    item.textContent = lot.description ? `${lot.name} · ${lot.description}` : lot.name;
    lots.append(item);
  }
}

function setSidebarOpen(open) {
  const shell = document.getElementById("appShell");
  const toggle = document.getElementById("menuToggleButton");
  const sidebar = document.getElementById("sidebar");
  shell.classList.toggle("sidebar-open", open);
  toggle.setAttribute("aria-expanded", String(open));
  const overlay = !window.matchMedia("(min-width: 1101px)").matches;
  if (!open && overlay && sidebar.contains(document.activeElement)) toggle.focus();
  sidebar.inert = overlay && !open;
  sidebar.setAttribute("aria-hidden", String(sidebar.inert));
  if (open && overlay) document.getElementById("sidebarCloseButton").focus();
}

function setupFreezeSetting(toggleId, className, storageKey) {
  const toggle = document.getElementById(toggleId);
  const shell = document.getElementById("appShell");
  try {
    const savedValue = localStorage.getItem(storageKey);
    toggle.checked = savedValue === null || savedValue === "true";
  } catch (error) {
    handleError(error);
  }
  shell.classList.toggle(className, toggle.checked);
  toggle.addEventListener("change", () => {
    shell.classList.toggle(className, toggle.checked);
    try {
      localStorage.setItem(storageKey, String(toggle.checked));
    } catch (error) {
      handleError(error);
    }
  });
}

function updateYearHeading() {
  document.getElementById("selectedYearHeading").textContent = String(state.year);
}

function styleEmbeddedPage(frame) {
  try {
    const frameUrl = new URL(frame.contentWindow.location.href);
    if (frameUrl.pathname.endsWith("/index.html") && frameUrl.searchParams.has("itemId")) {
      window.location.href = `${frameUrl.pathname}${frameUrl.search}#matrix`;
      return;
    }
    const frameDocument = frame.contentDocument;
    if (!frameDocument || frameDocument.getElementById("host-shell-overrides")) return;
    const view = frame.closest("[data-app-view]")?.dataset.appView;
    const style = frameDocument.createElement("style");
    style.id = "host-shell-overrides";
    style.textContent = [
      ".sidebar,.audit-page-header,.comments-center-topbar,a[href='./index.html']{display:none!important}",
      ".app-shell{display:block!important;min-height:0!important;grid-template-columns:1fr!important}",
      ".main{max-width:none!important;margin:0!important;padding:0!important}",
      ".official-heading{margin-top:0!important}"
    ].join("");
    frameDocument.head.append(style);
    frameDocument.querySelectorAll('a[href="./login-history.html"], a[href="./users-access.html"]').forEach(link => {
      link.addEventListener("click", event => {
        event.preventDefault();
        window.location.hash = link.getAttribute("href").includes("login-history") ? "login-history" : "users";
      });
    });
    if (view === "login-history" && !frame.dataset.titleObserver) {
      const title = frameDocument.querySelector("title");
      if (title) {
        frame.dataset.titleObserver = "true";
        new MutationObserver(() => {
          if (activeView() === "login-history") document.title = title.textContent;
        }).observe(title, { childList: true, characterData: true, subtree: true });
      }
    }
    const stateIds = {
      comments: "commentsViewState",
      "login-history": "loginHistoryViewState",
      users: "usersViewState",
      audit: "auditViewState"
    };
    if (stateIds[view]) setViewState(stateIds[view], "");
  } catch (error) {
    console.error("embedded-view", error?.message ?? String(error));
  }
}

function cloneMonthData(monthData) {
  return JSON.parse(JSON.stringify(monthData));
}

function createEmptyMonthData() {
  return {
    lots: Object.fromEntries(LOTS.map(lot => [lot.id, { deliveryDates: [], items: [] }]))
  };
}

function monthKey() {
  return `${state.year}-${String(state.monthNumber).padStart(2, "0")}`;
}

function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.add("visible");
  window.clearTimeout(state.toastTimer);
  state.toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 3200);
}

function todayInManila() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Manila"
  }).formatToParts(new Date());
  const part = type => parts.find(entry => entry.type === type).value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function handleError(error) {
  console.error(error?.code ?? "unknown", error?.message ?? String(error));
  showToast(error instanceof Error ? error.message : "Something went wrong. Please try again.");
}

async function persist(beforeData, onSaveError) {
  const key = monthKey();
  let authorName;
  try {
    authorName = ensureDisplayName();
  } catch (error) {
    state.monthData = beforeData;
    render();
    handleError(error);
    onSaveError?.(error);
    return false;
  }

  const request = ++latestSaveRequest;
  const nextData = cloneMonthData(state.monthData);
  const saveRequest = persistenceQueue.then(() =>
    saveMonthData(key, beforeData, nextData, authorName)
  );
  persistenceQueue = saveRequest.catch(() => {});

  try {
    await saveRequest;
    return true;
  } catch (error) {
    if (request === latestSaveRequest && key === monthKey()) {
      try {
        state.monthData = await getMonthData(key);
      } catch (reloadError) {
        console.error(reloadError?.code ?? "unknown", reloadError?.message ?? String(reloadError));
        state.monthData = beforeData;
      }
      render();
    }
    handleError(error);
    onSaveError?.(error);
    return false;
  }
}

async function initializeApp() {
  setViewState("matrixViewState", "Loading matrix data…");
  setViewState("overviewViewState", "Loading monthly overview…");
  try {
    await ensureMonthData(monthKey(), ensureDisplayName());
    state.monthData = await getMonthData(monthKey());
    state.units = await getUnits();
    state.configurationError = false;
    state.configurationLoaded = true;
  } catch (error) {
    state.configurationError = true;
    state.configurationLoaded = true;
    console.error(error?.code ?? "unknown", error?.message ?? String(error));
    setViewState("matrixViewState", "Unable to load matrix data. Check your connection and retry by changing the month.", "error");
    setViewState("overviewViewState", "Unable to load monthly overview data.", "error");
    setViewState("configViewState", "Unable to load configuration data.", "error");
    showToast("Unable to load data. Please try again.");
    state.monthData = createEmptyMonthData();
    if (!state.units.length) {
      state.units = [];
    }
  }
  if (!state.configurationError) setViewState("matrixViewState", "");
  render();
  state.unsubscribeItemCatalog?.();
  state.unsubscribeItemCatalog = subscribeToItemCatalog(namesByLot => {
    if (!currentUser || !state.monthData) return;
    state.itemCatalog = namesByLot;
    renderItemChoices(state.lotId, activeLotData().items, namesByLot.get(state.lotId));
  }, error => console.error("Unable to load saved item names", error));
  subscribeToCurrentContext();
  state.unsubscribeNotifications = subscribeToNotifications(notifications => {
    state.notifications = notifications;
    renderNotifications();
  }, error => {
    setViewState(
      "notificationsViewState",
      error instanceof Error ? error.message : "Unable to load notifications.",
      "error"
    );
    handleError(error);
  });
  maybeOpenPendingNavigation();
}

function render() {
  if (!state.monthData || !state.monthData.lots) {
    state.monthData = createEmptyMonthData();
  }

  for (const lot of LOTS) {
    if (!state.monthData.lots[lot.id]) {
      state.monthData.lots[lot.id] = { deliveryDates: [], items: [] };
    }
  }

  renderLotTabs(document.getElementById("lotTabs"), state.lotId, lotId => {
    state.lotId = lotId;
    render();
    subscribeToCurrentContext();
  });
  renderSummaryTable();
  if (activeView() === "catch-up-logs") renderCatchupLogs();
  renderMatrix({
    monthData: state.monthData,
    lotId: state.lotId,
    units: state.units,
    year: state.year,
    monthNumber: state.monthNumber,
    savedItemNames: state.itemCatalog.get(state.lotId)
  });
  applyMatrixFilters();
  renderCommentDecorations();
}

function renderCatchupLogs() {
  const table = document.getElementById("catchupLogsTable");
  const body = document.getElementById("catchupLogsRows");
  body.replaceChildren();
  table.hidden = true;
  const matrixStatus = document.getElementById("matrixViewState");
  if (matrixStatus.classList.contains("state-error")) {
    setViewState("catchupLogsStatus", "Unable to load catch-up logs for this month.", "error");
    return;
  }
  if (!matrixStatus.hidden || !state.monthData) {
    setViewState("catchupLogsStatus", "Loading catch-up logs…");
    return;
  }

  const entries = LOTS.flatMap(lot =>
    (state.monthData.lots[lot.id]?.items || []).flatMap(item =>
      (item.catchUps || []).map(entry => ({ lot, item, entry }))
    )
  ).sort((a, b) => (b.entry.date || "").localeCompare(a.entry.date || "")
    || (b.entry.loggedAt || "").localeCompare(a.entry.loggedAt || ""));

  for (const { lot, item, entry } of entries) {
    const row = body.insertRow();
    for (const value of [
      formatDate(entry.date),
      [lot.name, lot.description].filter(Boolean).join(" · "),
      item.name || "Unnamed item",
      `${formatQuantity(Number(entry.qty))} ${item.unit || ""}`.trim(),
      entry.receivedBy || "—",
      entry.remarks || "—"
    ]) row.insertCell().textContent = value;
  }

  table.hidden = entries.length === 0;
  setViewState("catchupLogsStatus", entries.length
    ? `${entries.length} catch-up ${entries.length === 1 ? "delivery" : "deliveries"}`
    : "No catch-up deliveries recorded for this month.");
}

function applyMatrixFilters() {
  const query = document.getElementById("matrixSearch").value.trim().toLocaleLowerCase();
  const status = document.querySelector('#matrixStatusFilter input:checked').value;
  const rows = [...document.querySelectorAll("#matrixBody tr[data-item-id]")];
  const names = new Map(activeLotData().items.map(item => [item.id, String(item.name || "").toLocaleLowerCase()]));
  let matches = 0;
  for (const row of rows) {
    const complete = ["Completed", "Overdelivered"].includes(row.dataset.deliveryStatus);
    const matchesStatus = status === "all" || complete === (status === "complete");
    row.hidden = !matchesStatus || !names.get(row.dataset.itemId)?.includes(query);
    if (!row.hidden) matches += 1;
  }
  document.getElementById("matrixFilterStatus").textContent = query || status !== "all"
    ? (matches ? `Showing ${matches} of ${rows.length} items. Totals cover the full lot.` : "No items match your search or filters.")
    : "";
  state.matrixCardIndex = Math.min(state.matrixCardIndex, Math.max(0, matches - 1));
  updateMatrixCardView();
}

function resetMatrixFilters() {
  document.getElementById("matrixSearch").value = "";
  document.querySelector('#matrixStatusFilter input[value="all"]').checked = true;
  state.matrixCardIndex = 0;
}

function selectLot(lotId) {
  if (!LOTS.some(lot => lot.id === lotId)) return;
  state.lotId = lotId;
  render();
  subscribeToCurrentContext();
  setActiveView("matrix", true);
}

function updateMatrixCardView() {
  const table = document.getElementById("matrixTable");
  const rows = [...document.querySelectorAll("#matrixBody tr[data-item-id]:not([hidden])")];
  const cardMode = table?.classList.contains("card-mode");
  const navigation = document.getElementById("matrixCardNavigation");
  if (!navigation) return;
  navigation.hidden = !cardMode || rows.length === 0;
  rows.forEach((row, index) => row.classList.toggle("matrix-card-active", !cardMode || index === state.matrixCardIndex));
  document.getElementById("matrixCardPosition").textContent = rows.length
    ? `${state.matrixCardIndex + 1} of ${rows.length}`
    : "No records yet";
  document.getElementById("previousMatrixCard").disabled = state.matrixCardIndex <= 0;
  document.getElementById("nextMatrixCard").disabled = state.matrixCardIndex >= rows.length - 1;
}

function showMatrixCardFor(row) {
  if (!row.closest(".matrix-table.card-mode")) return;
  const rows = [...document.querySelectorAll("#matrixBody tr[data-item-id]:not([hidden])")];
  const index = rows.indexOf(row);
  if (index < 0) return;
  state.matrixCardIndex = index;
  updateMatrixCardView();
}

function setMatrixMode(mode) {
  const table = document.getElementById("matrixTable");
  const cardMode = mode === "card";
  table.classList.toggle("card-mode", cardMode);
  document.getElementById("matrixScroll").classList.toggle("card-mode", cardMode);
  document.querySelectorAll(".matrix-mode").forEach(button => {
    const selected = button.dataset.matrixMode === (cardMode ? "card" : "table");
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  updateMatrixCardView();
}

async function loadMonth() {
  setViewState("matrixViewState", "Loading matrix…");
  if (activeView() === "catch-up-logs") renderCatchupLogs();
  setViewState("overviewViewState", "Loading monthly summary…");
  try {
    await ensureMonthData(monthKey(), ensureDisplayName());
    state.monthData = await getMonthData(monthKey());
    setViewState("matrixViewState", "");
    setViewState("overviewViewState", "");
  } catch (error) {
    setViewState("matrixViewState", "Unable to load matrix data.", "error");
    setViewState("overviewViewState", "Unable to load monthly summary.", "error");
    handleError(error);
    state.monthData = createEmptyMonthData();
  }
  render();
  subscribeToCurrentContext();
  maybeOpenPendingNavigation();
}

async function renderPeriodControls() {
  const yearSelect = document.getElementById("yearSelect");
  const monthSelect = document.getElementById("monthSelect");
  const years = await getAvailableYears();
  yearSelect.replaceChildren();
  for (const year of years) {
    const option = document.createElement("option");
    option.value = String(year);
    option.textContent = String(year);
    option.selected = year === state.year;
    yearSelect.append(option);
  }
  monthSelect.replaceChildren();
  MONTHS.forEach((month, index) => {
    const option = document.createElement("option");
    option.value = String(index + 1);
    option.textContent = month;
    option.selected = index + 1 === state.monthNumber;
    monthSelect.append(option);
  });
  updateYearHeading();
}

function currentCellRef(element) {
  return {
    itemId: element.dataset.commentItemId,
    columnKey: element.dataset.commentColumnKey,
    deliveryDateId: element.dataset.commentDeliveryDateId || "",
    catchUpId: element.dataset.commentCatchUpId || ""
  };
}

function subscribeToCurrentContext() {
  const version = ++contextVersion;
  state.unsubscribeComments?.();
  state.unsubscribeMonth?.();
  state.unsubscribeReplies?.();
  state.unsubscribeReplies = null;
  state.activeCommentId = null;
  state.replies = [];
  const commentDialog = document.getElementById("commentDialog");
  if (commentDialog.open) commentDialog.close();
  state.comments = [];
  renderCommentDecorations();
  renderCurrentComments();
  renderCommentThreads();
  state.unsubscribeComments = subscribeToComments(
    state.year,
    state.monthNumber,
    state.lotId,
    comments => {
      if (version !== contextVersion) return;
      state.comments = comments;
      renderCommentDecorations();
      renderCurrentComments();
      renderCommentThreads();
    },
    handleError
  );
  state.unsubscribeMonth = subscribeToMonthData(monthKey(), monthData => {
    if (version !== contextVersion) return;
    state.monthData = monthData;
    render();
    renderCurrentComments();
    maybeOpenPendingNavigation();
  }, handleError);
}

function renderCommentDecorations() {
  const byCell = new Map();
  for (const comment of state.comments) {
    const key = commentCellKey(comment.cellRef || {});
    const current = byCell.get(key);
    if (!current || (current.status !== "open" && comment.status === "open")) {
      byCell.set(key, comment);
    }
  }

  document.querySelectorAll("[data-comment-cell]").forEach(element => {
    const comment = byCell.get(commentCellKey(currentCellRef(element)));
    element.classList.toggle("comment-open", comment?.status === "open");
    element.classList.toggle("comment-resolved", Boolean(comment) && comment.status !== "open");
    const trigger = element.querySelector(".cell-comment-trigger");
    if (trigger) {
      const count = state.comments.filter(entry =>
        commentCellKey(entry.cellRef || {}) === commentCellKey(currentCellRef(element))
      ).length;
      trigger.textContent = count ? `＋${count}` : "＋";
      trigger.setAttribute("aria-label", count ? `Open ${count} comment threads for this cell` : "Add a comment to this cell");
    }
  });
}

function renderActivityCard(container, titleText, bodyText, unread, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `activity-card${unread ? " unread" : ""}`;
  const title = document.createElement("strong");
  title.textContent = titleText;
  const body = document.createElement("span");
  body.textContent = bodyText;
  button.append(title, body);
  button.addEventListener("click", onClick);
  container.append(button);
}

function renderCurrentComments() {
  const list = document.getElementById("currentCommentsList");
  if (!list) return;
  list.replaceChildren();
  const readIds = getReadCommentIds();
  const comments = [...state.comments].sort((a, b) => {
    const timeA = a.createdAt?.toMillis?.() || 0;
    const timeB = b.createdAt?.toMillis?.() || 0;
    return timeB - timeA;
  });
  if (!comments.length) {
    const empty = document.createElement("div");
    empty.className = "activity-empty";
    empty.textContent = "No comments in this lot yet.";
    list.append(empty);
    return;
  }
  for (const comment of comments) {
    renderActivityCard(
      list,
      `${comment.authorName || "Unknown author"} · ${comment.status || "open"}`,
      comment.text || "",
      !readIds.has(comment.id),
      () => openCommentThread(comment.cellRef, comment.id)
    );
  }
}

function renderNotifications() {
  const list = document.getElementById("notificationList");
  if (!list) return;
  const readIds = getReadNotificationIds();
  const unreadCount = state.notifications.filter(notification => !readIds.has(notification.id)).length;
  document.getElementById("notificationBadge").textContent = String(unreadCount);
  document.getElementById("notificationButtonBadge").textContent = String(unreadCount);
  document.getElementById("sidebarNotificationBadge").textContent = String(unreadCount);
  list.replaceChildren();
  if (!state.notifications.length) {
    const empty = document.createElement("div");
    empty.className = "activity-empty";
    empty.textContent = "No records yet";
    list.append(empty);
    setViewState("notificationsViewState", "No records yet");
    return;
  }
  setViewState("notificationsViewState", "");
  for (const notification of state.notifications) {
    const lot = LOTS.find(entry => entry.id === notification.lotId);
    const kind = notification.kind === "reply" ? "replied" :
      notification.kind === "resolved" ? "resolved a comment" :
        notification.kind === "reopened" ? "reopened a comment" : "commented";
    const unread = !readIds.has(notification.id);
    const entry = document.createElement("div");
    entry.className = "notification-entry";
    renderActivityCard(
      entry,
      `${notification.authorName || "Someone"} ${kind}`,
      `${lot?.name || notification.lotId || "Lot"} · ${notification.itemName || "Item"} · ${notification.text || ""}`,
      unread,
      () => {
        markNotificationRead(notification.id);
        renderNotifications();
        navigateToComment(notification);
      }
    );
    if (unread) {
      const markRead = document.createElement("button");
      markRead.className = "button button-light";
      markRead.type = "button";
      markRead.textContent = "Mark read";
      markRead.addEventListener("click", () => {
        try {
          markNotificationRead(notification.id);
          renderNotifications();
        } catch (error) {
          handleError(error);
        }
      });
      entry.append(markRead);
    }
    list.append(entry);
  }
  document.getElementById("notificationBadge").textContent = String(
    state.notifications.filter(notification => !getReadNotificationIds().has(notification.id)).length
  );
  document.getElementById("notificationButtonBadge").textContent =
    document.getElementById("notificationBadge").textContent;
  document.getElementById("sidebarNotificationBadge").textContent =
    document.getElementById("notificationBadge").textContent;
}

function navigateToComment(comment) {
  setActiveView("matrix");
  if (window.location.hash !== "#matrix") window.location.hash = "matrix";
  const target = {
    itemId: comment.cellRef?.itemId || "",
    columnKey: comment.cellRef?.columnKey || "",
    deliveryDateId: comment.cellRef?.deliveryDateId || "",
    catchUpId: comment.cellRef?.catchUpId || "",
    commentId: comment.commentId
  };
  if (comment.year !== state.year || comment.month !== state.monthNumber || comment.lotId !== state.lotId) {
    state.year = Number(comment.year);
    state.monthNumber = Number(comment.month);
    state.lotId = comment.lotId;
    pendingNavigation = target;
    renderPeriodControls().then(loadMonth).catch(handleError);
  } else {
    pendingNavigation = target;
    maybeOpenPendingNavigation();
  }
  document.getElementById("commentsPanel").hidden = true;
}

function openCommentThread(cellRef, commentId = "") {
  if (!cellRef?.itemId) return;
  state.activeCellRef = cellRef;
  state.activeCommentId = commentId;
  const item = activeLotData()?.items.find(entry => entry.id === cellRef.itemId);
  const lot = LOTS.find(entry => entry.id === state.lotId);
  document.getElementById("commentDialogTitle").textContent =
    `${lot?.name || "Lot"} · ${item?.name || "Item"} · ${commentTargetLabel(cellRef)}`;
  document.getElementById("newCommentText").value = "";
  const dialog = document.getElementById("commentDialog");
  if (!dialog.open) dialog.showModal();
  renderCommentThreads();
  state.unsubscribeReplies?.();
  state.unsubscribeReplies = null;
  if (commentId) {
    state.unsubscribeReplies = subscribeToReplies(
      monthKey(),
      state.lotId,
      commentId,
      replies => {
        state.replies = replies;
        renderCommentThreads();
      },
      handleError
    );
    markCommentRead(commentId);
    renderCurrentComments();
  }
}

function renderCommentThreads() {
  const container = document.getElementById("commentThreads");
  container.replaceChildren();
  const cellKey = commentCellKey(state.activeCellRef || {});
  const threads = state.comments.filter(comment =>
    commentCellKey(comment.cellRef || {}) === cellKey
  );
  for (const comment of threads) {
    const article = document.createElement("article");
    article.className = `comment-thread${comment.status === "open" ? "" : " resolved"}`;
    const heading = document.createElement("div");
    heading.className = "comment-thread-heading";
    const identity = document.createElement("strong");
    identity.textContent = comment.authorName || "Unknown author";
    const meta = document.createElement("span");
    meta.className = "comment-thread-meta";
    meta.textContent = comment.status === "open" ? "Open" : `Resolved by ${comment.resolvedBy || "unknown"}`;
    heading.append(identity, meta);
    const text = document.createElement("p");
    text.className = "comment-thread-text";
    text.textContent = comment.text || "";
    article.append(heading, text);

    if (comment.editedAt) {
      const edited = document.createElement("small");
      edited.className = "comment-thread-edited";
      edited.textContent = "Edited";
      article.append(edited);
    }

    const replies = document.createElement("div");
    replies.className = "comment-replies";
    if (comment.id === state.activeCommentId) {
      for (const reply of state.replies) {
        const replyElement = document.createElement("div");
        replyElement.className = "comment-reply";
        const author = document.createElement("strong");
        author.textContent = `${reply.authorName || "Unknown author"}: `;
        const replyText = document.createElement("p");
        replyText.textContent = reply.text || "";
        replyElement.append(author, replyText);
        replies.append(replyElement);
      }
    } else {
      const showReplies = document.createElement("button");
      showReplies.type = "button";
      showReplies.className = "text-button";
      showReplies.textContent = comment.id === state.activeCommentId ? "Viewing replies" : "View replies";
      showReplies.disabled = comment.id === state.activeCommentId;
      showReplies.addEventListener("click", () => openCommentThread(state.activeCellRef, comment.id));
      replies.append(showReplies);
    }
    if (comment.id === state.activeCommentId) {
      const replyForm = document.createElement("form");
      replyForm.className = "comment-reply-form";
      const input = document.createElement("textarea");
      input.className = "control";
      input.maxLength = 2000;
      input.required = true;
      input.setAttribute("aria-label", "Write a reply");
      const submit = document.createElement("button");
      submit.type = "submit";
      submit.className = "button button-light";
      submit.textContent = "Reply";
      replyForm.append(input, submit);
      replyForm.addEventListener("submit", async event => {
        event.preventDefault();
        try {
          await addReply({ year: state.year, month: state.monthNumber, lotId: state.lotId, comment, text: input.value });
          input.value = "";
        } catch (error) {
          handleError(error);
        }
      });
      replies.append(replyForm);
    }
    article.append(replies);

    const actions = document.createElement("div");
    actions.className = "comment-thread-actions";
    if (canEditComment(comment)) {
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "text-button";
      edit.textContent = "Edit";
      edit.addEventListener("click", () => {
        if (article.querySelector(".comment-edit-form")) return;
        const form = document.createElement("form");
        form.className = "comment-edit-form";
        const input = document.createElement("textarea");
        input.className = "control";
        input.rows = 3;
        input.maxLength = 2000;
        input.required = true;
        input.value = comment.text || "";
        input.setAttribute("aria-label", "Edit comment");
        const save = document.createElement("button");
        save.type = "submit";
        save.className = "button button-primary";
        save.textContent = "Save edit";
        form.append(input, save);
        form.addEventListener("submit", async event => {
          event.preventDefault();
          if (!form.reportValidity()) return;
          save.disabled = true;
          try {
            await updateComment({
              year: state.year,
              month: state.monthNumber,
              lotId: state.lotId,
              comment,
              text: input.value
            });
          } catch (error) {
            handleError(error);
            save.disabled = false;
          }
        });
        article.append(form);
        input.focus();
      });
      actions.append(edit);
    }
    if (canDeleteComment(comment)) {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "text-button comment-delete-button";
      remove.textContent = "Delete";
      remove.addEventListener("click", async () => {
        if (!window.confirm("Permanently delete this comment, all its replies, and linked notifications?")) return;
        try {
          await deleteComment({
            year: state.year,
            month: state.monthNumber,
            lotId: state.lotId,
            comment
          });
          state.comments = state.comments.filter(entry => entry.id !== comment.id);
          if (state.activeCommentId === comment.id) {
            state.unsubscribeReplies?.();
            state.unsubscribeReplies = null;
            state.activeCommentId = null;
            state.replies = [];
          }
          renderCommentDecorations();
          renderCurrentComments();
          renderCommentThreads();
        } catch (error) {
          handleError(error);
        }
      });
      actions.append(remove);
    }
    const resolve = document.createElement("button");
    resolve.type = "button";
    resolve.className = "text-button";
    resolve.textContent = comment.status === "open" ? "Resolve" : "Reopen";
    resolve.addEventListener("click", async () => {
      try {
        await setCommentResolved({
          year: state.year,
          month: state.monthNumber,
          lotId: state.lotId,
          comment,
          resolved: comment.status === "open"
        });
      } catch (error) {
        handleError(error);
      }
    });
    actions.append(resolve);
    article.append(actions);
    container.append(article);
  }
}

function maybeOpenPendingNavigation() {
  if (!pendingNavigation) return;
  const target = [...document.querySelectorAll("[data-comment-cell]")].find(element =>
    element.dataset.commentItemId === pendingNavigation.itemId
    && element.dataset.commentColumnKey === pendingNavigation.columnKey
    && (element.dataset.commentDeliveryDateId || "") === pendingNavigation.deliveryDateId
    && (element.dataset.commentCatchUpId || "") === pendingNavigation.catchUpId
  );
  if (!target) return;
  const row = target.closest("tr[data-item-id]");
  if (row?.hidden) {
    resetMatrixFilters();
    applyMatrixFilters();
  }
  if (row) showMatrixCardFor(row);
  const commentId = pendingNavigation.commentId;
  pendingNavigation = null;
  target.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
  target.classList.add("comment-flash");
  window.setTimeout(() => target.classList.remove("comment-flash"), 1900);
  openCommentThread(currentCellRef(target), commentId);
  history.replaceState({}, "", window.location.pathname);
}

function activeLotData() {
  return state.monthData.lots[state.lotId];
}

function setAddItemError(message = "", invalidName = false) {
  const error = document.getElementById("matrixAddItemError");
  const input = document.getElementById("matrixCustomItemName");
  error.textContent = message;
  error.hidden = !message;
  if (invalidName) input.setAttribute("aria-invalid", "true");
  else input.removeAttribute("aria-invalid");
}

function addItem(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = document.getElementById("addItemButton");
  if (button.disabled) return;
  const customName = document.getElementById("matrixCustomItemName");
  const name = customName.value.trim();
  if (!name) {
    setAddItemError("Enter an item name.", true);
    customName.focus();
    return;
  }
  if (!state.monthData || state.configurationError) {
    setAddItemError("The matrix is unavailable. Reload the selected month and try again.");
    return;
  }
  if (activeLotData().items.some(item => item.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())) {
    setAddItemError("An item with that name already exists in this lot.", true);
    customName.focus();
    return;
  }
  setAddItemError();
  const id = makeId();
  const key = monthKey();
  const lotId = state.lotId;
  const sameLot = () => monthKey() === key && state.lotId === lotId;
  const beforeData = cloneMonthData(state.monthData);
  activeLotData().items.push({
    id,
    unit: state.units[0],
    name,
    unitPrice: 0,
    orderQty: 0,
    quantities: {},
    catchUps: []
  });
  button.disabled = true;
  render();
  persist(beforeData, error => {
    if (!sameLot()) return;
    setAddItemError(error?.code === "permission-denied"
      ? "Firebase denied the save. Ask an administrator to check the deployed item catalog and matrix rules."
      : "The item could not be saved. Your typed name is still here. Try again.");
  }).then(saved => {
    if (!saved || !sameLot()) return;
    if (customName.value.trim() === name) customName.value = "";
    if (!form.contains(document.activeElement) && document.activeElement !== document.body) return;
    const row = document.querySelector(`#matrixBody tr[data-item-id="${CSS.escape(id)}"]`);
    if (!row) return;
    if (row.hidden) {
      resetMatrixFilters();
      applyMatrixFilters();
    }
    showMatrixCardFor(row);
    row.querySelector(".item-input")?.focus();
  }).finally(() => {
    button.disabled = false;
  });
}

function addDeliveryDate() {
  const input = document.getElementById("deliveryDateInput");
  const date = input.value;
  if (!date) {
    showToast("Select a delivery date first.");
    input.focus();
    return;
  }
  const lotData = activeLotData();
  if (lotData.deliveryDates.some(entry => entry.date === date)) {
    showToast("That delivery date is already in this lot.");
    return;
  }
  const beforeData = cloneMonthData(state.monthData);
  lotData.deliveryDates.push({ id: `date-${date}`, date });
  input.value = "";
  render();
  persist(beforeData);
}

function handleDateAction(button) {
  const lotData = activeLotData();
  const index = lotData.deliveryDates.findIndex(entry => entry.id === button.dataset.dateId);
  if (index < 0) return;

  const beforeData = cloneMonthData(state.monthData);
  if (button.dataset.action === "delete-date") {
    const date = lotData.deliveryDates[index];
    if (!window.confirm(`Delete the ${formatDate(date.date)} delivery date and its proposed/actual quantities for this lot?`)) return;
    lotData.deliveryDates.splice(index, 1);
    for (const item of lotData.items) delete item.quantities[date.id];
  } else if (button.dataset.action === "move-date") {
    const targetIndex = index + Number(button.dataset.direction);
    if (targetIndex < 0 || targetIndex >= lotData.deliveryDates.length) return;
    [lotData.deliveryDates[index], lotData.deliveryDates[targetIndex]] =
      [lotData.deliveryDates[targetIndex], lotData.deliveryDates[index]];
  }
  render();
  persist(beforeData);
}

function deleteItem(itemId) {
  const lotData = activeLotData();
  const item = lotData.items.find(entry => entry.id === itemId);
  if (!item || !window.confirm(`Delete "${item.name || "this item"}" from the matrix? Its complete item and delivery history will remain in Activity Logs.`)) return;
  const beforeData = cloneMonthData(state.monthData);
  lotData.items = lotData.items.filter(entry => entry.id !== itemId);
  render();
  persist(beforeData);
}

function updateCell(input) {
  const rowIndex = Number(input.dataset.rowIndex);
  const item = activeLotData().items[rowIndex];
  if (!item) return;
  const { field } = input.dataset;
  const beforeData = cloneMonthData(state.monthData);
  if (field === "name") {
    const name = input.value.trim();
    if (!name) {
      showToast("Item name is required.");
      input.value = item.name;
      return;
    }
    const duplicate = activeLotData().items.some(entry =>
      entry.id !== item.id && entry.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase()
    );
    if (duplicate) {
      showToast("An item with that name already exists in this lot.");
      render();
      return;
    }
    item.name = name;
  } else if (field === "unit") {
    item.unit = input.value;
  } else if (field === "unitPrice" || field === "orderQty") {
    const number = input.value === "" ? 0 : Number(input.value);
    if (!Number.isFinite(number) || number < 0) {
      showToast("Enter a valid number that is zero or greater.");
      render();
      return;
    }
    item[field] = number;
  } else {
    const [kind, dateId] = field.split(":");
    const number = input.value === "" ? 0 : Number(input.value);
    if (!Number.isFinite(number) || number < 0) {
      showToast("Enter a valid quantity that is zero or greater.");
      render();
      return;
    }
    if (!item.quantities[dateId]) item.quantities[dateId] = { proposed: 0, actual: 0 };
    item.quantities[dateId][kind] = number;
  }
  const previousItem = beforeData.lots[state.lotId].items[rowIndex];
  const currentTotals = getItemTotals(item, activeLotData().deliveryDates);
  if (currentTotals.overDelivered && !getItemTotals(previousItem, activeLotData().deliveryDates).overDelivered
    && !window.confirm(`${item.name || "This item"} will be over-delivered by ${formatQuantity(currentTotals.actual - currentTotals.proposed)} ${item.unit}. Record this change?`)) {
    state.monthData = beforeData;
    render();
    return;
  }
  render();
  persist(beforeData);
}

function moveSpreadsheetFocus(event) {
  if (!event.target.matches("[data-row-index][data-column-index]")) return;
  const direction = {
    ArrowLeft: [0, -1],
    ArrowRight: [0, 1],
    ArrowUp: [-1, 0],
    ArrowDown: [1, 0],
    Enter: [1, 0]
  }[event.key];
  if (!direction) return;
  const rows = [...document.querySelectorAll("#matrixBody tr[data-item-id]:not([hidden])")];
  const currentRow = event.target.closest("tr");
  const targetRow = rows[rows.indexOf(currentRow) + direction[0]];
  if (!targetRow || (currentRow !== targetRow && targetRow.closest(".card-mode"))) return;
  const columnIndex = Number(event.target.dataset.columnIndex) + direction[1];
  const selector = `#matrixBody tr[data-item-id="${CSS.escape(targetRow.dataset.itemId)}"]:not([hidden]) [data-column-index="${columnIndex}"]`;
  if (!document.querySelector(selector)) return;
  event.preventDefault();
  try {
    updateCell(event.target);
  } catch (error) {
    handleError(error);
    return;
  }
  const next = document.querySelector(selector);
  if (next) {
    next.focus();
    if (next instanceof HTMLInputElement && next.type === "text") next.select();
  }
}

function openCatchupDialog(itemId) {
  const item = activeLotData().items.find(entry => entry.id === itemId);
  if (!item) return;
  const totals = getItemTotals(item, activeLotData().deliveryDates);
  document.getElementById("catchupItemId").value = itemId;
  document.getElementById("catchupItemName").textContent = `${item.name || "Untitled item"} · ${item.unit}`;
  document.getElementById("catchupRemaining").textContent = `${formatQuantity(totals.undelivered)} ${item.unit}`;
  document.getElementById("catchupDate").value = todayInManila();
  document.getElementById("catchupQty").value = "";
  document.getElementById("catchupReceivedBy").value = "";
  document.getElementById("catchupRemarks").value = "";
  document.getElementById("catchupDialog").showModal();
}

async function saveCatchup(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const itemId = document.getElementById("catchupItemId").value;
  const item = activeLotData().items.find(entry => entry.id === itemId);
  if (!item) {
    showToast("The item no longer exists. Reopen the delivery log and try again.");
    document.getElementById("catchupDialog").close();
    return;
  }
  const date = document.getElementById("catchupDate").value;
  const qty = Number(document.getElementById("catchupQty").value);
  const receivedBy = document.getElementById("catchupReceivedBy").value.trim();
  const remarks = document.getElementById("catchupRemarks").value.trim();
  if (!date || !Number.isFinite(qty) || qty <= 0 || !receivedBy) {
    showToast("Enter a valid date, positive quantity, and received-by name.");
    return;
  }
  const remaining = getItemTotals(item, activeLotData().deliveryDates).undelivered;
  if (qty > remaining && !window.confirm(`This quantity exceeds the remaining ${formatQuantity(remaining)} ${item.unit} by ${formatQuantity(qty - remaining)} ${item.unit}. Record it as an over-delivery?`)) return;
  const beforeData = cloneMonthData(state.monthData);
  item.catchUps.push({
    id: makeId(),
    date,
    qty,
    receivedBy,
    remarks,
    loggedAt: new Date().toISOString()
  });
  if (await persist(beforeData)) {
    document.getElementById("catchupDialog").close();
    render();
    showToast("Catch-up delivery recorded.");
  }
}

async function copyPreviousMonth() {
  const previousKey = getPreviousMonthKey(state.year, state.monthNumber);
  const previousLot = (await getMonthData(previousKey)).lots[state.lotId];
  if (!previousLot.items.length) {
    showToast(`No items found for this lot in ${previousKey}.`);
    return;
  }
  const currentLot = activeLotData();
  if (currentLot.items.length && !window.confirm("Replace this lot's current item list with the previous month's items? Current delivery and catch-up entries on these rows will be removed.")) return;
  const names = previousLot.items.map(item => item.name.trim().toLocaleLowerCase());
  if (names.some(name => !name)) {
    showToast("Name the unnamed items in the previous month before copying.");
    return;
  }
  if (new Set(names).size !== names.length) {
    showToast("The previous month contains duplicate item names. Resolve those duplicates before copying the items.");
    return;
  }
  const beforeData = cloneMonthData(state.monthData);
  currentLot.items = previousLot.items.map(item => ({
    id: makeId(),
    unit: item.unit,
    name: item.name,
    unitPrice: Number(item.unitPrice) || 0,
    orderQty: Number(item.orderQty) || 0,
    quantities: {},
    catchUps: []
  }));
  if (await persist(beforeData)) {
    render();
    showToast(`Copied ${currentLot.items.length} items from ${previousKey}.`);
  }
}

function renderUnits() {
  const list = document.getElementById("unitList");
  list.replaceChildren();
  for (const unit of state.units) {
    const item = document.createElement("li");
    item.textContent = unit;
    list.append(item);
  }
}

async function populateExportYears() {
  const select = document.getElementById("exportDataYear");
  const years = await getAvailableYears();
  select.replaceChildren();
  const allYears = document.createElement("option");
  allYears.value = "all";
  allYears.textContent = "All years";
  select.append(allYears);
  for (const year of years) {
    const option = document.createElement("option");
    option.value = String(year);
    option.textContent = String(year);
    option.selected = year === state.year;
    select.append(option);
  }
}

function prepareLotReport() {
  const lotSelect = document.getElementById("reportLot");
  if (!lotSelect.options.length) {
    const options = LOTS.map(lot => new Option([lot.name, lot.description].filter(Boolean).join(" – "), lot.id));
    lotSelect.replaceChildren(...options);
    lotSelect.value = state.lotId;
  }
  const from = document.getElementById("reportFrom");
  const to = document.getElementById("reportTo");
  if (!from.value) from.value = `${monthKey()}-01`;
  if (!to.value) {
    const lastDay = new Date(Date.UTC(state.year, state.monthNumber, 0)).getUTCDate();
    to.value = `${monthKey()}-${lastDay}`;
  }
}

async function submitLotReport(event) {
  event.preventDefault();
  const user = currentUser;
  const form = event.currentTarget;
  const fields = form.querySelector("fieldset");
  const lot = LOTS.find(entry => entry.id === document.getElementById("reportLot").value);
  const from = document.getElementById("reportFrom").value;
  const to = document.getElementById("reportTo").value;
  if (!lot || !from || !to || from > to) {
    setViewState("exportViewState", "Select a lot and a start date on or before the end date.", "error");
    return;
  }
  fields.disabled = true;
  setViewState("exportViewState", "Loading lot report…");
  try {
    const lots = await getLotReportData(lot.id);
    if (currentUser?.uid !== user?.uid || activeView() !== "export") return;
    const rows = buildLotReport(lots, from, to);
    if (!rows.length) {
      setViewState("exportViewState", "No proposed or delivered quantities were recorded for that lot and date range.");
      return;
    }
    const report = { lot, from, to, rows };
    if (event.submitter?.value === "print") {
      printLotReport(report);
      setViewState("exportViewState", "Print report prepared.", "success");
    } else {
      downloadLotReport(report);
      setViewState("exportViewState", "Lot report CSV downloaded.", "success");
    }
  } catch (error) {
    console.error(error);
    setViewState("exportViewState", "Unable to prepare the lot report. Try again.", "error");
  } finally {
    fields.disabled = false;
  }
}

async function exportAllDataForSelection(format) {
  const selectedYear = document.getElementById("exportDataYear").value;
  const yearFilter = selectedYear === "all" ? null : Number(selectedYear);
  const [months, units, allComments, allNotifications, allAuditLogs] = await Promise.all([
    getAllMonthData(yearFilter),
    getUnits(),
    getAllCommentsWithReplies(),
    getAllNotifications(),
    isAdminEmail(currentUser?.email) ? getAuditLogs() : Promise.resolve([])
  ]);
  const comments = yearFilter === null
    ? allComments
    : allComments.filter(comment => Number(comment.year) === yearFilter);
  const notifications = yearFilter === null
    ? allNotifications
    : allNotifications.filter(notification => Number(notification.year) === yearFilter);
  const auditLogs = yearFilter === null
    ? allAuditLogs
    : allAuditLogs.filter(entry => Number(entry.year) === yearFilter);
  exportAllData({ yearFilter, months, units, comments, notifications, auditLogs, format });
  document.getElementById("exportDataDialog").close();
  showToast(`All data exported as ${format.toUpperCase()}.`);
}

async function addYearFromDialog(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const year = Number(document.getElementById("newYearInput").value);
  if (!Number.isInteger(year) || year < 2026 || year > 9999) {
    showToast("Enter a whole year from 2026 to 9999.");
    return;
  }
  try {
    await ensureYear(year);
    state.year = year;
    await renderPeriodControls();
    await loadMonth();
    document.getElementById("yearDialog").close();
    showToast(`${year} is ready.`);
  } catch (error) {
    handleError(error);
  }
}

function setAuthMessage(message) {
  document.getElementById("authMessage").textContent = message;
}

function showPublicScreen(showSignIn) {
  document.getElementById("landingScreen").hidden = showSignIn;
  document.getElementById("authScreen").hidden = !showSignIn;
}

export function showAuthMode(mode, message = "") {
  const isPending = mode === "pending";
  const authCopy = document.getElementById("authCopy");
  document.getElementById("loginPassword").type = "password";
  document.getElementById("showPasswordButton").setAttribute("aria-pressed", "false");
  showPublicScreen(true);
  document.getElementById("backToLandingButton").hidden = isPending;
  document.getElementById("emailLoginForm").hidden = mode !== "login";
  document.getElementById("memberRegistrationForm").hidden = mode !== "register";
  document.getElementById("passwordResetForm").hidden = mode !== "reset";
  document.getElementById("googleSignInButton").hidden = mode !== "login";
  document.getElementById("authSignOutButton").hidden = !isPending;
  document.getElementById("authTitle").textContent = isPending ? "Request pending" : ({
    login: "Sign in to your account",
    register: "Request an account",
    reset: "Reset your password"
  }[mode] || "Sign in to your account");
  authCopy.textContent = isPending
    ? "Your email is verified. Workspace access will be available after an administrator approves your request."
    : ({
      register: "Create an account, verify your email, then sign in to submit your access request.",
      reset: "Enter the email address associated with your account."
    }[mode] || "");
  authCopy.hidden = !authCopy.textContent;
  setAuthMessage(message);
}

function clearPendingAccessPoll() {
  if (pendingAccessTimer !== null) {
    window.clearInterval(pendingAccessTimer);
    pendingAccessTimer = null;
  }
}

async function logEntryOnce(user, role) {
  if (localStorage.getItem(LOGIN_SESSION_KEY) === user.uid) return;
  await addDoc(collection(db, "loginLogs"), {
    email: normalizeEmail(user.email),
    displayName: user.displayName || normalizeEmail(user.email),
    role,
    event: "login",
    at: serverTimestamp(),
    device: navigator.userAgent
  });
  localStorage.setItem(LOGIN_SESSION_KEY, user.uid);
}

async function activateApp(user, role) {
  try {
    const email = normalizeEmail(user.email);
    const profileName = user.displayName || email;
    document.getElementById("signedInEmail").textContent = profileName;
    document.getElementById("profileName").textContent = profileName;
    document.getElementById("profileEmail").textContent = email;
    const profileRole = document.getElementById("profileRole");
    profileRole.textContent = role === "admin"
      ? "Administrator · Full access"
      : "Member · Limited access";
    profileRole.hidden = false;
    document.getElementById("profileLoginTime").textContent = user.metadata?.lastSignInTime
      ? `Signed in ${new Intl.DateTimeFormat("en-PH", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Manila"
      }).format(new Date(user.metadata.lastSignInTime))}`
      : "Signed in";
    const profilePhoto = document.getElementById("profilePhoto");
    profilePhoto.hidden = !user.photoURL;
    if (user.photoURL) profilePhoto.src = user.photoURL;
    else profilePhoto.removeAttribute("src");
    document.getElementById("adminNavigation").hidden = role !== "admin";
    document.querySelector(".app-shell").hidden = false;
    document.getElementById("landingScreen").hidden = true;
    document.getElementById("authScreen").hidden = true;
    if (!window.location.hash) {
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${window.location.search}#matrix`
      );
    }
    setActiveView();
    await logEntryOnce(user, role);
    await renderPeriodControls();
    await initializeApp();
  } catch (error) {
    console.error(error?.code ?? "unknown", error?.message ?? String(error));
    document.querySelector(".app-shell").hidden = true;
    showAuthMode("login", error?.code === "permission-denied"
      ? "Firestore denied workspace access. Ask an administrator to check your account approval and the deployed Firestore rules."
      : "Unable to start the workspace. Check your connection and try again.");
  }
}

async function refreshPendingAccess(user) {
  try {
    const member = await getMember(user.email);
    if (!member) {
      clearPendingAccessPoll();
      messageAfterSignOut = "Your access request could not be found. Please register again or contact an administrator.";
      await signOutUser();
      return;
    }
    if (member.status === "approved") {
      clearPendingAccessPoll();
      await activateApp(user, "member");
    } else if (member.status === "rejected" || member.status === "revoked") {
      clearPendingAccessPoll();
      messageAfterSignOut = "Access denied. Contact the administrator.";
      await signOutUser();
    } else {
      setAuthMessage("Waiting for administrator approval.");
    }
  } catch (error) {
    console.error(error?.code ?? "unknown", error?.message ?? String(error));
    setAuthMessage(error instanceof Error ? error.message : "Unable to check access status.");
  }
}

function startPendingAccessPoll(user) {
  clearPendingAccessPoll();
  pendingAccessTimer = window.setInterval(() => {
    if (currentUser?.uid !== user.uid) {
      clearPendingAccessPoll();
      return;
    }
    refreshPendingAccess(user);
  }, 30_000);
}

function waitingForApproval(user, message = "Waiting for administrator approval.") {
  showAuthMode("pending", message);
  startPendingAccessPoll(user);
}

async function handleAuthState(user) {
  if (registrationInProgress) return;
  const generation = ++authStateGeneration;
  clearPendingAccessPoll();
  if (!user) {
    resetDashboardCharts();
    const appShell = document.getElementById("appShell");
    const wasInWorkspace = !appShell.hidden;
    if (currentUser?.email) {
      localStorage.removeItem(`dswd-foodstuff-member-hash:${normalizeEmail(currentUser.email)}`);
    }
    currentUser = null;
    state.unsubscribeComments?.();
    state.unsubscribeMonth?.();
    state.unsubscribeNotifications?.();
    state.unsubscribeItemCatalog?.();
    state.unsubscribeItemCatalog = null;
    state.itemCatalog.clear();
    state.unsubscribeReplies?.();
    state.unsubscribeComments = null;
    state.unsubscribeMonth = null;
    state.unsubscribeNotifications = null;
    state.unsubscribeReplies = null;
    state.monthData = null;
    state.comments = [];
    state.notifications = [];
    contextVersion += 1;
    document.querySelectorAll("dialog[open]").forEach(dialog => dialog.close());
    appShell.hidden = true;
    document.getElementById("signedInEmail").textContent = "";
    document.getElementById("profileName").textContent = "Signed in";
    document.getElementById("profileEmail").textContent = "";
    const profileRole = document.getElementById("profileRole");
    profileRole.textContent = "";
    profileRole.hidden = true;
    document.getElementById("profileLoginTime").textContent = "";
    document.getElementById("profilePhoto").hidden = true;
    document.getElementById("profilePhoto").removeAttribute("src");
    document.getElementById("adminNavigation").hidden = true;
    setSidebarOpen(false);
    localStorage.removeItem(LOGIN_SESSION_KEY);
    if (messageAfterSignOut) {
      showAuthMode("login", messageAfterSignOut);
    } else if (wasInWorkspace || !document.getElementById("authSignOutButton").hidden) {
      showPublicScreen(false);
      document.getElementById("landingTitle").focus();
    }
    messageAfterSignOut = "";
    return;
  }

  currentUser = user;
  if (!user.email || user.emailVerified !== true) {
    if (loginInProgress && user.email) return;
    messageAfterSignOut = "Please verify your email before signing in.";
    await signOutUser();
    return;
  }

  const email = normalizeEmail(user.email);
  if (isAdminEmail(email)) {
    if (generation === authStateGeneration) await activateApp(user, "admin");
    return;
  }

  if (generation !== authStateGeneration) return;
  setAuthMessage("Checking access…");
  try {
    const member = await getMember(email);
    if (generation !== authStateGeneration) return;
    if (!member) {
      await setDoc(memberRefFor(email), {
        email,
        displayName: user.displayName || email,
        status: "pending",
        requestedAt: serverTimestamp()
      });
      if (generation === authStateGeneration) {
        waitingForApproval(user, "Email verified. Your request is awaiting administrator approval.");
      }
      return;
    }
    if (member.status === "pending") {
      waitingForApproval(user);
      return;
    }
    if (member.status === "rejected" || member.status === "revoked") {
      messageAfterSignOut = "Access denied. Contact the administrator.";
      await signOutUser();
      return;
    }
    if (member.status !== "approved") {
      messageAfterSignOut = "This account has an invalid access status. Contact the administrator.";
      await signOutUser();
      return;
    }

    await activateApp(user, "member");
  } catch (error) {
    if (generation !== authStateGeneration) return;
    console.error(error?.code ?? "unknown", error?.message ?? String(error));
    messageAfterSignOut = error?.code === "permission-denied"
      ? "Firestore denied the membership check or access request. Ask an administrator to check the deployed Firestore rules."
      : (error instanceof Error ? error.message : "Unable to check access.");
    await signOutUser();
  }
}

function stopAppSubscriptions() {
  state.unsubscribeComments?.();
  state.unsubscribeMonth?.();
  state.unsubscribeNotifications?.();
  state.unsubscribeItemCatalog?.();
  state.unsubscribeItemCatalog = null;
  state.unsubscribeReplies?.();
  state.unsubscribeComments = null;
  state.unsubscribeMonth = null;
  state.unsubscribeNotifications = null;
  state.unsubscribeReplies = null;
  contextVersion += 1;
}

function setupEvents() {
  document.querySelectorAll("a[data-view-link]").forEach(link => {
    link.addEventListener("click", event => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      setActiveView(link.dataset.viewLink, true);
    });
  });
  document.querySelectorAll("[data-overview-status]").forEach(button => {
    button.addEventListener("click", () => {
      document.querySelectorAll("[data-overview-status]").forEach(filterButton => {
        const selected = filterButton === button;
        filterButton.classList.toggle("active", selected);
        filterButton.setAttribute("aria-pressed", String(selected));
      });
      renderSummaryTable();
    });
  });
  document.getElementById("overviewItemSearch").addEventListener("input", renderSummaryTable);
  document.getElementById("overviewLotFilter").addEventListener("change", renderSummaryTable);
  document.getElementById("overviewExportButton").addEventListener("click", () => {
    try {
      if (state.configurationError) throw new Error("The overview could not be loaded, so no CSV can be exported.");
      downloadOverviewCsv();
    } catch (error) {
      handleError(error);
    }
  });
  document.getElementById("overviewPrintButton").addEventListener("click", () => window.print());
  window.addEventListener("hashchange", () => setActiveView());
  document.getElementById("menuToggleButton").addEventListener("click", () => setSidebarOpen(true));
  document.getElementById("sidebarCloseButton").addEventListener("click", () => setSidebarOpen(false));
  document.getElementById("sidebarScrim").addEventListener("click", () => setSidebarOpen(false));
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") setSidebarOpen(false);
  });
  const desktopLayout = window.matchMedia("(min-width: 1101px)");
  const syncSidebar = () => setSidebarOpen(false);
  if (desktopLayout.addEventListener) desktopLayout.addEventListener("change", syncSidebar);
  else desktopLayout.addListener(syncSidebar);
  setupFreezeSetting("freezeHeaderToggle", "header-frozen", FREEZE_HEADER_STORAGE_KEY);
  setupFreezeSetting("freezePanesToggle", "panes-frozen", FREEZE_PANES_STORAGE_KEY);
  document.getElementById("commentsPanelToggle").addEventListener("click", () => {
    setActiveView("notifications", true);
  });
  document.getElementById("closeCommentsPanelButton").addEventListener("click", () => {
    setActiveView("matrix", true);
  });
  document.querySelectorAll(".matrix-mode").forEach(button => {
    button.addEventListener("click", () => setMatrixMode(button.dataset.matrixMode));
  });
  const onMatrixFilterChange = () => {
    state.matrixCardIndex = 0;
    applyMatrixFilters();
  };
  document.getElementById("matrixSearch").addEventListener("input", onMatrixFilterChange);
  document.getElementById("matrixStatusFilter").addEventListener("change", onMatrixFilterChange);
  if (window.matchMedia("(max-width: 760px)").matches) setMatrixMode("card");
  document.getElementById("previousMatrixCard").addEventListener("click", () => {
    state.matrixCardIndex = Math.max(0, state.matrixCardIndex - 1);
    updateMatrixCardView();
  });
  document.getElementById("nextMatrixCard").addEventListener("click", () => {
    const count = document.querySelectorAll("#matrixBody tr[data-item-id]:not([hidden])").length;
    state.matrixCardIndex = Math.min(count - 1, state.matrixCardIndex + 1);
    updateMatrixCardView();
  });
  document.querySelectorAll(".embedded-view iframe").forEach(frame => {
    frame.addEventListener("load", () => styleEmbeddedPage(frame));
    frame.addEventListener("error", () => {
      const view = frame.closest("[data-app-view]")?.dataset.appView;
      const stateIds = {
        comments: "commentsViewState",
        "login-history": "loginHistoryViewState",
        users: "usersViewState",
        audit: "auditViewState"
      };
      if (stateIds[view]) setViewState(stateIds[view], "Unable to load this view. Check your connection and try again.", "error");
    });
  });
  document.getElementById("googleSignInButton").addEventListener("click", async () => {
    setAuthMessage("");
    try {
      await signInWithGoogle();
    } catch (error) {
      console.error(error?.code ?? "unknown", error?.message ?? String(error));
      if (error?.code === "auth/unauthorized-domain") {
        const hostname = window.location.hostname;
        setAuthMessage(hostname
          ? `Google sign-in is unavailable on "${hostname}". Ask your Firebase administrator to add this hostname under Authentication → Settings → Authorized domains.`
          : "Open this app through its hosted URL or a local web server to use Google sign-in.");
        return;
      }
      setAuthMessage(error instanceof Error ? error.message : "Google sign-in failed.");
    }
  });
  document.getElementById("showRegistrationButton").addEventListener("click", () => {
    document.getElementById("registerEmail").value = document.getElementById("loginEmail").value;
    showAuthMode("register");
  });
  document.getElementById("showResetButton").addEventListener("click", () => {
    document.getElementById("resetEmail").value = document.getElementById("loginEmail").value;
    showAuthMode("reset");
  });
  document.getElementById("showLoginFromRegistrationButton").addEventListener("click", () => showAuthMode("login"));
  document.getElementById("showLoginFromResetButton").addEventListener("click", () => showAuthMode("login"));
  document.getElementById("showPasswordButton").addEventListener("click", event => {
    const password = document.getElementById("loginPassword");
    const showPassword = password.type === "password";
    password.type = showPassword ? "text" : "password";
    event.currentTarget.setAttribute("aria-pressed", String(showPassword));
  });
  document.getElementById("emailLoginForm").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    loginInProgress = true;
    setAuthMessage("Signing in…");
    try {
      await loginUser(
        document.getElementById("loginEmail").value,
        document.getElementById("loginPassword").value,
        document.getElementById("rememberLogin").checked
      );
    } catch (error) {
      console.error(error?.code ?? "unknown", error?.message ?? String(error));
      setAuthMessage(error instanceof Error ? error.message : "Unable to sign in.");
    } finally {
      loginInProgress = false;
    }
  });
  document.getElementById("memberRegistrationForm").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    registrationInProgress = true;
    setAuthMessage("Creating your account…");
    try {
      await registerUser(
        document.getElementById("registerEmail").value,
        document.getElementById("registerPassword").value,
        document.getElementById("registerFullName").value
      );
      form.reset();
      showAuthMode("login", "Account created. Verify your email, then sign in to submit your access request.");
    } catch (error) {
      console.error(error?.code ?? "unknown", error?.message ?? String(error));
      showAuthMode("register", error instanceof Error ? error.message : "Unable to create the account.");
      if (auth.currentUser) {
        try {
          await signOutUser();
        } catch (signOutError) {
          handleError(signOutError);
        }
      }
    } finally {
      registrationInProgress = false;
    }
  });
  document.getElementById("passwordResetForm").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const email = document.getElementById("resetEmail").value;
    setAuthMessage("Sending password reset email…");
    try {
      await resetPassword(email);
      setAuthMessage("If an account exists for that email, a password reset link has been sent.");
    } catch (error) {
      console.error(error?.code ?? "unknown", error?.message ?? String(error));
      setAuthMessage(error instanceof Error ? error.message : "Unable to send the reset email.");
    }
  });
  document.getElementById("authSignOutButton").addEventListener("click", async () => {
    try {
      await signOutUser();
    } catch (error) {
      handleError(error);
    }
  });
  document.getElementById("signOutButton").addEventListener("click", async () => {
    if (!window.confirm("Are you sure you want to sign out?")) return;
    const user = currentUser;
    let logError = null;
    if (user?.email && localStorage.getItem(LOGIN_SESSION_KEY) === user.uid) {
      try {
        await addDoc(collection(db, "loginLogs"), {
          email: normalizeEmail(user.email),
          displayName: user.displayName || normalizeEmail(user.email),
          role: isAdminEmail(user.email) ? "admin" : "member",
          event: "logout",
          at: serverTimestamp(),
          device: navigator.userAgent
        });
      } catch (error) {
        logError = error;
      }
    }
    try {
      await signOutUser();
      if (logError) handleError(logError);
    } catch (error) {
      handleError(error);
    }
  });

  document.getElementById("yearSelect").addEventListener("change", async event => {
    state.year = Number(event.currentTarget.value);
    updateYearHeading();
    await loadMonth();
  });
  document.getElementById("monthSelect").addEventListener("change", async event => {
    state.monthNumber = Number(event.currentTarget.value);
    await loadMonth();
  });
  document.getElementById("addYearButton").addEventListener("click", () => {
    document.getElementById("newYearInput").value = String(Math.max(2026, state.year + 1));
    document.getElementById("yearDialog").showModal();
  });
  document.getElementById("matrixAddItemForm").addEventListener("submit", addItem);
  document.getElementById("matrixItemChoice").addEventListener("change", event => {
    const input = document.getElementById("matrixCustomItemName");
    input.value = event.currentTarget.value;
    if (!input.value) input.focus();
    setAddItemError();
  });
  document.getElementById("matrixCustomItemName").addEventListener("input", () => {
    document.getElementById("matrixItemChoice").value = "";
    setAddItemError();
  });
  document.getElementById("addDateButton").addEventListener("click", () => {
    try {
      addDeliveryDate();
    } catch (error) {
      handleError(error);
    }
  });
  document.getElementById("matrixHead").addEventListener("click", event => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    try {
      handleDateAction(button);
    } catch (error) {
      handleError(error);
    }
  });
  document.getElementById("matrixBody").addEventListener("change", event => {
    if (!event.target.matches("[data-row-index][data-column-index]")) return;
    try {
      updateCell(event.target);
    } catch (error) {
      handleError(error);
    }
  });
  document.getElementById("matrixBody").addEventListener("keydown", moveSpreadsheetFocus);
  document.getElementById("matrixBody").addEventListener("click", event => {
    const commentButton = event.target.closest("button[data-action='open-comment']");
    if (commentButton) {
      openCommentThread(currentCellRef(commentButton.closest("[data-comment-cell]")));
      return;
    }
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    try {
      if (button.dataset.action === "delete-item") deleteItem(button.dataset.itemId);
      if (button.dataset.action === "log-catchup") openCatchupDialog(button.dataset.itemId);
    } catch (error) {
      handleError(error);
    }
  });
  document.getElementById("matrixBody").addEventListener("contextmenu", event => {
    const cell = event.target.closest("[data-comment-cell]");
    if (!cell) return;
    event.preventDefault();
    openCommentThread(currentCellRef(cell));
  });
  document.getElementById("commentDialog").addEventListener("close", () => {
    state.unsubscribeReplies?.();
    state.unsubscribeReplies = null;
    state.activeCommentId = null;
    state.replies = [];
  });
  document.getElementById("markAllNotificationsReadButton").addEventListener("click", () => {
    try {
      markAllNotificationsRead(state.notifications);
      renderNotifications();
    } catch (error) {
      handleError(error);
    }
  });
  document.getElementById("newCommentForm").addEventListener("submit", async event => {
    event.preventDefault();
    try {
      const item = activeLotData()?.items.find(entry => entry.id === state.activeCellRef?.itemId);
      const commentId = await addComment({
        year: state.year,
        month: state.monthNumber,
        lotId: state.lotId,
        cellRef: state.activeCellRef,
        itemName: item?.name || "",
        text: document.getElementById("newCommentText").value
      });
      document.getElementById("newCommentText").value = "";
      state.activeCommentId = null;
      openCommentThread(state.activeCellRef, commentId);
    } catch (error) {
      handleError(error);
    }
  });
  document.getElementById("closeCommentDialogButton").addEventListener("click", () => {
    document.getElementById("commentDialog").close();
    state.unsubscribeReplies?.();
    state.unsubscribeReplies = null;
    state.activeCommentId = null;
  });
  document.getElementById("copyPreviousButton").addEventListener("click", async () => {
    try {
      await copyPreviousMonth();
    } catch (error) {
      handleError(error);
    }
  });
  document.getElementById("exportButton").addEventListener("click", () => {
    try {
      exportCurrentLot({
        monthData: state.monthData,
        lotId: state.lotId,
        year: state.year,
        monthNumber: state.monthNumber
      });
      showToast("CSV export downloaded.");
    } catch (error) {
      handleError(error);
    }
  });
  document.getElementById("exportAllDataButton").addEventListener("click", async () => {
    try {
      await populateExportYears();
      document.getElementById("exportDataDialog").showModal();
    } catch (error) {
      handleError(error);
    }
  });
  document.getElementById("exportDataForm").addEventListener("submit", async event => {
    event.preventDefault();
    const format = event.submitter?.dataset.exportFormat;
    if (format !== "json" && format !== "csv") return;
    try {
      await exportAllDataForSelection(format);
    } catch (error) {
      handleError(error);
    }
  });
  document.getElementById("closeExportDataButton").addEventListener("click", () =>
    document.getElementById("exportDataDialog").close()
  );
  document.getElementById("cancelExportDataButton").addEventListener("click", () =>
    document.getElementById("exportDataDialog").close()
  );
  document.getElementById("lotReportForm").addEventListener("submit", submitLotReport);
  document.getElementById("configUnitForm").addEventListener("submit", async event => {
    event.preventDefault();
    if (!isAdminEmail(currentUser?.email)) return;
    const input = document.getElementById("configNewUnit");
    try {
      setViewState("configViewState", "Saving unit…");
      state.units = await addUnit(input.value);
      state.configurationError = false;
      input.value = "";
      renderUnits();
      renderConfigurationView();
      render();
      setViewState("configViewState", "Unit added.", "success");
    } catch (error) {
      setViewState("configViewState", error instanceof Error ? error.message : "Unable to add unit.", "error");
      handleError(error);
    }
  });
  document.getElementById("unitForm").addEventListener("submit", async event => {
    event.preventDefault();
    if (!isAdminEmail(currentUser?.email)) return;
    const input = document.getElementById("newUnitInput");
    try {
      state.units = await addUnit(input.value);
      input.value = "";
      renderUnits();
      render();
      showToast("Unit added.");
    } catch (error) {
      handleError(error);
    }
  });
  document.getElementById("catchupForm").addEventListener("submit", saveCatchup);
  document.getElementById("closeCatchupButton").addEventListener("click", () => document.getElementById("catchupDialog").close());
  document.getElementById("cancelCatchupButton").addEventListener("click", () => document.getElementById("catchupDialog").close());
  document.getElementById("closeUnitButton").addEventListener("click", () => document.getElementById("unitDialog").close());
  document.getElementById("doneUnitsButton").addEventListener("click", () => document.getElementById("unitDialog").close());
  document.getElementById("yearForm").addEventListener("submit", addYearFromDialog);
  document.getElementById("closeYearButton").addEventListener("click", () => document.getElementById("yearDialog").close());
  document.getElementById("cancelYearButton").addEventListener("click", () => document.getElementById("yearDialog").close());
}

try {
  setupEvents();
  authReady.then(() => {
    onAuthStateChanged(auth, user => {
      handleAuthState(user).catch(error => {
        console.error(error?.code ?? "unknown", error?.message ?? String(error));
        showAuthMode("login", error instanceof Error ? error.message : "Unable to check account access.");
      });
    }, error => {
      console.error(error?.code ?? "unknown", error?.message ?? String(error));
      showAuthMode("login", error instanceof Error ? error.message : "Unable to initialize sign-in.");
    });
  }).catch(error => {
    console.error(error?.code ?? "unknown", error?.message ?? String(error));
    showAuthMode("login", error instanceof Error ? error.message : "Unable to initialize sign-in.");
  });
} catch (error) {
  console.error(error?.code ?? "unknown", error?.message ?? String(error));
  throw error;
}
