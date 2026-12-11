import type { FC } from "hono/jsx";
import { Layout } from "./Layout";
import type { SessionUser } from "../types";

interface ProductVariantEditorPageProps {
	user: SessionUser;
	appConfigured: boolean;
	shopDomain?: string;
}

const editorStyles = `
.container { max-width: 1400px; }
.def-panels {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
	gap: 16px;
	margin-bottom: 16px;
}
.def-panel {
	border: 1px solid var(--border);
	border-radius: 10px;
	background: #fafafa;
	padding: 14px;
}
.def-panel-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	margin-bottom: 10px;
}
.def-panel-title {
	font-size: 14px;
	font-weight: 700;
	margin: 0;
}
.def-list {
	max-height: 240px;
	overflow-y: auto;
	display: flex;
	flex-direction: column;
	gap: 6px;
}
.def-item {
	display: flex;
	align-items: flex-start;
	gap: 8px;
	padding: 8px 10px;
	background: #fff;
	border: 1px solid var(--border);
	border-radius: 8px;
	cursor: pointer;
	font-size: 13px;
}
.def-item:has(input:checked) {
	border-color: #d97706;
	background: #fffbeb;
}
.def-item input {
	margin-top: 2px;
	accent-color: #d97706;
	width: 15px;
	height: 15px;
}
.def-meta {
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
}
.def-name { font-weight: 600; color: var(--text); }
.def-key { font-size: 12px; color: var(--muted); word-break: break-all; }
.pill-btn {
	background: #f3f4f6;
	border: 1px solid var(--border);
	color: var(--text);
	border-radius: 999px;
	padding: 4px 10px;
	font-size: 12px;
	font-weight: 500;
	cursor: pointer;
}
.pill-btn:hover { background: #e5e7eb; }
.editor-card {
	position: relative;
	padding: 18px;
}
.editor-toolbar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	flex-wrap: wrap;
	margin-bottom: 14px;
	padding-bottom: 12px;
	border-bottom: 1px solid var(--border);
}
.toolbar-left, .toolbar-right {
	display: flex;
	align-items: center;
	gap: 10px;
	flex-wrap: wrap;
}
.filter-input {
	padding: 7px 11px;
	font-size: 13px;
	border: 1px solid #d1d5db;
	border-radius: 8px;
	background: #fff;
	min-width: 220px;
}
.filter-select {
	padding: 7px 10px;
	font-size: 13px;
	border: 1px solid #d1d5db;
	border-radius: 8px;
	background: #fff;
}
.sheet-wrap {
	overflow: auto;
	max-height: 70vh;
	border: 1px solid var(--border);
	border-radius: 10px;
	background: #fff;
}
.sheet-table {
	width: 100%;
	border-collapse: separate;
	border-spacing: 0;
	font-size: 13px;
}
.sheet-table th {
	position: sticky;
	top: 0;
	z-index: 4;
	background: #f3f4f6;
	border-bottom: 1px solid #d1d5db;
	border-right: 1px solid #e5e7eb;
	padding: 9px 10px;
	white-space: nowrap;
	text-transform: none;
	letter-spacing: 0;
	vertical-align: top;
}
.sheet-table td {
	border-bottom: 1px solid #e5e7eb;
	border-right: 1px solid #f3f4f6;
	padding: 6px 8px;
	vertical-align: middle;
}
.sheet-table th.sticky-col-1,
.sheet-table td.sticky-col-1 {
	position: sticky;
	left: 0;
	z-index: 2;
	width: 86px;
	min-width: 86px;
}
.sheet-table th.sticky-col-2,
.sheet-table td.sticky-col-2 {
	position: sticky;
	left: 86px;
	z-index: 2;
	min-width: 240px;
	max-width: 300px;
	border-right: 1px solid #d1d5db;
}
.sheet-table th.sticky-col-1,
.sheet-table th.sticky-col-2 {
	z-index: 6;
}
.row-product td {
	background: #f8fafc;
}
.row-product td.sticky-col-1,
.row-product td.sticky-col-2 {
	background: #f1f5f9;
}
.row-variant td {
	background: #ffffff;
}
.row-variant td.sticky-col-1,
.row-variant td.sticky-col-2 {
	background: #ffffff;
}
.row-product .row-title {
	font-weight: 700;
	color: #0f172a;
}
.row-variant .row-title {
	padding-left: 16px;
	color: #374151;
}
.type-pill {
	display: inline-block;
	padding: 2px 8px;
	border-radius: 999px;
	font-size: 11px;
	font-weight: 700;
}
.type-pill-product {
	background: #dbeafe;
	color: #1e40af;
}
.type-pill-variant {
	background: #f3e8ff;
	color: #6b21a8;
}
.col-owner-tag {
	display: inline-block;
	margin-top: 3px;
	padding: 1px 6px;
	border-radius: 4px;
	font-size: 10.5px;
	font-weight: 600;
}
.col-both { background: #dcfce7; color: #166534; }
.col-prod { background: #dbeafe; color: #1e40af; }
.col-var { background: #f3e8ff; color: #6b21a8; }
.cell-disabled {
	background: #f3f4f6 !important;
	color: #9ca3af;
	text-align: center;
	user-select: none;
	font-size: 12px;
}
.cell-input {
	width: 100%;
	min-width: 140px;
	padding: 5px 8px;
	font-size: 13px;
	border: 1px solid #d1d5db;
	border-radius: 6px;
	background: #fff;
	color: var(--text);
}
.cell-input:focus {
	outline: none;
	border-color: #2563eb;
	box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.14);
}
.cell-input-sm {
	min-width: 105px;
}
.cell-textarea {
	width: 100%;
	min-width: 190px;
	min-height: 30px;
	padding: 5px 8px;
	font-size: 12.5px;
	border: 1px solid #d1d5db;
	border-radius: 6px;
	resize: vertical;
	font-family: inherit;
}
.color-cell {
	display: flex;
	align-items: center;
	gap: 6px;
	min-width: 145px;
}
.color-swatch {
	width: 28px;
	height: 28px;
	padding: 0;
	border: 1px solid #d1d5db;
	border-radius: 6px;
	background: #fff;
	cursor: pointer;
	flex-shrink: 0;
}
.cell-dirty {
	background: #fef9c3 !important;
}
.cell-dirty .cell-input,
.cell-dirty .cell-textarea {
	border-color: #d97706;
	background: #fffdf0;
}
.loading-overlay {
	display: none;
	position: fixed;
	inset: 0;
	background: rgba(17, 24, 39, 0.42);
	backdrop-filter: blur(2px);
	z-index: 999;
	align-items: center;
	justify-content: center;
	padding: 20px;
}
.loading-modal {
	background: #fff;
	border-radius: 14px;
	padding: 28px 36px;
	box-shadow: 0 20px 50px rgba(0, 0, 0, 0.22);
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 14px;
	min-width: 280px;
	text-align: center;
}
.spinner {
	width: 40px;
	height: 40px;
	border: 4px solid #e5e7eb;
	border-top-color: #2563eb;
	border-radius: 999px;
	animation: pve-spin 0.8s linear infinite;
}
@keyframes pve-spin {
	to { transform: rotate(360deg); }
}
.loading-title {
	font-size: 15px;
	font-weight: 600;
	color: var(--text);
}
.loading-sub {
	font-size: 13px;
	color: var(--muted);
}
`;

