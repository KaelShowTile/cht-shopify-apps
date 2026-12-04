import type { FC } from "hono/jsx";
import { Layout } from "./Layout";
import { FINANCIAL_STATUS_OPTIONS } from "../features/order-source-report";
import type { SessionUser } from "../types";

interface OrderSourceReportPageProps {
	user: SessionUser;
	appConfigured: boolean;
	shopDomain?: string;
}

const reportStyles = `
.filter-grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
	gap: 14px;
	margin-bottom: 16px;
}
.preset-row {
	display: flex;
	gap: 8px;
	flex-wrap: wrap;
	margin-bottom: 16px;
}
.pill-btn {
	background: #f3f4f6;
	border: 1px solid var(--border);
	color: var(--text);
	border-radius: 999px;
	padding: 5px 12px;
	font-size: 12.5px;
	font-weight: 500;
	cursor: pointer;
	transition: background 0.12s ease, border-color 0.12s ease;
}
.pill-btn:hover { background: #e5e7eb; }
.status-grid {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	margin-top: 6px;
}
.status-chip {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 6px 12px;
	border: 1px solid #d1d5db;
	border-radius: 8px;
	background: #fff;
	font-size: 13px;
	font-weight: 500;
	cursor: pointer;
	user-select: none;
}
.status-chip input {
	margin: 0;
	accent-color: #7c3aed;
	width: 15px;
	height: 15px;
}
.status-chip:has(input:checked) {
	background: #f5f3ff;
	border-color: #8b5cf6;
	color: #5b21b6;
}
.progress-box {
	display: none;
	margin-top: 16px;
	padding: 12px 14px;
	background: #f9fafb;
	border: 1px solid var(--border);
	border-radius: 10px;
}
.progress-bar-track {
	height: 7px;
	background: #e5e7eb;
	border-radius: 999px;
	overflow: hidden;
	margin-top: 8px;
}
.progress-bar-fill {
	height: 100%;
	width: 25%;
	background: linear-gradient(90deg, #7c3aed, #2563eb);
	border-radius: 999px;
	animation: pulse-bar 1.3s ease-in-out infinite;
}
@keyframes pulse-bar {
	0% { transform: translateX(-80%); width: 40%; }
	50% { transform: translateX(90%); width: 55%; }
	100% { transform: translateX(260%); width: 40%; }
}
.segmented {
	display: inline-flex;
	background: #f3f4f6;
	border: 1px solid var(--border);
	border-radius: 9px;
	padding: 3px;
	gap: 3px;
}
.seg-btn {
	border: none;
	background: transparent;
	color: var(--muted);
	padding: 6px 13px;
	font-size: 13px;
	font-weight: 600;
	border-radius: 6px;
	cursor: pointer;
	transition: background 0.12s ease, color 0.12s ease;
}
.seg-btn.active {
	background: #fff;
	color: var(--text);
	box-shadow: 0 1px 2px rgba(16, 24, 40, 0.08);
}
.toolbar-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	flex-wrap: wrap;
	margin-bottom: 18px;
}
.charts-grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(380px, 1fr));
	gap: 20px;
	margin-bottom: 20px;
}
.chart-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	flex-wrap: wrap;
	margin-bottom: 14px;
}
.chart-canvas-wrap {
	position: relative;
	height: 340px;
	width: 100%;
}
.tables-grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(420px, 1fr));
	gap: 20px;
}
.empty-state {
	text-align: center;
	padding: 40px 20px;
	color: var(--muted);
	font-size: 14px;
}
.num-col {
	text-align: right;
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}
@media (max-width: 640px) {
	.charts-grid, .tables-grid {
		grid-template-columns: 1fr;
	}
}
`;

