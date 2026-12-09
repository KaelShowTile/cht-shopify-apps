import type { FC } from "hono/jsx";
import { Layout } from "./Layout";
import { maskSecret } from "../lib/crypto";
import {
	DEFAULT_DISTANCE_METAFIELD_KEY,
	DEFAULT_DISTANCE_METAFIELD_NAMESPACE,
	type DistanceSettingsData,
} from "../features/distance-calculation";
import { FINANCIAL_STATUS_OPTIONS } from "../features/order-source-report";
import type { WebhookSubscriptionInfo } from "../lib/shopify";
import type { SessionUser, WebhookLogRow } from "../types";

interface DistanceSettingsPageProps {
	user: SessionUser;
	settings: DistanceSettingsData;
	appConfigured: boolean;
	keyFingerprint: string;
	webhookEndpointUrl: string;
	webhooks: WebhookSubscriptionInfo[];
	webhookListError?: string;
	logs: WebhookLogRow[];
	flashSuccess?: string;
	flashError?: string;
}

const exportStyles = `
.export-filter-grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
	gap: 14px;
	margin-bottom: 14px;
}
.preset-row {
	display: flex;
	gap: 8px;
	flex-wrap: wrap;
	margin-bottom: 14px;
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
	padding: 6px 11px;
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
	accent-color: #059669;
	width: 15px;
	height: 15px;
}
.status-chip:has(input:checked) {
	background: #ecfdf5;
	border-color: #10b981;
	color: #065f46;
}
.progress-box {
	display: none;
	margin-top: 14px;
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
	width: 35%;
	background: linear-gradient(90deg, #059669, #2563eb);
	border-radius: 999px;
	animation: dist-pulse 1.3s ease-in-out infinite;
}
@keyframes dist-pulse {
	0% { transform: translateX(-80%); width: 40%; }
	50% { transform: translateX(90%); width: 55%; }
	100% { transform: translateX(260%); width: 40%; }
}
`;

const exportScript = `
(function () {
	const formEl = document.getElementById("distance-export-form");
	if (!formEl) return;

	const startEl = document.getElementById("export_start_date");
	const endEl = document.getElementById("export_end_date");
	const exportBtn = document.getElementById("distance-export-btn");
	const cancelBtn = document.getElementById("distance-export-cancel");
	const progressBox = document.getElementById("distance-export-progress");
	const progressText = document.getElementById("distance-export-progress-text");
	const statusMsgEl = document.getElementById("distance-export-status");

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
		startEl.value = toLocalDateStr(start);
		endEl.value = toLocalDateStr(end);
	}

	applyPreset("30d");

	document.querySelectorAll("[data-export-preset]").forEach((btn) => {
		btn.addEventListener("click", () => applyPreset(btn.getAttribute("data-export-preset")));
	});

	document.getElementById("export-select-all").addEventListener("click", () => {
		formEl.querySelectorAll('input[name="export_status"]').forEach((el) => { el.checked = true; });
	});
	document.getElementById("export-clear-all").addEventListener("click", () => {
		formEl.querySelectorAll('input[name="export_status"]').forEach((el) => { el.checked = false; });
	});

	function showStatus(kind, msg) {
		statusMsgEl.className = "alert alert-" + kind;
		statusMsgEl.textContent = msg;
		statusMsgEl.style.display = "block";
	}

	function hideStatus() {
		statusMsgEl.style.display = "none";
		statusMsgEl.textContent = "";
	}

	function downloadCsv(orders, metafieldTarget, startDate, endDate) {
		const esc = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
		const header = [
			"Order ID",
			"Order Name",
			"Created At",
			"Financial Status",
			"Net Amount (Ex Tax & Shipping)",
			"Currency",
			"Shipping Address",
			metafieldTarget
		];
		const lines = [header.map(esc).join(",")];
		for (const o of orders) {
			lines.push(
				[
					o.orderId,
					o.orderName,
					o.createdAt,
					o.financialStatus,
					Number(o.netAmount || 0).toFixed(2),
					o.currencyCode || "",
					o.shippingAddress || "",
					o.distanceValue ?? ""
				]
					.map(esc)
					.join(",")
			);
		}
		// UTF-8 BOM for Excel compatibility
		const blob = new Blob(["\\uFEFF" + lines.join("\\n")], { type: "text/csv;charset=utf-8;" });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = "distance-orders-" + startDate + "-to-" + endDate + ".csv";
		document.body.appendChild(a);
		a.click();
		a.remove();
		URL.revokeObjectURL(url);
	}

	cancelBtn.addEventListener("click", () => {
		if (abortController) abortController.abort();
	});

	formEl.addEventListener("submit", async (e) => {
		e.preventDefault();
		hideStatus();

		const startDate = startEl.value;
		const endDate = endEl.value;
		const statuses = Array.from(formEl.querySelectorAll('input[name="export_status"]:checked')).map(
			(el) => el.value
		);

		if (!startDate || !endDate) {
			showStatus("error", "Please select both start date and end date.");
			return;
		}
		if (startDate > endDate) {
			showStatus("error", "Start date must be on or before end date.");
			return;
		}
		if (statuses.length === 0) {
			showStatus("error", "Please select at least one payment status.");
			return;
		}

		if (abortController) abortController.abort();
		abortController = new AbortController();

		const allOrders = [];
		let cursor = null;
		let pageNum = 0;
		let metafieldTarget = "custom.shipping_distance";
		const tzOffset = new Date().getTimezoneOffset();

		exportBtn.disabled = true;
		cancelBtn.style.display = "inline-flex";
		progressBox.style.display = "block";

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

				const res = await fetch("/api/distance-calculation/export-page?" + params.toString(), {
					signal: abortController.signal
				});
				const data = await res.json();
				if (!res.ok) {
					throw new Error(data.error || "Request failed with HTTP " + res.status);
				}

				if (data.metafieldTarget) metafieldTarget = data.metafieldTarget;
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

			if (allOrders.length === 0) {
				showStatus("warn", "No orders matched the selected date range and payment statuses.");
			} else {
				const withDistance = allOrders.filter((o) => String(o.distanceValue || "").trim() !== "").length;
				downloadCsv(allOrders, metafieldTarget, startDate, endDate);
				showStatus(
					"success",
					"Exported " +
						allOrders.length +
						" orders to CSV (" +
						withDistance +
						" with " +
						metafieldTarget +
						" populated)."
				);
			}
		} catch (err) {
			if (err && err.name === "AbortError") {
				showStatus("warn", "CSV export was cancelled.");
			} else {
				showStatus("error", err instanceof Error ? err.message : String(err));
			}
		} finally {
			exportBtn.disabled = false;
			cancelBtn.style.display = "none";
			progressBox.style.display = "none";
			abortController = null;
		}
	});
})();
`;

