import { shopifyGraphQL } from "../lib/shopify";
import type { AppBindings } from "../types";

export const FINANCIAL_STATUS_OPTIONS = [
	{ value: "paid", label: "Paid" },
	{ value: "partially_paid", label: "Partially Paid" },
	{ value: "pending", label: "Pending" },
	{ value: "authorized", label: "Authorized" },
	{ value: "partially_refunded", label: "Partially Refunded" },
	{ value: "refunded", label: "Refunded" },
	{ value: "voided", label: "Voided" },
] as const;

export type FinancialStatusValue = (typeof FINANCIAL_STATUS_OPTIONS)[number]["value"];

const VALID_FINANCIAL_STATUSES = new Set<string>(
	FINANCIAL_STATUS_OPTIONS.map((o) => o.value)
);

export interface CustomerVisitNode {
	source?: string | null;
	sourceType?: string | null;
	sourceDescription?: string | null;
	referrerUrl?: string | null;
	landingPage?: string | null;
	utmParameters?: {
		source?: string | null;
		medium?: string | null;
		campaign?: string | null;
		content?: string | null;
		term?: string | null;
	} | null;
}

export interface OrderReportGraphQLNode {
	id: string;
	name: string;
	createdAt: string;
	displayFinancialStatus?: string | null;
	taxesIncluded?: boolean | null;
	currentSubtotalPriceSet?: {
		shopMoney?: {
			amount?: string | null;
			currencyCode?: string | null;
		} | null;
	} | null;
	currentShippingPriceSet?: {
		shopMoney?: {
			amount?: string | null;
		} | null;
	} | null;
	currentTotalTaxSet?: {
		shopMoney?: {
			amount?: string | null;
		} | null;
	} | null;
	shippingLines?: {
		nodes?: Array<{
			taxLines?: Array<{
				rate?: number | null;
			}> | null;
		}> | null;
	} | null;
	shippingAddress?: {
		city?: string | null;
		province?: string | null;
		provinceCode?: string | null;
		countryCodeV2?: string | null;
	} | null;
	customerJourneySummary?: {
		firstVisit?: CustomerVisitNode | null;
	} | null;
}

export interface OrderReportItem {
	id: string;
	name: string;
	createdAt: string;
	financialStatus: string;
	netAmount: number;
	currencyCode: string;
	suburb: string;
	state: string;
	source: string;
	sourceDetail: string;
}

export interface OrderReportPageResponse {
	orders: OrderReportItem[];
	hasNextPage: boolean;
	endCursor: string | null;
	currencyCode: string;
	scannedCount: number;
}