const editorScript = `
(function () {
	const overlayEl = document.getElementById("loading-overlay");
	const loadingTitleEl = document.getElementById("loading-title");
	const loadingSubEl = document.getElementById("loading-sub");
	const bannerEl = document.getElementById("editor-banner");
	const errorListEl = document.getElementById("editor-errors");

	const prodDefListEl = document.getElementById("product-def-list");
	const varDefListEl = document.getElementById("variant-def-list");
	const defNoteEl = document.getElementById("def-note");
	const loadBtn = document.getElementById("load-table-btn");
	const refreshDefsBtn = document.getElementById("refresh-defs-btn");
	const toggleSelectorBtn = document.getElementById("toggle-selector-btn");
	const selectorBodyEl = document.getElementById("selector-body");

	const editorCardEl = document.getElementById("editor-card");
	const sheetHeadEl = document.getElementById("sheet-head");
	const sheetBodyEl = document.getElementById("sheet-body");
	const searchInputEl = document.getElementById("table-search");
	const statusFilterEl = document.getElementById("table-status-filter");
	const modifiedOnlyEl = document.getElementById("modified-only-toggle");
	const rowSummaryEl = document.getElementById("row-summary");
	const dirtyBadgeEl = document.getElementById("dirty-badge");
	const discardBtn = document.getElementById("discard-btn");
	const saveAllBtn = document.getElementById("save-all-btn");

	let productDefs = [];
	let variantDefs = [];
	let selectedProductKeys = [];
	let selectedVariantKeys = [];
	let activeColumns = [];

	// Flat ordered rows: each Product row followed immediately by its Variant rows
	let rows = [];
	// Map<changeKey, { rowId, fieldType, fieldKey, originalValue, currentValue, tdEl }>
	const dirtyMap = new Map();

	function showLoading(title, sub) {
		loadingTitleEl.textContent = title || "Loading...";
		loadingSubEl.textContent = sub || "";
		overlayEl.style.display = "flex";
	}

	function hideLoading() {
		overlayEl.style.display = "none";
	}

	function showBanner(kind, msg) {
		bannerEl.className = "alert alert-" + kind;
		bannerEl.textContent = msg;
		bannerEl.style.display = "block";
	}

	function hideBanner() {
		bannerEl.style.display = "none";
		bannerEl.textContent = "";
	}

	function showErrors(errors) {
		if (!errors || errors.length === 0) {
			errorListEl.style.display = "none";
			errorListEl.replaceChildren();
			return;
		}
		errorListEl.replaceChildren();
		const heading = document.createElement("strong");
		heading.textContent = "Some items failed to save (" + errors.length + "):";
		errorListEl.appendChild(heading);
		const ul = document.createElement("ul");
		ul.style.margin = "8px 0 0 18px";
		ul.style.padding = "0";
		for (const err of errors.slice(0, 30)) {
			const li = document.createElement("li");
			li.textContent = "[" + err.target + "] " + err.message;
			ul.appendChild(li);
		}
		errorListEl.appendChild(ul);
		errorListEl.style.display = "block";
	}

	function updateDirtyBadge() {
		const count = dirtyMap.size;
		dirtyBadgeEl.textContent = count === 1 ? "1 unsaved change" : count + " unsaved changes";
		dirtyBadgeEl.className = "badge " + (count > 0 ? "badge-warn" : "badge-neutral");
		saveAllBtn.disabled = count === 0;
		discardBtn.disabled = count === 0;
	}

	function renderDefList(containerEl, defs, selectedSet, inputName) {
		containerEl.replaceChildren();
		if (defs.length === 0) {
			const empty = document.createElement("div");
			empty.style.fontSize = "13px";
			empty.style.color = "var(--muted)";
			empty.textContent = "No supported metafield definitions found.";
			containerEl.appendChild(empty);
			return;
		}
		for (const def of defs) {
			const label = document.createElement("label");
			label.className = "def-item";

			const cb = document.createElement("input");
			cb.type = "checkbox";
			cb.name = inputName;
			cb.value = def.fullKey;
			cb.checked = selectedSet.has(def.fullKey);

			const meta = document.createElement("div");
			meta.className = "def-meta";

			const nameEl = document.createElement("span");
			nameEl.className = "def-name";
			nameEl.textContent = def.name;

			const keyEl = document.createElement("span");
			keyEl.className = "def-key mono";
			keyEl.textContent = def.fullKey + " (" + def.type + ")";

			meta.append(nameEl, keyEl);
			label.append(cb, meta);
			containerEl.appendChild(label);
		}
	}

	function buildMergedColumns(pDefs, vDefs, selProd, selVar) {
		const pMap = new Map(pDefs.map((d) => [d.fullKey, d]));
		const vMap = new Map(vDefs.map((d) => [d.fullKey, d]));
		const pSet = new Set(selProd.filter((k) => pMap.has(k)));
		const vSet = new Set(selVar.filter((k) => vMap.has(k)));

		const ordered = [];
		for (const k of selProd) {
			if (pSet.has(k) && !ordered.includes(k)) ordered.push(k);
		}
		for (const k of selVar) {
			if (vSet.has(k) && !ordered.includes(k)) ordered.push(k);
		}

		return ordered.map((fullKey) => {
			const pDef = pSet.has(fullKey) ? pMap.get(fullKey) : null;
			const vDef = vSet.has(fullKey) ? vMap.get(fullKey) : null;
			const ref = pDef || vDef;
			return {
				fullKey,
				namespace: ref.namespace,
				key: ref.key,
				label: (pDef && pDef.name) || (vDef && vDef.name) || fullKey,
				hasProduct: Boolean(pDef),
				hasVariant: Boolean(vDef),
				productType: pDef ? pDef.type : null,
				variantType: vDef ? vDef.type : null
			};
		});
	}

	function toDatetimeLocalValue(iso) {
		if (!iso) return "";
		const d = new Date(iso);
		if (Number.isNaN(d.getTime())) return "";
		const pad = (n) => String(n).padStart(2, "0");
		return (
			d.getFullYear() +
			"-" +
			pad(d.getMonth() + 1) +
			"-" +
			pad(d.getDate()) +
			"T" +
			pad(d.getHours()) +
			":" +
			pad(d.getMinutes())
		);
	}

	function fromDatetimeLocalValue(localStr) {
		if (!localStr || !localStr.trim()) return "";
		const d = new Date(localStr);
		if (Number.isNaN(d.getTime())) return localStr.trim();
		return d.toISOString();
	}

	function createCellControl(row, fieldType, fieldKey, dataType, initialValue, tdEl) {
		const changeKey = row.id + "::" + fieldType + "::" + fieldKey;

		function recordValue(newValue) {
			const original =
				fieldType === "sku"
					? row.originalSku
					: fieldType === "price"
						? row.originalPrice
						: row.originalMetafields[fieldKey] ?? "";

			if (fieldType === "sku") row.sku = newValue;
			else if (fieldType === "price") row.price = newValue;
			else row.metafields[fieldKey] = newValue;

			if (newValue === original) {
				dirtyMap.delete(changeKey);
				tdEl.classList.remove("cell-dirty");
			} else {
				dirtyMap.set(changeKey, {
					row,
					fieldType,
					fieldKey,
					dataType,
					originalValue: original,
					currentValue: newValue,
					tdEl
				});
				tdEl.classList.add("cell-dirty");
			}
			updateDirtyBadge();
		}

		if (dataType === "boolean") {
			const sel = document.createElement("select");
			sel.className = "cell-input cell-input-sm";
			const opts = [
				{ v: "", l: "— (empty)" },
				{ v: "true", l: "true" },
				{ v: "false", l: "false" }
			];
			for (const o of opts) {
				const optEl = document.createElement("option");
				optEl.value = o.v;
				optEl.textContent = o.l;
				if (String(initialValue) === o.v) optEl.selected = true;
				sel.appendChild(optEl);
			}
			sel.addEventListener("change", () => recordValue(sel.value));
			return sel;
		}

		if (dataType === "multi_line_text_field") {
			const ta = document.createElement("textarea");
			ta.className = "cell-textarea";
			ta.rows = 1;
			ta.value = initialValue;
			ta.addEventListener("input", () => recordValue(ta.value));
			return ta;
		}

		if (dataType === "color") {
			const wrap = document.createElement("div");
			wrap.className = "color-cell";

			const swatch = document.createElement("input");
			swatch.type = "color";
			swatch.className = "color-swatch";
			swatch.value = /^#[0-9a-fA-F]{6}$/.test(initialValue) ? initialValue : "#000000";

			const text = document.createElement("input");
			text.type = "text";
			text.className = "cell-input cell-input-sm mono";
			text.placeholder = "#000000";
			text.value = initialValue;

			swatch.addEventListener("input", () => {
				text.value = swatch.value;
				recordValue(swatch.value);
			});
			text.addEventListener("input", () => {
				const val = text.value.trim();
				if (/^#[0-9a-fA-F]{6}$/.test(val)) {
					swatch.value = val;
				}
				recordValue(val);
			});

			wrap.append(swatch, text);
			return wrap;
		}

		const input = document.createElement("input");
		input.className = "cell-input" + (fieldType === "price" || dataType === "number_integer" || dataType === "number_decimal" ? " cell-input-sm mono" : "");

		if (fieldType === "price") {
			input.type = "number";
			input.step = "0.01";
			input.min = "0";
			input.value = initialValue;
			input.addEventListener("input", () => recordValue(input.value));
		} else if (fieldType === "sku") {
			input.type = "text";
			input.className = "cell-input cell-input-sm mono";
			input.value = initialValue;
			input.addEventListener("input", () => recordValue(input.value));
		} else if (dataType === "number_integer") {
			input.type = "number";
			input.step = "1";
			input.value = initialValue;
			input.addEventListener("input", () => recordValue(input.value));
		} else if (dataType === "number_decimal") {
			input.type = "number";
			input.step = "any";
			input.value = initialValue;
			input.addEventListener("input", () => recordValue(input.value));
		} else if (dataType === "date") {
			input.type = "date";
			input.value = initialValue;
			input.addEventListener("input", () => recordValue(input.value));
		} else if (dataType === "date_time") {
			input.type = "datetime-local";
			input.value = toDatetimeLocalValue(initialValue);
			input.addEventListener("input", () => recordValue(fromDatetimeLocalValue(input.value)));
		} else if (dataType === "url") {
			input.type = "url";
			input.placeholder = "https://...";
			input.value = initialValue;
			input.addEventListener("input", () => recordValue(input.value));
		} else {
			input.type = "text";
			input.value = initialValue;
			input.addEventListener("input", () => recordValue(input.value));
		}

		return input;
	}

	function renderTable() {
		sheetHeadEl.replaceChildren();
		sheetBodyEl.replaceChildren();
		dirtyMap.clear();
		updateDirtyBadge();

		// Header Row
		const trHead = document.createElement("tr");

		const thType = document.createElement("th");
		thType.className = "sticky-col-1";
		thType.textContent = "Type";

		const thTitle = document.createElement("th");
		thTitle.className = "sticky-col-2";
		thTitle.textContent = "Product / Variant";

		const thSku = document.createElement("th");
		thSku.innerHTML = 'SKU<br><span class="col-owner-tag col-var">Variant</span>';

		const thPrice = document.createElement("th");
		thPrice.innerHTML = 'Price<br><span class="col-owner-tag col-var">Variant</span>';

		trHead.append(thType, thTitle, thSku, thPrice);

		for (const col of activeColumns) {
			const th = document.createElement("th");
			const titleDiv = document.createElement("div");
			titleDiv.style.fontWeight = "700";
			titleDiv.textContent = col.label;

			const keyDiv = document.createElement("div");
			keyDiv.className = "mono";
			keyDiv.style.fontSize = "11px";
			keyDiv.style.color = "var(--muted)";
			keyDiv.style.fontWeight = "400";
			keyDiv.textContent = col.fullKey;

			const tag = document.createElement("span");
			if (col.hasProduct && col.hasVariant) {
				tag.className = "col-owner-tag col-both";
				tag.textContent = "Product + Variant";
			} else if (col.hasProduct) {
				tag.className = "col-owner-tag col-prod";
				tag.textContent = "Product Only";
			} else {
				tag.className = "col-owner-tag col-var";
				tag.textContent = "Variant Only";
			}

			th.append(titleDiv, keyDiv, tag);
			trHead.appendChild(th);
		}
		sheetHeadEl.appendChild(trHead);

		// Data Rows
		for (const row of rows) {
			const tr = document.createElement("tr");
			tr.className = row.rowType === "PRODUCT" ? "row-product" : "row-variant";
			row.trEl = tr;

			const tdType = document.createElement("td");
			tdType.className = "sticky-col-1";
			const pill = document.createElement("span");
			pill.className =
				"type-pill " +
				(row.rowType === "PRODUCT" ? "type-pill-product" : "type-pill-variant");
			pill.textContent = row.rowType === "PRODUCT" ? "Product" : "Variant";
			tdType.appendChild(pill);

			const tdTitle = document.createElement("td");
			tdTitle.className = "sticky-col-2";
			const titleSpan = document.createElement("div");
			titleSpan.className = "row-title";
			titleSpan.textContent = row.rowType === "PRODUCT" ? row.title : "↳ " + row.title;
			tdTitle.appendChild(titleSpan);
			if (row.rowType === "PRODUCT" && row.status) {
				const st = document.createElement("div");
				st.style.fontSize = "11px";
				st.style.color = "var(--muted)";
				st.textContent = row.status;
				tdTitle.appendChild(st);
			}

			// SKU cell (Variant only; disabled on Product rows)
			const tdSku = document.createElement("td");
			if (row.rowType === "PRODUCTVARIANT") {
				tdSku.appendChild(createCellControl(row, "sku", "sku", "sku", row.sku, tdSku));
			} else {
				tdSku.className = "cell-disabled";
				tdSku.textContent = "—";
			}

			// Price cell (Variant only; disabled on Product rows)
			const tdPrice = document.createElement("td");
			if (row.rowType === "PRODUCTVARIANT") {
				tdPrice.appendChild(createCellControl(row, "price", "price", "price", row.price, tdPrice));
			} else {
				tdPrice.className = "cell-disabled";
				tdPrice.textContent = "—";
			}

			tr.append(tdType, tdTitle, tdSku, tdPrice);

			// Metafield cells (Option A: disable cells that the row's ownerType does not possess)
			for (const col of activeColumns) {
				const td = document.createElement("td");
				const allowed = row.rowType === "PRODUCT" ? col.hasProduct : col.hasVariant;
				if (!allowed) {
					td.className = "cell-disabled";
					td.title =
						row.rowType === "PRODUCT"
							? "Variant-only metafield (disabled for Product rows)"
							: "Product-only metafield (disabled for Variant rows)";
					td.textContent = "—";
				} else {
					const mfType = row.rowType === "PRODUCT" ? col.productType : col.variantType;
					const initVal = row.metafields[col.fullKey] ?? "";
					td.appendChild(createCellControl(row, "metafield", col.fullKey, mfType, initVal, td));
				}
				tr.appendChild(td);
			}

			sheetBodyEl.appendChild(tr);
		}

		editorCardEl.style.display = "block";
		applyClientFilters();
	}

	function applyClientFilters() {
		const term = (searchInputEl.value || "").trim().toLowerCase();
		const statusVal = statusFilterEl.value || "ALL";
		const modOnly = modifiedOnlyEl.checked;

		// Build set of dirty rowIds
		const dirtyRowIds = new Set();
		for (const item of dirtyMap.values()) {
			dirtyRowIds.add(item.row.id);
		}

		// Determine which product groups match so parent Product stays visible with matching Variants
		const matchingProductIds = new Set();
		if (term || modOnly) {
			for (const row of rows) {
				const statusOk = statusVal === "ALL" || row.status === statusVal;
				if (!statusOk) continue;
				const textMatch =
					!term ||
					row.title.toLowerCase().includes(term) ||
					(row.parentTitle || "").toLowerCase().includes(term) ||
					(row.sku || "").toLowerCase().includes(term);
				const modMatch = !modOnly || dirtyRowIds.has(row.id);
				if (textMatch && modMatch) {
					matchingProductIds.add(row.rowType === "PRODUCT" ? row.id : row.productId);
				}
			}
		}

		let visibleCount = 0;
		for (const row of rows) {
			if (!row.trEl) continue;
			const statusOk = statusVal === "ALL" || row.status === statusVal;
			let show = statusOk;
			if (show && (term || modOnly)) {
				const pid = row.rowType === "PRODUCT" ? row.id : row.productId;
				if (modOnly) {
					show = dirtyRowIds.has(row.id) || (row.rowType === "PRODUCT" && matchingProductIds.has(pid));
				} else {
					show = matchingProductIds.has(pid);
				}
			}
			row.trEl.style.display = show ? "" : "none";
			if (show) visibleCount += 1;
		}

		const prodCount = rows.filter((r) => r.rowType === "PRODUCT").length;
		const varCount = rows.length - prodCount;
		rowSummaryEl.textContent =
			"Showing " +
			visibleCount +
			" / " +
			rows.length +
			" rows (" +
			prodCount +
			" products, " +
			varCount +
			" variants)";
	}

	searchInputEl.addEventListener("input", applyClientFilters);
	statusFilterEl.addEventListener("change", applyClientFilters);
	modifiedOnlyEl.addEventListener("change", applyClientFilters);

	async function loadDefinitions() {
		hideBanner();
		showErrors([]);
		showLoading("Loading Metafield Definitions", "Fetching Product & Variant definitions from Shopify...");
		try {
			const res = await fetch("/api/product-variant-editor/definitions");
			const data = await res.json();
			if (!res.ok) throw new Error(data.error || "Failed to load metafield definitions");

			productDefs = data.productDefs || [];
			variantDefs = data.variantDefs || [];
			selectedProductKeys = data.selectedProductKeys || [];
			selectedVariantKeys = data.selectedVariantKeys || [];

			renderDefList(prodDefListEl, productDefs, new Set(selectedProductKeys), "prod_mf");
			renderDefList(varDefListEl, variantDefs, new Set(selectedVariantKeys), "var_mf");

			const skippedTotal = (data.skippedProductCount || 0) + (data.skippedVariantCount || 0);
			defNoteEl.textContent =
				skippedTotal > 0
					? "Note: " +
					  skippedTotal +
					  " unsupported list/reference/complex metafield definitions were hidden."
					: "All product & variant metafield definitions loaded.";
		} catch (err) {
			showBanner("error", err instanceof Error ? err.message : String(err));
		} finally {
			hideLoading();
		}
	}

	async function loadFullCatalog() {
		hideBanner();
		showErrors([]);

		selectedProductKeys = Array.from(
			document.querySelectorAll('input[name="prod_mf"]:checked')
		).map((el) => el.value);
		selectedVariantKeys = Array.from(
			document.querySelectorAll('input[name="var_mf"]:checked')
		).map((el) => el.value);

		activeColumns = buildMergedColumns(
			productDefs,
			variantDefs,
			selectedProductKeys,
			selectedVariantKeys
		);

		showLoading("Loading Catalog", "Saving metafield selection...");
		try {
			// 1. Persist user selection to D1
			const saveSelRes = await fetch("/api/product-variant-editor/selection", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					productKeys: selectedProductKeys,
					variantKeys: selectedVariantKeys
				})
			});
			const saveSelData = await saveSelRes.json();
			if (!saveSelRes.ok) {
				throw new Error(saveSelData.error || "Failed to save metafield selection");
			}

			// 2. Fetch all products page by page
			const allProducts = [];
			let prodCursor = null;
			let prodPage = 0;
			while (true) {
				prodPage += 1;
				showLoading(
					"Loading Products & Variants",
					"Fetching products page " + prodPage + " (" + allProducts.length + " loaded)..."
				);
				const params = new URLSearchParams({ keys: selectedProductKeys.join(",") });
				if (prodCursor) params.set("cursor", prodCursor);

				const res = await fetch("/api/product-variant-editor/products-page?" + params.toString());
				const data = await res.json();
				if (!res.ok) throw new Error(data.error || "Failed to fetch products");
				if (Array.isArray(data.products)) allProducts.push(...data.products);
				if (!data.hasNextPage || !data.endCursor) break;
				prodCursor = data.endCursor;
			}

			// 3. Fetch all variants page by page
			const allVariants = [];
			let varCursor = null;
			let varPage = 0;
			while (true) {
				varPage += 1;
				showLoading(
					"Loading Products & Variants",
					"Fetching variants page " +
						varPage +
						" (" +
						allProducts.length +
						" products, " +
						allVariants.length +
						" variants loaded)..."
				);
				const params = new URLSearchParams({ keys: selectedVariantKeys.join(",") });
				if (varCursor) params.set("cursor", varCursor);

				const res = await fetch("/api/product-variant-editor/variants-page?" + params.toString());
				const data = await res.json();
				if (!res.ok) throw new Error(data.error || "Failed to fetch variants");
				if (Array.isArray(data.variants)) allVariants.push(...data.variants);
				if (!data.hasNextPage || !data.endCursor) break;
				varCursor = data.endCursor;
			}

			// 4. Assemble ordered rows: each Product immediately followed by its Variants (sorted by position)
			const variantsByProduct = new Map();
			for (const v of allVariants) {
				const list = variantsByProduct.get(v.productId) || [];
				list.push(v);
				variantsByProduct.set(v.productId, list);
			}

			const orderedRows = [];
			for (const p of allProducts) {
				orderedRows.push({
					id: p.id,
					productId: p.id,
					rowType: "PRODUCT",
					title: p.title,
					parentTitle: p.title,
					status: p.status,
					sku: "",
					originalSku: "",
					price: "",
					originalPrice: "",
					metafields: { ...p.metafields },
					originalMetafields: { ...p.metafields }
				});

				const pVariants = variantsByProduct.get(p.id) || [];
				pVariants.sort((a, b) => (a.position || 0) - (b.position || 0));
				for (const v of pVariants) {
					orderedRows.push({
						id: v.id,
						productId: p.id,
						rowType: "PRODUCTVARIANT",
						title: v.title,
						parentTitle: p.title,
						status: p.status,
						sku: v.sku || "",
						originalSku: v.sku || "",
						price: v.price || "",
						originalPrice: v.price || "",
						metafields: { ...v.metafields },
						originalMetafields: { ...v.metafields }
					});
				}
			}

			rows = orderedRows;
			renderTable();
			showBanner(
				"success",
				"Loaded " +
					allProducts.length +
					" products and " +
					allVariants.length +
					" variants (" +
					activeColumns.length +
					" metafield column" +
					(activeColumns.length === 1 ? "" : "s") +
					")."
			);
		} catch (err) {
			showBanner("error", err instanceof Error ? err.message : String(err));
		} finally {
			hideLoading();
		}
	}

	async function saveAllChanges() {
		if (dirtyMap.size === 0) return;
		hideBanner();
		showErrors([]);

		// Group changes into variantUpdates, metafieldSets, metafieldDeletes
		const variantUpdateMap = new Map();
		const mfSets = [];
		const mfDeletes = [];
		const colMap = new Map(activeColumns.map((c) => [c.fullKey, c]));

		for (const item of dirtyMap.values()) {
			if (item.fieldType === "price" || item.fieldType === "sku") {
				const existing = variantUpdateMap.get(item.row.id) || {
					productId: item.row.productId,
					variantId: item.row.id
				};
				if (item.fieldType === "price") existing.price = item.currentValue;
				if (item.fieldType === "sku") existing.sku = item.currentValue;
				variantUpdateMap.set(item.row.id, existing);
			} else if (item.fieldType === "metafield") {
				const col = colMap.get(item.fieldKey);
				if (!col) continue;
				const allowed = item.row.rowType === "PRODUCT" ? col.hasProduct : col.hasVariant;
				if (!allowed) continue;

				if (item.currentValue === "") {
					if (item.originalValue !== "") {
						mfDeletes.push({
							ownerId: item.row.id,
							ownerType: item.row.rowType,
							namespace: col.namespace,
							key: col.key
						});
					}
				} else {
					mfSets.push({
						ownerId: item.row.id,
						ownerType: item.row.rowType,
						namespace: col.namespace,
						key: col.key,
						value: item.currentValue
					});
				}
			}
		}

		// Chunk into clean batches so each Worker invocation stays small & fast
		const batches = [];

		// Group variant updates by productId, up to 5 products per batch
		const variantsByProd = new Map();
		for (const vu of variantUpdateMap.values()) {
			const list = variantsByProd.get(vu.productId) || [];
			list.push(vu);
			variantsByProd.set(vu.productId, list);
		}
		const prodEntries = Array.from(variantsByProd.values());
		for (let i = 0; i < prodEntries.length; i += 5) {
			batches.push({ variantUpdates: prodEntries.slice(i, i + 5).flat() });
		}

		// Metafield sets: 25 per batch (Shopify metafieldsSet limit)
		for (let i = 0; i < mfSets.length; i += 25) {
			batches.push({ metafieldSets: mfSets.slice(i, i + 25) });
		}

		// Metafield deletes: 50 per batch
		for (let i = 0; i < mfDeletes.length; i += 50) {
			batches.push({ metafieldDeletes: mfDeletes.slice(i, i + 50) });
		}

		if (batches.length === 0) {
			dirtyMap.clear();
			updateDirtyBadge();
			return;
		}

		let totalSavedVariants = 0;
		let totalSavedMf = 0;
		let totalDeletedMf = 0;
		const allErrors = [];

		try {
			for (let i = 0; i < batches.length; i++) {
				showLoading(
					"Saving Changes to Shopify",
					"Processing batch " + (i + 1) + " of " + batches.length + "..."
				);
				const res = await fetch("/api/product-variant-editor/save-batch", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(batches[i])
				});
				const data = await res.json();
				if (!res.ok) {
					allErrors.push({
						target: "Batch " + (i + 1),
						message: data.error || "HTTP " + res.status
					});
					continue;
				}
				totalSavedVariants += data.savedVariantCount || 0;
				totalSavedMf += data.savedMetafieldCount || 0;
				totalDeletedMf += data.deletedMetafieldCount || 0;
				if (Array.isArray(data.errors) && data.errors.length > 0) {
					allErrors.push(...data.errors);
				}
			}

			if (allErrors.length === 0) {
				// Commit new baselines & clear dirty highlights
				for (const item of dirtyMap.values()) {
					if (item.fieldType === "sku") item.row.originalSku = item.currentValue;
					else if (item.fieldType === "price") item.row.originalPrice = item.currentValue;
					else item.row.originalMetafields[item.fieldKey] = item.currentValue;
					item.tdEl.classList.remove("cell-dirty");
				}
				dirtyMap.clear();
				updateDirtyBadge();
				showBanner(
					"success",
					"Saved successfully (" +
						totalSavedVariants +
						" variant SKU/price updates, " +
						totalSavedMf +
						" metafields updated, " +
						totalDeletedMf +
						" metafields cleared)."
				);
			} else {
				showErrors(allErrors);
				showBanner(
					"warn",
					"Completed with errors (" +
						totalSavedVariants +
						" variant updates, " +
						totalSavedMf +
						" metafields updated, " +
						totalDeletedMf +
						" cleared, " +
						allErrors.length +
						" errors). Please review and fix failed fields."
				);
			}
		} catch (err) {
			showBanner("error", err instanceof Error ? err.message : String(err));
		} finally {
			hideLoading();
		}
	}

	document.getElementById("prod-select-all").addEventListener("click", () => {
		prodDefListEl.querySelectorAll('input[type="checkbox"]').forEach((el) => { el.checked = true; });
	});
	document.getElementById("prod-clear-all").addEventListener("click", () => {
		prodDefListEl.querySelectorAll('input[type="checkbox"]').forEach((el) => { el.checked = false; });
	});
	document.getElementById("var-select-all").addEventListener("click", () => {
		varDefListEl.querySelectorAll('input[type="checkbox"]').forEach((el) => { el.checked = true; });
	});
	document.getElementById("var-clear-all").addEventListener("click", () => {
		varDefListEl.querySelectorAll('input[type="checkbox"]').forEach((el) => { el.checked = false; });
	});

	toggleSelectorBtn.addEventListener("click", () => {
		const hidden = selectorBodyEl.style.display === "none";
		selectorBodyEl.style.display = hidden ? "block" : "none";
		toggleSelectorBtn.textContent = hidden ? "Collapse" : "Expand";
	});

	refreshDefsBtn.addEventListener("click", loadDefinitions);
	loadBtn.addEventListener("click", loadFullCatalog);
	saveAllBtn.addEventListener("click", saveAllChanges);
	discardBtn.addEventListener("click", () => {
		if (dirtyMap.size === 0) return;
		for (const row of rows) {
			row.sku = row.originalSku;
			row.price = row.originalPrice;
			row.metafields = { ...row.originalMetafields };
		}
		renderTable();
		showBanner("success", "All unsaved edits were discarded.");
	});

	if (!loadBtn.disabled) {
		loadDefinitions();
	}
})();
`;