const clientScript = `
(function () {
	const PALETTE = [
		"#2563eb", "#7c3aed", "#059669", "#d97706", "#dc2626",
		"#0891b2", "#db2777", "#4f46e5", "#65a30d", "#ea580c",
		"#64748b"
	];

	const startDateEl = document.getElementById("start_date");
	const endDateEl = document.getElementById("end_date");
	const formEl = document.getElementById("report-filter-form");
	const generateBtn = document.getElementById("generate-btn");
	const cancelBtn = document.getElementById("cancel-btn");
	const progressBox = document.getElementById("progress-box");
	const progressText = document.getElementById("progress-text");
	const errorBox = document.getElementById("report-error");
	const resultsSection = document.getElementById("results-section");
	const emptySection = document.getElementById("empty-section");
	const exportCsvBtn = document.getElementById("export-csv-btn");

	let allOrders = [];
	let currencyCode = "AUD";
	let activeMetric = "count"; // Default: order count
	let activeRegionDim = "suburb"; // Default: suburb
	let regionChart = null;
	let sourceChart = null;
	let abortController = null;

	function toLocalDateStr(d) {
		const y = d.getFullYear();
		const m = String(d.getMonth() + 1).padStart(2, "0");
		const day = String(d.getDate()).padStart(2, "0");
		return y + "-" + m + "-" + day;
	}

	function applyPreset(preset) {
		const now = new Date();
		let start = new Date(now);
		let end = new Date(now);
		if (preset === "7d") {
			start.setDate(now.getDate() - 6);
		} else if (preset === "30d") {
			start.setDate(now.getDate() - 29);
		} else if (preset === "90d") {
			start.setDate(now.getDate() - 89);
		} else if (preset === "this_month") {
			start = new Date(now.getFullYear(), now.getMonth(), 1);
		} else if (preset === "last_month") {
			start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
			end = new Date(now.getFullYear(), now.getMonth(), 0);
		}
		startDateEl.value = toLocalDateStr(start);
		endDateEl.value = toLocalDateStr(end);
	}

	// Initialize default 30-day window
	applyPreset("30d");

	document.querySelectorAll("[data-preset]").forEach((btn) => {
		btn.addEventListener("click", () => applyPreset(btn.getAttribute("data-preset")));
	});

	document.getElementById("select-all-statuses").addEventListener("click", () => {
		document.querySelectorAll('input[name="status"]').forEach((el) => { el.checked = true; });
	});
	document.getElementById("clear-all-statuses").addEventListener("click", () => {
		document.querySelectorAll('input[name="status"]').forEach((el) => { el.checked = false; });
	});

	function formatCurrency(val) {
		try {
			return new Intl.NumberFormat(undefined, {
				style: "currency",
				currency: currencyCode || "AUD",
				minimumFractionDigits: 2,
				maximumFractionDigits: 2
			}).format(val);
		} catch {
			return (currencyCode || "AUD") + " " + Number(val || 0).toFixed(2);
		}
	}

	function formatPct(part, total) {
		if (!total || total <= 0) return "0.0%";
		return ((part / total) * 100).toFixed(1) + "%";
	}

	function showError(msg) {
		errorBox.textContent = msg;
		errorBox.style.display = "block";
	}

	function hideError() {
		errorBox.textContent = "";
		errorBox.style.display = "none";
	}

	function aggregateBy(orders, keyFn) {
		const map = new Map();
		for (const o of orders) {
			const k = keyFn(o) || "Unknown";
			const cur = map.get(k) || { label: k, count: 0, amount: 0 };
			cur.count += 1;
			cur.amount += Number(o.netAmount || 0);
			map.set(k, cur);
		}
		const rows = Array.from(map.values()).map((r) => ({
			label: r.label,
			count: r.count,
			amount: Math.round((r.amount + Number.EPSILON) * 100) / 100
		}));
		rows.sort((a, b) => {
			const primary = activeMetric === "amount" ? b.amount - a.amount : b.count - a.count;
			if (primary !== 0) return primary;
			return b.count - a.count || a.label.localeCompare(b.label);
		});
		return rows;
	}

	function buildPieSlices(sortedRows, maxTopSlices) {
		if (!maxTopSlices || sortedRows.length <= maxTopSlices) {
			return sortedRows;
		}
		const top = sortedRows.slice(0, maxTopSlices);
		const rest = sortedRows.slice(maxTopSlices);
		const other = rest.reduce(
			(acc, r) => ({
				count: acc.count + r.count,
				amount: acc.amount + r.amount
			}),
			{ count: 0, amount: 0 }
		);
		top.push({
			label: "Other (" + rest.length + ")",
			count: other.count,
			amount: Math.round((other.amount + Number.EPSILON) * 100) / 100
		});
		return top;
	}

	function renderPie(existingChart, canvasId, slices, totalOrders, totalAmount) {
		if (existingChart) {
			existingChart.destroy();
		}
		const ctx = document.getElementById(canvasId).getContext("2d");
		const dataValues = slices.map((s) => (activeMetric === "amount" ? s.amount : s.count));
		const colors = slices.map((s, idx) =>
			s.label.startsWith("Other (") ? "#9ca3af" : PALETTE[idx % (PALETTE.length - 1)]
		);

		return new Chart(ctx, {
			type: "pie",
			data: {
				labels: slices.map((s) => s.label),
				datasets: [
					{
						data: dataValues,
						backgroundColor: colors,
						borderColor: "#ffffff",
						borderWidth: 2
					}
				]
			},
			options: {
				responsive: true,
				maintainAspectRatio: false,
				plugins: {
					legend: {
						position: "bottom",
						labels: {
							boxWidth: 12,
							padding: 12,
							font: { size: 12 }
						}
					},
					tooltip: {
						callbacks: {
							label: function (context) {
								const slice = slices[context.dataIndex];
								if (!slice) return "";
								const orderStr = slice.count + " orders (" + formatPct(slice.count, totalOrders) + ")";
								const amtStr = formatCurrency(slice.amount) + " (" + formatPct(slice.amount, totalAmount) + ")";
								return activeMetric === "amount"
									? " " + slice.label + ": " + amtStr + " | " + orderStr
									: " " + slice.label + ": " + orderStr + " | " + amtStr;
							}
						}
					}
				}
			}
		});
	}

	function renderTable(tbodyId, rows, totalOrders, totalAmount) {
		const tbody = document.getElementById(tbodyId);
		tbody.replaceChildren();
		rows.forEach((row, idx) => {
			const tr = document.createElement("tr");

			const tdRank = document.createElement("td");
			tdRank.className = "mono";
			tdRank.textContent = String(idx + 1);

			const tdLabel = document.createElement("td");
			tdLabel.style.fontWeight = "500";
			tdLabel.textContent = row.label;

			const tdCount = document.createElement("td");
			tdCount.className = "num-col mono";
			tdCount.textContent = String(row.count);

			const tdCountPct = document.createElement("td");
			tdCountPct.className = "num-col mono";
			tdCountPct.textContent = formatPct(row.count, totalOrders);

			const tdAmt = document.createElement("td");
			tdAmt.className = "num-col mono";
			tdAmt.textContent = formatCurrency(row.amount);

			const tdAmtPct = document.createElement("td");
			tdAmtPct.className = "num-col mono";
			tdAmtPct.textContent = formatPct(row.amount, totalAmount);

			tr.append(tdRank, tdLabel, tdCount, tdCountPct, tdAmt, tdAmtPct);
			tbody.appendChild(tr);
		});
	}

	function renderAllVisuals() {
		if (allOrders.length === 0) {
			resultsSection.style.display = "none";
			emptySection.style.display = "block";
			return;
		}
		emptySection.style.display = "none";
		resultsSection.style.display = "block";

		const totalOrders = allOrders.length;
		const totalAmount = allOrders.reduce((sum, o) => sum + Number(o.netAmount || 0), 0);

		const regionRows = aggregateBy(
			allOrders,
			(o) => (activeRegionDim === "state" ? o.state : o.suburb)
		);
		const sourceRows = aggregateBy(allOrders, (o) => o.source);

		// KPIs
		document.getElementById("kpi-orders").textContent = String(totalOrders);
		document.getElementById("kpi-amount").textContent = formatCurrency(totalAmount);
		document.getElementById("kpi-top-region-label").textContent =
			activeRegionDim === "state" ? "Top State" : "Top Suburb";
		document.getElementById("kpi-top-region").textContent = regionRows[0]
			? regionRows[0].label +
			  " (" +
			  (activeMetric === "amount"
					? formatCurrency(regionRows[0].amount)
					: regionRows[0].count + " orders") +
			  ")"
			: "—";
		document.getElementById("kpi-top-source").textContent = sourceRows[0]
			? sourceRows[0].label +
			  " (" +
			  (activeMetric === "amount"
					? formatCurrency(sourceRows[0].amount)
					: sourceRows[0].count + " orders") +
			  ")"
			: "—";

		// Suburb caps at Top 10 + Other; State shows all states (or Top 10 + Other if > 10)
		const regionSlices =
			activeRegionDim === "suburb" ? buildPieSlices(regionRows, 10) : buildPieSlices(regionRows, 10);
		const sourceSlices = buildPieSlices(sourceRows, 10);

		const regionTitleSuffix =
			activeRegionDim === "suburb" && regionRows.length > 10
				? "Top 10 Suburbs + Other (" + regionRows.length + " total)"
				: activeRegionDim === "suburb"
					? "All Suburbs (" + regionRows.length + ")"
					: "All States (" + regionRows.length + ")";
		document.getElementById("region-chart-sub").textContent = regionTitleSuffix;
		document.getElementById("region-table-title").textContent =
			activeRegionDim === "state" ? "All States Breakdown" : "All Suburbs Breakdown";
		document.getElementById("region-col-header").textContent =
			activeRegionDim === "state" ? "State" : "Suburb";

		regionChart = renderPie(regionChart, "region-chart", regionSlices, totalOrders, totalAmount);
		sourceChart = renderPie(sourceChart, "source-chart", sourceSlices, totalOrders, totalAmount);

		renderTable("region-table-body", regionRows, totalOrders, totalAmount);
		renderTable("source-table-body", sourceRows, totalOrders, totalAmount);
	}

	// Metric toggle (Count vs Amount)
	document.querySelectorAll("[data-metric]").forEach((btn) => {
		btn.addEventListener("click", () => {
			activeMetric = btn.getAttribute("data-metric");
			document.querySelectorAll("[data-metric]").forEach((b) => {
				b.classList.toggle("active", b === btn);
			});
			if (allOrders.length > 0) renderAllVisuals();
		});
	});

	// Region dimension toggle (Suburb vs State)
	document.querySelectorAll("[data-region]").forEach((btn) => {
		btn.addEventListener("click", () => {
			activeRegionDim = btn.getAttribute("data-region");
			document.querySelectorAll("[data-region]").forEach((b) => {
				b.classList.toggle("active", b === btn);
			});
			if (allOrders.length > 0) renderAllVisuals();
		});
	});

	// Export CSV
	exportCsvBtn.addEventListener("click", () => {
		if (allOrders.length === 0) return;
		const esc = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
		const header = [
			"Order",
			"Created At",
			"Financial Status",
			"Net Amount (Ex Tax & Shipping)",
			"Currency",
			"Suburb",
			"State",
			"Customer Source (First Visit)",
			"Source Detail"
		];
		const lines = [header.map(esc).join(",")];
		for (const o of allOrders) {
			lines.push(
				[
					o.name,
					o.createdAt,
					o.financialStatus,
					Number(o.netAmount || 0).toFixed(2),
					o.currencyCode || currencyCode,
					o.suburb,
					o.state,
					o.source,
					o.sourceDetail
				]
					.map(esc)
					.join(",")
			);
		}
		const blob = new Blob([lines.join("\\n")], { type: "text/csv;charset=utf-8;" });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = "order-source-report-" + startDateEl.value + "-to-" + endDateEl.value + ".csv";
		document.body.appendChild(a);
		a.click();
		a.remove();
		URL.revokeObjectURL(url);
	});

	cancelBtn.addEventListener("click", () => {
		if (abortController) {
			abortController.abort();
		}
	});

	formEl.addEventListener("submit", async (e) => {
		e.preventDefault();
		hideError();

		const startDate = startDateEl.value;
		const endDate = endDateEl.value;
		const statuses = Array.from(document.querySelectorAll('input[name="status"]:checked')).map(
			(el) => el.value
		);

		if (!startDate || !endDate) {
			showError("Please select both a start date and an end date.");
			return;
		}
		if (startDate > endDate) {
			showError("Start date must be on or before end date.");
			return;
		}
		if (statuses.length === 0) {
			showError("Please select at least one payment status.");
			return;
		}

		if (abortController) abortController.abort();
		abortController = new AbortController();

		allOrders = [];
		let cursor = null;
		let pageNum = 0;
		const tzOffset = new Date().getTimezoneOffset();

		generateBtn.disabled = true;
		cancelBtn.style.display = "inline-flex";
		progressBox.style.display = "block";
		emptySection.style.display = "none";

		try {
			while (true) {
				pageNum += 1;
				progressText.textContent =
					"Fetching page " + pageNum + " from Shopify (" + allOrders.length + " orders loaded)...";

				const params = new URLSearchParams({
					start: startDate,
					end: endDate,
					statuses: statuses.join(","),
					tzOffset: String(tzOffset)
				});
				if (cursor) params.set("cursor", cursor);

				const res = await fetch("/api/order-source-report/page?" + params.toString(), {
					signal: abortController.signal
				});
				const data = await res.json();
				if (!res.ok) {
					throw new Error(data.error || "Request failed with HTTP " + res.status);
				}

				if (data.currencyCode) currencyCode = data.currencyCode;
				if (Array.isArray(data.orders) && data.orders.length > 0) {
					allOrders.push(...data.orders);
				}

				progressText.textContent =
					"Loaded " + allOrders.length + " matching orders (page " + pageNum + ")...";

				if (!data.hasNextPage || !data.endCursor) {
					break;
				}
				cursor = data.endCursor;
			}

			renderAllVisuals();
		} catch (err) {
			if (err && err.name === "AbortError") {
				showError("Report loading was cancelled. Showing partial results if any.");
				if (allOrders.length > 0) renderAllVisuals();
			} else {
				showError(err instanceof Error ? err.message : String(err));
			}
		} finally {
			generateBtn.disabled = false;
			cancelBtn.style.display = "none";
			progressBox.style.display = "none";
			abortController = null;
		}
	});
})();
`;