function round2(n: number): number {
	return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Computes current net product revenue AFTER refunds, EXCLUDING shipping and tax.
 * - If taxesIncluded === false: currentSubtotalPriceSet is already net ex-tax & ex-shipping.
 * - If taxesIncluded === true (e.g. AU GST): backs out product tax from currentSubtotalPriceSet
 *   by subtracting shipping tax (derived from currentShippingPriceSet and shippingLines.taxLines.rate)
 *   from currentTotalTaxSet.
 */
export function computeOrderNetSubtotalExTax(order: OrderReportGraphQLNode): number {
	const currentSubtotal = Number(order.currentSubtotalPriceSet?.shopMoney?.amount || "0");
	if (!Number.isFinite(currentSubtotal) || currentSubtotal <= 0) {
		return 0;
	}

	if (!order.taxesIncluded) {
		return round2(currentSubtotal);
	}

	const currentTotalTax = Number(order.currentTotalTaxSet?.shopMoney?.amount || "0");
	if (!Number.isFinite(currentTotalTax) || currentTotalTax <= 0) {
		return round2(currentSubtotal);
	}

	const currentShipping = Number(order.currentShippingPriceSet?.shopMoney?.amount || "0");
	let shippingTax = 0;

	if (Number.isFinite(currentShipping) && currentShipping > 0) {
		// Sum tax rates on the first active shipping line (or fallback to first shipping line with taxLines)
		const shippingNodes = order.shippingLines?.nodes || [];
		let shippingTaxRate = 0;
		for (const line of shippingNodes) {
			const rateSum = (line.taxLines || []).reduce(
				(acc, t) => acc + (typeof t.rate === "number" && Number.isFinite(t.rate) ? t.rate : 0),
				0
			);
			if (rateSum > 0) {
				shippingTaxRate = rateSum;
				break;
			}
		}
		if (shippingTaxRate > 0) {
			shippingTax = currentShipping - currentShipping / (1 + shippingTaxRate);
		}
	}

	const productTax = Math.max(0, currentTotalTax - shippingTax);
	const netSubtotal = Math.max(0, currentSubtotal - productTax);
	return round2(netSubtotal);
}

export function normalizeSuburb(city?: string | null, hasShippingAddress = true): string {
	if (!hasShippingAddress) {
		return "No Shipping Address";
	}
	const cleaned = (city || "").trim().replace(/\s+/g, " ");
	if (!cleaned) {
		return "Unknown Suburb";
	}
	// Normalize casing (e.g. "SYDNEY" / "north sydney" -> "Sydney" / "North Sydney")
	return cleaned
		.toLowerCase()
		.replace(/(^|[\s\-/'])([a-z])/g, (_, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
}

export function normalizeState(
	provinceCode?: string | null,
	province?: string | null,
	hasShippingAddress = true
): string {
	if (!hasShippingAddress) {
		return "No Shipping Address";
	}
	const code = (provinceCode || "").trim().toUpperCase();
	if (code) {
		return code;
	}
	const name = (province || "").trim().replace(/\s+/g, " ");
	if (name) {
		return name;
	}
	return "Unknown State";
}

function tryParseUrl(raw?: string | null): URL | null {
	if (!raw || !raw.trim()) {
		return null;
	}
	const trimmed = raw.trim();
	try {
		return new URL(trimmed);
	} catch {
		try {
			return new URL(trimmed, "https://store.local");
		} catch {
			return null;
		}
	}
}

const PAID_MEDIUMS = new Set([
	"cpc",
	"ppc",
	"paid",
	"paidsearch",
	"paid_search",
	"paid-search",
	"paidsocial",
	"paid_social",
	"paid-social",
	"display",
	"pmax",
	"shopping",
	"ad",
	"ads",
	"retargeting",
	"cpm",
	"sponsored",
]);

const SEARCH_ENGINES = [
	"google",
	"bing",
	"duckduckgo",
	"yahoo",
	"ecosia",
	"baidu",
	"yandex",
	"ask.com",
	"search.brave",
	"chatgpt.com",
	"perplexity.ai",
];

const SOCIAL_PLATFORMS = [
	"facebook",
	"fb.com",
	"l.facebook",
	"m.facebook",
	"instagram",
	"l.instagram",
	"tiktok",
	"pinterest",
	"youtube",
	"youtu.be",
	"linkedin",
	"twitter",
	"t.co",
	"x.com",
	"reddit",
	"snapchat",
	"threads.net",
];

/**
 * Classifies how the customer originally discovered the store using Shopify's firstVisit attribution data.
 */
export function classifyFirstVisitSource(
	visit?: CustomerVisitNode | null
): { category: string; detail: string } {
	if (!visit) {
		return { category: "Direct / Unknown", detail: "No first-visit attribution recorded" };
	}

	const landingUrl = tryParseUrl(visit.landingPage);
	const referrerUrl = tryParseUrl(visit.referrerUrl);
	const landingParams = landingUrl?.searchParams;

	const utmSource = (
		visit.utmParameters?.source ||
		landingParams?.get("utm_source") ||
		""
	)
		.trim()
		.toLowerCase();
	const utmMedium = (
		visit.utmParameters?.medium ||
		landingParams?.get("utm_medium") ||
		""
	)
		.trim()
		.toLowerCase();
	const utmCampaign = (
		visit.utmParameters?.campaign ||
		landingParams?.get("utm_campaign") ||
		""
	).trim();

	const sourceRaw = (visit.source || "").trim();
	const sourceLower = sourceRaw.toLowerCase();
	const sourceType = (visit.sourceType || "").trim().toUpperCase();
	const referrerHost = (referrerUrl?.hostname || "").toLowerCase().replace(/^www\./, "");

	const hasGclid = Boolean(
		landingParams?.has("gclid") ||
			landingParams?.has("gbraid") ||
			landingParams?.has("wbraid") ||
			landingParams?.has("gad_source")
	);
	const hasMsclkid = Boolean(landingParams?.has("msclkid"));
	const hasFbclid = Boolean(landingParams?.has("fbclid"));
	const hasTtclid = Boolean(landingParams?.has("ttclid"));

	const isPaidMedium = PAID_MEDIUMS.has(utmMedium) || sourceType === "AD";

	const detailParts = [
		sourceRaw && sourceLower !== "an unknown source" ? sourceRaw : "",
		utmSource || utmMedium ? `utm:${utmSource || "-"}/${utmMedium || "-"}` : "",
		utmCampaign ? `campaign:${utmCampaign}` : "",
		referrerHost ? `ref:${referrerHost}` : "",
	].filter(Boolean);
	const detail = detailParts.join(" · ") || visit.sourceDescription || sourceType || "Direct";

	// 1. Google Ads
	const isGoogle =
		utmSource.includes("google") ||
		utmSource.includes("adwords") ||
		sourceLower.includes("google") ||
		referrerHost.includes("google.");
	if (hasGclid || (isGoogle && isPaidMedium)) {
		return { category: "Google Ads", detail };
	}

	// 2. Microsoft / Bing Ads
	const isBing =
		utmSource.includes("bing") ||
		utmSource.includes("microsoft") ||
		sourceLower.includes("bing") ||
		referrerHost.includes("bing.");
	if (hasMsclkid || (isBing && isPaidMedium)) {
		return { category: "Bing Ads", detail };
	}

	// 3. Meta Ads (Facebook / Instagram)
	const isMeta =
		utmSource === "fb" ||
		utmSource === "ig" ||
		utmSource.includes("facebook") ||
		utmSource.includes("instagram") ||
		utmSource.includes("meta") ||
		sourceLower.includes("facebook") ||
		sourceLower.includes("instagram");
	if ((hasFbclid && isPaidMedium) || (isMeta && isPaidMedium)) {
		return { category: "Meta Ads", detail };
	}

	// 4. TikTok Ads
	const isTikTok =
		utmSource.includes("tiktok") ||
		sourceLower.includes("tiktok") ||
		referrerHost.includes("tiktok.");
	if (hasTtclid || (isTikTok && isPaidMedium)) {
		return { category: "TikTok Ads", detail };
	}

	// 5. Other Paid Ads
	if (isPaidMedium) {
		return { category: "Other Paid Ads", detail };
	}

	// 6. Email / Newsletter
	if (
		sourceType === "EMAIL" ||
		sourceType === "NEWSLETTER" ||
		utmMedium.includes("email") ||
		utmMedium.includes("newsletter") ||
		utmMedium === "edm" ||
		utmSource.includes("klaviyo") ||
		utmSource.includes("mailchimp") ||
		utmSource.includes("newsletter")
	) {
		return { category: "Email / Newsletter", detail };
	}

	// 7. Organic Search
	const isSearchEngine = SEARCH_ENGINES.some(
		(engine) =>
			utmSource.includes(engine) ||
			sourceLower.includes(engine) ||
			referrerHost.includes(engine)
	);
	if (sourceType === "SEO" || utmMedium === "organic" || isSearchEngine) {
		return { category: "Organic Search", detail };
	}

	// 8. Organic Social
	const isSocial = SOCIAL_PLATFORMS.some(
		(platform) =>
			utmSource.includes(platform) ||
			sourceLower.includes(platform) ||
			referrerHost.includes(platform)
	);
	if (
		sourceType === "SOCIAL" ||
		sourceType === "POST" ||
		utmMedium === "social" ||
		hasFbclid ||
		isSocial
	) {
		return { category: "Organic Social", detail };
	}

	// 9. Referral / Affiliate
	if (
		sourceType === "AFFILIATE" ||
		sourceType === "LINK" ||
		utmMedium === "referral" ||
		utmMedium === "affiliate" ||
		Boolean(referrerHost)
	) {
		return { category: "Referral", detail };
	}

	// 10. Direct / Unknown
	return { category: "Direct / Unknown", detail };
}

/**
 * Converts local YYYY-MM-DD bounds with browser tzOffsetMinutes (from Date.getTimezoneOffset())
 * into UTC ISO strings for Shopify's `created_at` query filter.
 */
export function buildDateRangeIso(
	startDate: string,
	endDate: string,
	tzOffsetMinutes = 0
): { startIso: string; endIso: string } {
	const datePattern = /^\d{4}-\d{2}-\d{2}$/;
	if (!datePattern.test(startDate) || !datePattern.test(endDate)) {
		throw new Error("Start date and end date must be in YYYY-MM-DD format.");
	}

	const [sy, sm, sd] = startDate.split("-").map(Number);
	const [ey, em, ed] = endDate.split("-").map(Number);

	const safeOffset = Number.isFinite(tzOffsetMinutes) ? tzOffsetMinutes : 0;
	const startUtcMs = Date.UTC(sy, sm - 1, sd, 0, 0, 0, 0) + safeOffset * 60_000;
	const endUtcMs = Date.UTC(ey, em - 1, ed, 23, 59, 59, 999) + safeOffset * 60_000;

	if (startUtcMs > endUtcMs) {
		throw new Error("Start date must be on or before end date.");
	}

	return {
		startIso: new Date(startUtcMs).toISOString(),
		endIso: new Date(endUtcMs).toISOString(),
	};
}

export function sanitizeFinancialStatuses(rawStatuses: string[]): FinancialStatusValue[] {
	const unique: FinancialStatusValue[] = [];
	for (const raw of rawStatuses) {
		const cleaned = raw.trim().toLowerCase();
		if (VALID_FINANCIAL_STATUSES.has(cleaned) && !unique.includes(cleaned as FinancialStatusValue)) {
			unique.push(cleaned as FinancialStatusValue);
		}
	}
	return unique;
}

export function buildOrdersSearchQuery(params: {
	startDate: string;
	endDate: string;
	statuses: FinancialStatusValue[];
	tzOffsetMinutes?: number;
}): string {
	const { startIso, endIso } = buildDateRangeIso(
		params.startDate,
		params.endDate,
		params.tzOffsetMinutes
	);

	const parts: string[] = [
		`created_at:>=${startIso}`,
		`created_at:<=${endIso}`,
	];

	if (params.statuses.length > 0 && params.statuses.length < FINANCIAL_STATUS_OPTIONS.length) {
		if (params.statuses.length === 1) {
			parts.push(`financial_status:${params.statuses[0]}`);
		} else {
			const statusExpr = params.statuses.map((s) => `financial_status:${s}`).join(" OR ");
			parts.push(`(${statusExpr})`);
		}
	}

	return parts.join(" AND ");
}

const ORDER_SOURCE_REPORT_QUERY = `
query FetchOrderSourceReportPage($first: Int!, $after: String, $query: String!) {
	orders(first: $first, after: $after, query: $query, sortKey: CREATED_AT, reverse: true) {
		nodes {
			id
			name
			createdAt
			displayFinancialStatus
			taxesIncluded
			currentSubtotalPriceSet {
				shopMoney {
					amount
					currencyCode
				}
			}
			currentShippingPriceSet {
				shopMoney {
					amount
				}
			}
			currentTotalTaxSet {
				shopMoney {
					amount
				}
			}
			shippingLines(first: 3) {
				nodes {
					taxLines {
						rate
					}
				}
			}
			shippingAddress {
				city
				province
				provinceCode
				countryCodeV2
			}
			customerJourneySummary {
				firstVisit {
					source
					sourceType
					sourceDescription
					referrerUrl
					landingPage
					utmParameters {
						source
						medium
						campaign
						content
						term
					}
				}
			}
		}
		pageInfo {
			hasNextPage
			endCursor
		}
	}
}
`;

export async function fetchOrderSourceReportPage(
	env: AppBindings,
	params: {
		startDate: string;
		endDate: string;
		statuses: FinancialStatusValue[];
		tzOffsetMinutes?: number;
		cursor?: string | null;
		pageSize?: number;
	}
): Promise<OrderReportPageResponse> {
	if (params.statuses.length === 0) {
		throw new Error("Please select at least one payment status.");
	}

	const searchQuery = buildOrdersSearchQuery(params);
	const allowedSet = new Set<string>(params.statuses);

	const data = await shopifyGraphQL<{
		orders: {
			nodes: OrderReportGraphQLNode[];
			pageInfo: {
				hasNextPage: boolean;
				endCursor: string | null;
			};
		};
	}>(env, ORDER_SOURCE_REPORT_QUERY, {
		first: Math.min(Math.max(params.pageSize || 50, 1), 100),
		after: params.cursor || null,
		query: searchQuery,
	});

	let currencyCode = "AUD";
	const orders: OrderReportItem[] = [];

	for (const node of data.orders.nodes) {
		const statusLower = (node.displayFinancialStatus || "").trim().toLowerCase();
		// Defensive check to ensure exact financial_status match
		if (statusLower && !allowedSet.has(statusLower)) {
			continue;
		}

		const nodeCurrency = node.currentSubtotalPriceSet?.shopMoney?.currencyCode;
		if (nodeCurrency) {
			currencyCode = nodeCurrency;
		}

		const hasAddress = Boolean(node.shippingAddress);
		const sourceInfo = classifyFirstVisitSource(node.customerJourneySummary?.firstVisit);

		orders.push({
			id: node.id,
			name: node.name,
			createdAt: node.createdAt,
			financialStatus: statusLower || "unknown",
			netAmount: computeOrderNetSubtotalExTax(node),
			currencyCode: nodeCurrency || currencyCode,
			suburb: normalizeSuburb(node.shippingAddress?.city, hasAddress),
			state: normalizeState(
				node.shippingAddress?.provinceCode,
				node.shippingAddress?.province,
				hasAddress
			),
			source: sourceInfo.category,
			sourceDetail: sourceInfo.detail,
		});
	}

	return {
		orders,
		hasNextPage: data.orders.pageInfo.hasNextPage,
		endCursor: data.orders.pageInfo.endCursor,
		currencyCode,
		scannedCount: data.orders.nodes.length,
	};
}