export const ProductVariantEditorPage: FC<ProductVariantEditorPageProps> = ({
	user,
	appConfigured,
	shopDomain,
}) => {
	return (
		<Layout
			title="Product & Variant Editor"
			user={user}
			backHref="/"
			backLabel="Back to App Features"
		>
			<style dangerouslySetInnerHTML={{ __html: editorStyles }} />

			<div class="page-header">
				<div>
					<h1 class="page-title">Product &amp; Variant Editor</h1>
					<p class="page-subtitle">
						Choose Product &amp; Variant metafields, then bulk edit metafields, SKU, and
						price in one unified table.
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

			<div id="editor-banner" class="alert" style="display:none;" />
			<div id="editor-errors" class="alert alert-error" style="display:none;" />

			<div class="card">
				<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px;flex-wrap:wrap;">
					<div>
						<h2 class="card-title" style="margin:0;">
							1. Select Metafields to Edit
						</h2>
						<p class="card-desc" style="margin:4px 0 0;">
							Shared <span class="mono">namespace.key</span> fields merge into a single
							column. Cells not supported by a row type are automatically disabled and never
							saved.
						</p>
					</div>
					<button type="button" id="toggle-selector-btn" class="btn btn-secondary btn-sm">
						Collapse
					</button>
				</div>

				<div id="selector-body">
					<div class="def-panels">
						<div class="def-panel">
							<div class="def-panel-header">
								<h3 class="def-panel-title">Product Metafields</h3>
								<div style="display:flex;gap:6px;">
									<button type="button" id="prod-select-all" class="pill-btn">
										Select All
									</button>
									<button type="button" id="prod-clear-all" class="pill-btn">
										Clear
									</button>
								</div>
							</div>
							<div id="product-def-list" class="def-list">
								<div style="font-size:13px;color:var(--muted);">Loading definitions...</div>
							</div>
						</div>

						<div class="def-panel">
							<div class="def-panel-header">
								<h3 class="def-panel-title">Variant Metafields</h3>
								<div style="display:flex;gap:6px;">
									<button type="button" id="var-select-all" class="pill-btn">
										Select All
									</button>
									<button type="button" id="var-clear-all" class="pill-btn">
										Clear
									</button>
								</div>
							</div>
							<div id="variant-def-list" class="def-list">
								<div style="font-size:13px;color:var(--muted);">Loading definitions...</div>
							</div>
						</div>
					</div>

					<p id="def-note" class="help-text" style="margin-bottom:12px;" />

					<div class="btn-row">
						<button
							type="button"
							id="load-table-btn"
							class="btn btn-primary"
							disabled={!appConfigured}
						>
							Save Selection &amp; Load All Products
						</button>
						<button
							type="button"
							id="refresh-defs-btn"
							class="btn btn-secondary"
							disabled={!appConfigured}
						>
							Refresh Definitions
						</button>
					</div>
				</div>
			</div>

			<div id="editor-card" class="card editor-card" style="display:none;">
				<div class="editor-toolbar">
					<div class="toolbar-left">
						<input
							id="table-search"
							type="search"
							class="filter-input"
							placeholder="Filter by product, variant, or SKU..."
						/>
						<select id="table-status-filter" class="filter-select">
							<option value="ALL">All Statuses</option>
							<option value="ACTIVE">Active</option>
							<option value="DRAFT">Draft</option>
							<option value="ARCHIVED">Archived</option>
						</select>
						<label style="display:inline-flex;align-items:center;gap:6px;margin:0;font-size:13px;font-weight:500;cursor:pointer;">
							<input id="modified-only-toggle" type="checkbox" />
							<span>Modified only</span>
						</label>
						<span id="row-summary" style="font-size:12.5px;color:var(--muted);" />
					</div>
					<div class="toolbar-right">
						<span id="dirty-badge" class="badge badge-neutral">
							0 unsaved changes
						</span>
						<button type="button" id="discard-btn" class="btn btn-secondary btn-sm" disabled>
							Discard
						</button>
						<button type="button" id="save-all-btn" class="btn btn-primary btn-sm" disabled>
							Save All Changes
						</button>
					</div>
				</div>

				<div class="sheet-wrap">
					<table class="sheet-table">
						<thead id="sheet-head" />
						<tbody id="sheet-body" />
					</table>
				</div>
			</div>

			<div id="loading-overlay" class="loading-overlay">
				<div class="loading-modal">
					<div class="spinner" />
					<div id="loading-title" class="loading-title">
						Loading...
					</div>
					<div id="loading-sub" class="loading-sub" />
				</div>
			</div>

			<script dangerouslySetInnerHTML={{ __html: editorScript }} />
		</Layout>
	);
};