export const OrderSourceReportPage: FC<OrderSourceReportPageProps> = ({
	user,
	appConfigured,
	shopDomain,
}) => {
	return (
		<Layout
			title="Order Source Report"
			user={user}
			backHref="/"
			backLabel="Back to App Features"
		>
			<style dangerouslySetInnerHTML={{ __html: reportStyles }} />

			<div class="page-header">
				<div>
					<h1 class="page-title">Order Source Report</h1>
					<p class="page-subtitle">
						Delivery region (Suburb / State) &amp; customer discovery source (First Visit)
						analytics — net revenue excludes shipping, tax, and refunds.
					</p>
				</div>
				{shopDomain && <span class="badge badge-neutral mono">{shopDomain}</span>}
			</div>

			{!appConfigured && (
				<div class="alert alert-warn">
					Shopify credentials are not configured yet. Please configure{" "}
					<a href="/features/app-settings">App Settings</a> first.
				</div>
			)}

			<div class="card">
				<h2 class="card-title">Report Filters</h2>
				<p class="card-desc">
					Choose a date range and one or more payment statuses. Orders are fetched live from
					Shopify page-by-page.
				</p>

				<div class="preset-row">
					<button type="button" class="pill-btn" data-preset="7d">
						Last 7 Days
					</button>
					<button type="button" class="pill-btn" data-preset="30d">
						Last 30 Days
					</button>
					<button type="button" class="pill-btn" data-preset="this_month">
						This Month
					</button>
					<button type="button" class="pill-btn" data-preset="last_month">
						Last Month
					</button>
					<button type="button" class="pill-btn" data-preset="90d">
						Last 90 Days
					</button>
				</div>

				<form id="report-filter-form">
					<div class="filter-grid">
						<div class="form-group" style="margin-bottom:0;">
							<label for="start_date">Start Date</label>
							<input id="start_date" name="start_date" type="date" class="input" required />
						</div>
						<div class="form-group" style="margin-bottom:0;">
							<label for="end_date">End Date</label>
							<input id="end_date" name="end_date" type="date" class="input" required />
						</div>
					</div>

					<div class="form-group">
						<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
							<label style="margin:0;">Payment Status (Multi-Select)</label>
							<div style="display:flex;gap:8px;">
								<button type="button" id="select-all-statuses" class="pill-btn">
									Select All
								</button>
								<button type="button" id="clear-all-statuses" class="pill-btn">
									Clear
								</button>
							</div>
						</div>
						<div class="status-grid">
							{FINANCIAL_STATUS_OPTIONS.map((opt) => (
								<label class="status-chip" key={opt.value}>
									<input
										type="checkbox"
										name="status"
										value={opt.value}
										checked={opt.value === "paid" || opt.value === "partially_refunded"}
									/>
									<span>{opt.label}</span>
								</label>
							))}
						</div>
					</div>

					<div class="btn-row">
						<button
							type="submit"
							id="generate-btn"
							class="btn btn-primary"
							disabled={!appConfigured}
						>
							Generate Report
						</button>
						<button
							type="button"
							id="cancel-btn"
							class="btn btn-secondary"
							style="display:none;"
						>
							Cancel
						</button>
					</div>
				</form>

				<div id="progress-box" class="progress-box">
					<div id="progress-text" style="font-size:13.5px;font-weight:500;">
						Loading orders...
					</div>
					<div class="progress-bar-track">
						<div class="progress-bar-fill" />
					</div>
				</div>
			</div>

			<div id="report-error" class="alert alert-error" style="display:none;" />

			<div id="empty-section" class="card empty-state" style="display:none;">
				No orders matched the selected date range and payment statuses.
			</div>

			<div id="results-section" style="display:none;">
				<div class="toolbar-row">
					<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
						<span style="font-size:13.5px;font-weight:600;color:var(--muted);">
							Chart Metric:
						</span>
						<div class="segmented">
							<button type="button" class="seg-btn active" data-metric="count">
								Order Count
							</button>
							<button type="button" class="seg-btn" data-metric="amount">
								Net Amount
							</button>
						</div>
					</div>
					<button type="button" id="export-csv-btn" class="btn btn-secondary btn-sm">
						Export Order CSV
					</button>
				</div>

				<div class="kv-grid" style="margin-bottom:20px;">
					<div class="kv-item">
						<div class="kv-label">Matching Orders</div>
						<div id="kpi-orders" class="kv-value mono">
							—
						</div>
					</div>
					<div class="kv-item">
						<div class="kv-label">Net Product Sales (Excl. Shipping &amp; Tax)</div>
						<div id="kpi-amount" class="kv-value mono">
							—
						</div>
					</div>
					<div class="kv-item">
						<div id="kpi-top-region-label" class="kv-label">
							Top Suburb
						</div>
						<div id="kpi-top-region" class="kv-value">
							—
						</div>
					</div>
					<div class="kv-item">
						<div class="kv-label">Top Customer Source</div>
						<div id="kpi-top-source" class="kv-value">
							—
						</div>
					</div>
				</div>

				<div class="charts-grid">
					<div class="card" style="margin-bottom:0;">
						<div class="chart-header">
							<div>
								<h2 class="card-title">Orders by Region</h2>
								<p id="region-chart-sub" class="card-desc" style="margin-bottom:0;">
									Top 10 Suburbs + Other
								</p>
							</div>
							<div class="segmented">
								<button type="button" class="seg-btn active" data-region="suburb">
									Suburb
								</button>
								<button type="button" class="seg-btn" data-region="state">
									State
								</button>
							</div>
						</div>
						<div class="chart-canvas-wrap">
							<canvas id="region-chart" />
						</div>
					</div>

					<div class="card" style="margin-bottom:0;">
						<div class="chart-header">
							<div>
								<h2 class="card-title">Orders by Customer Source</h2>
								<p class="card-desc" style="margin-bottom:0;">
									First-visit attribution (Organic, Google Ads, Social, Direct, etc.)
								</p>
							</div>
						</div>
						<div class="chart-canvas-wrap">
							<canvas id="source-chart" />
						</div>
					</div>
				</div>

				<div class="tables-grid">
					<div class="card" style="margin-bottom:0;">
						<h2 id="region-table-title" class="card-title">
							All Suburbs Breakdown
						</h2>
						<p class="card-desc">Complete list including items grouped into Other.</p>
						<div class="table-wrap">
							<table>
								<thead>
									<tr>
										<th>#</th>
										<th id="region-col-header">Suburb</th>
										<th class="num-col">Orders</th>
										<th class="num-col">Order %</th>
										<th class="num-col">Net Amount</th>
										<th class="num-col">Amount %</th>
									</tr>
								</thead>
								<tbody id="region-table-body" />
							</table>
						</div>
					</div>

					<div class="card" style="margin-bottom:0;">
						<h2 class="card-title">All Customer Sources Breakdown</h2>
						<p class="card-desc">First-visit discovery channel breakdown.</p>
						<div class="table-wrap">
							<table>
								<thead>
									<tr>
										<th>#</th>
										<th>Source</th>
										<th class="num-col">Orders</th>
										<th class="num-col">Order %</th>
										<th class="num-col">Net Amount</th>
										<th class="num-col">Amount %</th>
									</tr>
								</thead>
								<tbody id="source-table-body" />
							</table>
						</div>
					</div>
				</div>
			</div>

			<script src="https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js" />
			<script dangerouslySetInnerHTML={{ __html: clientScript }} />
		</Layout>
	);
};