export const DistanceSettingsPage: FC<DistanceSettingsPageProps> = ({
	user,
	settings,
	appConfigured,
	keyFingerprint,
	webhookEndpointUrl,
	webhooks,
	webhookListError,
	logs,
	flashSuccess,
	flashError,
}) => {
	const activeMetafieldLabel =
		settings.metafield_namespace && settings.metafield_key
			? `${settings.metafield_namespace}.${settings.metafield_key}`
			: `${DEFAULT_DISTANCE_METAFIELD_NAMESPACE}.${DEFAULT_DISTANCE_METAFIELD_KEY}`;
	const paidSub = webhooks.find(
		(w) => w.topic === "ORDERS_PAID" && w.uri === webhookEndpointUrl
	);
	const updatedSub = webhooks.find(
		(w) => w.topic === "ORDERS_UPDATED" && w.uri === webhookEndpointUrl
	);

	return (
		<Layout
			title="Distance Calculation"
			user={user}
			backHref="/"
			backLabel="Back to App Features"
			flashSuccess={flashSuccess}
			flashError={flashError}
		>
			<style dangerouslySetInnerHTML={{ __html: exportStyles }} />
			<div class="page-header">
				<div>
					<h1 class="page-title">Distance Calculation</h1>
					<p class="page-subtitle">
						Computes actual road driving distance (integer meters) via Google Maps Routes
						API and writes it to the order metafield on payment and post-payment address
						updates.
					</p>
				</div>
				<span class={`badge ${settings.enabled ? "badge-success" : "badge-neutral"}`}>
					{settings.enabled ? "Enabled" : "Disabled"}
				</span>
			</div>

			{settings.decryptionErrors.length > 0 && (
				<div class="alert alert-error">
					<strong>Decryption failed</strong> for stored field(s):{" "}
					<span class="mono">{settings.decryptionErrors.join(", ")}</span>. Make sure{" "}
					<span class="mono">ENCRYPTION_KEY</span> matches across local{" "}
					<span class="mono">.dev.vars</span> and Cloudflare Dashboard Secrets (no extra
					quotes/spaces). Active key fingerprint:{" "}
					<span class="mono">{keyFingerprint}</span>.
				</div>
			)}

			<div class="card">
				<h2 class="card-title">Feature Configuration</h2>
				<p class="card-desc">
					Stored in D1 (<span class="mono">setting_id = &quot;distance_calculation&quot;</span>;
					active key fingerprint: <span class="mono">{keyFingerprint}</span>).
				</p>

				<form method="post" action="/features/distance-calculation">
					<div class="checkbox-row">
						<input
							id="enabled"
							name="enabled"
							type="checkbox"
							value="true"
							checked={settings.enabled}
						/>
						<label for="enabled">
							Enable automatic distance calculation on paid orders &amp; address updates
						</label>
					</div>

					<div class="form-group">
						<label
							for="google_maps_api_key"
							style="display:flex;align-items:center;justify-content:space-between;gap:8px;"
						>
							<span>Google Maps API Key (Routes API)</span>
							{settings.google_maps_api_key && (
								<span class="badge badge-success mono">
									Saved ({maskSecret(settings.google_maps_api_key)})
								</span>
							)}
						</label>
						<input
							id="google_maps_api_key"
							name="google_maps_api_key"
							type="password"
							class="input mono"
							placeholder={
								settings.google_maps_api_key
									? `Saved (${maskSecret(settings.google_maps_api_key)}) — leave blank to keep`
									: "AIza..."
							}
							autocomplete="new-password"
						/>
						<p class="help-text">
							Make sure <strong>Routes API</strong> is enabled in Google Cloud Console.
							Restrict the key by API (not HTTP referrer or IP).
						</p>
					</div>

					<div class="form-group">
						<label for="location_id">Shopify Location ID (Warehouse)</label>
						<input
							id="location_id"
							name="location_id"
							type="text"
							class="input mono"
							placeholder="e.g. 98765432100 or gid://shopify/Location/98765432100"
							value={settings.location_id}
							required
						/>
						{settings.warehouse_address_cache ? (
							<p class="help-text">
								Resolved warehouse ({settings.warehouse_location_name || "Location"}):{" "}
								<strong>{settings.warehouse_address_cache}</strong>
							</p>
						) : (
							<p class="help-text">
								Find it in Shopify Admin → Settings → Locations (the numeric ID in the URL).
								Saving will automatically verify and cache the warehouse address.
							</p>
						)}
					</div>

					<div class="form-group">
						<label for="metafield_target">
							Order Metafield (<span class="mono">namespace.key</span> or Definition ID)
						</label>
						<input
							id="metafield_target"
							name="metafield_target"
							type="text"
							class="input mono"
							placeholder="e.g. custom.delivery_distance"
							value={settings.metafield_raw}
							required
						/>
						<p class="help-text">
							Target order metafield (<span class="mono">single_line_text_field</span>).
							Enter <span class="mono">namespace.key</span> (recommended) or a Shopify
							Metafield Definition ID (auto-resolved to{" "}
							<span class="mono">namespace.key</span> on save). Value is saved as integer
							meters (e.g. <span class="mono">14250</span>).
						</p>
					</div>

					<div class="btn-row">
						<button type="submit" class="btn btn-primary">
							Save Configuration
						</button>
					</div>
				</form>
			</div>

			<div class="card">
				<h2 class="card-title">Shopify Webhooks</h2>
				<p class="card-desc">
					Subscribes to <strong>ORDERS_PAID</strong> and <strong>ORDERS_UPDATED</strong>{" "}
					for automatic distance calculation and post-payment address changes.
				</p>

				<div class="form-group">
					<label>Webhook Endpoint URL</label>
					<div class="code-box">{webhookEndpointUrl}</div>
				</div>

				{webhookListError ? (
					<div class="alert alert-warn">{webhookListError}</div>
				) : (
					<div class="kv-grid">
						<div class="kv-item">
							<div class="kv-label">ORDERS_PAID</div>
							<div class="kv-value">
								<span class={`badge ${paidSub ? "badge-success" : "badge-warn"}`}>
									{paidSub ? "Subscribed" : "Not Registered"}
								</span>
							</div>
						</div>
						<div class="kv-item">
							<div class="kv-label">ORDERS_UPDATED (Address Changes)</div>
							<div class="kv-value">
								<span class={`badge ${updatedSub ? "badge-success" : "badge-warn"}`}>
									{updatedSub ? "Subscribed" : "Not Registered"}
								</span>
							</div>
						</div>
					</div>
				)}

				<form method="post" action="/features/distance-calculation/sync-webhooks">
					<button type="submit" class="btn btn-secondary">
						Register / Sync Webhooks
					</button>
				</form>
			</div>

			<div class="card">
				<h2 class="card-title">Manual Order Test / Recalculate</h2>
				<p class="card-desc">
					Enter an existing Shopify Order ID to immediately compute distance and write it to
					the configured metafield.
				</p>
				<form
					method="post"
					action="/features/distance-calculation/test-order"
					style="display:flex;gap:10px;flex-wrap:wrap;"
				>
					<input
						name="order_id"
						type="text"
						class="input mono"
						style="flex:1;min-width:240px;"
						placeholder="e.g. 6123456789012 or gid://shopify/Order/6123456789012"
						required
					/>
					<button type="submit" class="btn btn-secondary">
						Calculate Now
					</button>
				</form>
			</div>

			<div class="card">
				<h2 class="card-title">Export Orders with Distance (CSV)</h2>
				<p class="card-desc">
					Export orders in a date range with Order ID, net amount (excl. shipping &amp; tax,
					after refunds), single-line shipping address, and{" "}
					<span class="mono">{activeMetafieldLabel}</span>.
				</p>

				<div class="preset-row">
					<button type="button" class="pill-btn" data-export-preset="7d">
						Last 7 Days
					</button>
					<button type="button" class="pill-btn" data-export-preset="30d">
						Last 30 Days
					</button>
					<button type="button" class="pill-btn" data-export-preset="this_month">
						This Month
					</button>
					<button type="button" class="pill-btn" data-export-preset="last_month">
						Last Month
					</button>
					<button type="button" class="pill-btn" data-export-preset="90d">
						Last 90 Days
					</button>
				</div>

				<form id="distance-export-form">
					<div class="export-filter-grid">
						<div class="form-group" style="margin-bottom:0;">
							<label for="export_start_date">Start Date</label>
							<input
								id="export_start_date"
								name="export_start_date"
								type="date"
								class="input"
								required
							/>
						</div>
						<div class="form-group" style="margin-bottom:0;">
							<label for="export_end_date">End Date</label>
							<input
								id="export_end_date"
								name="export_end_date"
								type="date"
								class="input"
								required
							/>
						</div>
					</div>

					<div class="form-group">
						<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
							<label style="margin:0;">Payment Status (Multi-Select)</label>
							<div style="display:flex;gap:8px;">
								<button type="button" id="export-select-all" class="pill-btn">
									Select All
								</button>
								<button type="button" id="export-clear-all" class="pill-btn">
									Clear
								</button>
							</div>
						</div>
						<div class="status-grid">
							{FINANCIAL_STATUS_OPTIONS.map((opt) => (
								<label class="status-chip" key={opt.value}>
									<input
										type="checkbox"
										name="export_status"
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
							id="distance-export-btn"
							class="btn btn-primary"
							disabled={!appConfigured}
						>
							Export CSV
						</button>
						<button
							type="button"
							id="distance-export-cancel"
							class="btn btn-secondary"
							style="display:none;"
						>
							Cancel
						</button>
					</div>
				</form>

				<div id="distance-export-progress" class="progress-box">
					<div id="distance-export-progress-text" style="font-size:13.5px;font-weight:500;">
						Loading orders...
					</div>
					<div class="progress-bar-track">
						<div class="progress-bar-fill" />
					</div>
				</div>

				<div
					id="distance-export-status"
					class="alert"
					style="display:none;margin-top:14px;margin-bottom:0;"
				/>
			</div>

			<div class="card">
				<h2 class="card-title">Recent Execution Logs</h2>
				<p class="card-desc">Latest 20 webhook &amp; manual distance calculation runs.</p>

				{logs.length === 0 ? (
					<p style="font-size:13.5px;color:var(--muted);margin:0;">
						No calculations recorded yet.
					</p>
				) : (
					<div class="table-wrap">
						<table>
							<thead>
								<tr>
									<th>Time (UTC)</th>
									<th>Order</th>
									<th>Trigger</th>
									<th>Destination</th>
									<th>Distance</th>
									<th>Status</th>
									<th>Details</th>
								</tr>
							</thead>
							<tbody>
								{logs.map((log) => (
									<tr key={log.id}>
										<td class="mono" style="white-space:nowrap;">
											{log.created_at}
										</td>
										<td class="mono">{log.order_name || log.order_id}</td>
										<td class="mono">{log.topic}</td>
										<td>{log.destination_address || "—"}</td>
										<td class="mono" style="white-space:nowrap;">
											{log.distance_meters !== null ? `${log.distance_meters} m` : "—"}
										</td>
										<td>
											<span
												class={`badge ${
													log.status === "success"
														? "badge-success"
														: log.status === "skipped"
															? "badge-neutral"
															: "badge-error"
												}`}
											>
												{log.status}
											</span>
										</td>
										<td>{log.message || "—"}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}
			</div>

			<script dangerouslySetInnerHTML={{ __html: exportScript }} />
		</Layout>
	);
};
