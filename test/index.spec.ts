import {
	env,
	createExecutionContext,
	waitOnExecutionContext,
} from "cloudflare:test";
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import worker from "../src/index";
import { signSessionToken } from "../src/lib/auth";
import { encryptValue, hmacSha256Base64 } from "../src/lib/crypto";
import { ensureSchema, getRecentWebhookLogs, getSettings, setSettings } from "../src/lib/db";
import { APP_SECRET_KEYS, APP_SETTING_ID } from "../src/lib/shopify";
import {
	DISTANCE_SECRET_KEYS,
	DISTANCE_SETTING_ID,
	type DistanceExportPageResponse,
} from "../src/features/distance-calculation";
import {
	classifyFirstVisitSource,
	computeOrderNetSubtotalExTax,
	type OrderReportPageResponse,
} from "../src/features/order-source-report";
import {
	buildEditorColumns,
	type SaveEditorBatchResult,
} from "../src/features/product-variant-editor";
import type { AppBindings } from "../src/types";

const testEnv = env as AppBindings;

async function makeAdminCookie(email = "admin@example.com"): Promise<string> {
	const token = await signSessionToken(
		{
			email,
			name: "Test Admin",
			exp: Date.now() + 60 * 60 * 1000,
		},
		testEnv.SESSION_SECRET!
	);
	return `cht_session=${token}`;
}

async function callWorker(request: Request): Promise<Response> {
	const ctx = createExecutionContext();
	const response = await worker.fetch(request, testEnv, ctx);
	await waitOnExecutionContext(ctx);
	return response;
}

describe("CHT Shopify Apps Worker", () => {
	beforeAll(async () => {
		await ensureSchema(testEnv.DB);
	});

	afterEach(async () => {
		vi.restoreAllMocks();
		await testEnv.DB.batch([
			testEnv.DB.prepare("DELETE FROM settings"),
			testEnv.DB.prepare("DELETE FROM webhook_logs"),
		]);
	});

	it("redirects unauthenticated dashboard requests to /login and serves /health", async () => {
		const healthRes = await callWorker(new Request("https://app.example.com/health"));
		expect(healthRes.status).toBe(200);
		expect(await healthRes.json()).toEqual({ ok: true });

		const dashRes = await callWorker(new Request("https://app.example.com/"));
		expect(dashRes.status).toBe(302);
		expect(dashRes.headers.get("location")).toBe("/login?next=%2F");
	});

	it("renders dashboard grid for whitelisted Google user and blocks non-whitelisted users", async () => {
		const blockedCookie = await makeAdminCookie("stranger@example.com");
		const blockedRes = await callWorker(
			new Request("https://app.example.com/", {
				headers: { Cookie: blockedCookie },
			})
		);
		expect(blockedRes.status).toBe(302);
		expect(blockedRes.headers.get("location")).toContain("/login");

		const okCookie = await makeAdminCookie("admin@example.com");
		const okRes = await callWorker(
			new Request("https://app.example.com/", {
				headers: { Cookie: okCookie },
			})
		);
		expect(okRes.status).toBe(200);
		const html = await okRes.text();
		expect(html).toContain("App Settings");
		expect(html).toContain("Distance Calculation");
		expect(html).toContain("Order Source Report");
		expect(html).toContain("Product &amp; Variant Editor");
	});

	it("encrypts client_secret in D1 and preserves it when left blank on subsequent saves", async () => {
		const cookie = await makeAdminCookie();

		const form1 = new URLSearchParams({
			shop_domain: "https://my-test-shop.myshopify.com/",
			client_id: "client_123",
			client_secret: "shpss_super_secret",
		});
		const save1 = await callWorker(
			new Request("https://app.example.com/features/app-settings", {
				method: "POST",
				headers: {
					Cookie: cookie,
					"Content-Type": "application/x-www-form-urlencoded",
				},
				body: form1.toString(),
			})
		);
		expect(save1.status).toBe(302);

		// Raw D1 row should be encrypted with enc:v1:
		const rawSecret = await testEnv.DB.prepare(
			"SELECT value FROM settings WHERE setting_id = 'app' AND key = 'client_secret'"
		).first<{ value: string }>();
		expect(rawSecret?.value.startsWith("enc:v1:")).toBe(true);

		// Saving again with blank secret preserves previous secret
		const form2 = new URLSearchParams({
			shop_domain: "my-test-shop.myshopify.com",
			client_id: "client_456",
			client_secret: "",
		});
		await callWorker(
			new Request("https://app.example.com/features/app-settings", {
				method: "POST",
				headers: {
					Cookie: cookie,
					"Content-Type": "application/x-www-form-urlencoded",
				},
				body: form2.toString(),
			})
		);

		const decrypted = await getSettings(testEnv.DB, APP_SETTING_ID, testEnv.ENCRYPTION_KEY);
		expect(decrypted.shop_domain).toBe("my-test-shop.myshopify.com");
		expect(decrypted.client_id).toBe("client_456");
		expect(decrypted.client_secret).toBe("shpss_super_secret");
	});

	it("processes orders/paid webhook, caches 24h token, skips unchanged orders/updated, and recalculates when address changes", async () => {
		const clientSecret = "shpss_webhook_secret_key";
		await setSettings(
			testEnv.DB,
			APP_SETTING_ID,
			{
				shop_domain: "demo-store.myshopify.com",
				client_id: "demo_client_id",
				client_secret: clientSecret,
			},
			APP_SECRET_KEYS,
			testEnv.ENCRYPTION_KEY
		);
		await setSettings(
			testEnv.DB,
			DISTANCE_SETTING_ID,
			{
				enabled: "true",
				google_maps_api_key: "AIza_test_key",
				location_id: "11223344",
				metafield_namespace: "custom",
				metafield_key: "delivery_distance",
				metafield_raw: "custom.delivery_distance",
			},
			DISTANCE_SECRET_KEYS,
			testEnv.ENCRYPTION_KEY
		);

		// Reject invalid HMAC
		const badRes = await callWorker(
			new Request("https://app.example.com/webhooks/shopify/orders", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"x-shopify-topic": "orders/paid",
					"x-shopify-hmac-sha256": "invalid-hmac",
				},
				body: JSON.stringify({ id: 9001 }),
			})
		);
		expect(badRes.status).toBe(401);

		let tokenCalls = 0;
		let locationCalls = 0;
		let googleCalls = 0;
		const savedValues: string[] = [];

		vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
			const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

			if (url === "https://demo-store.myshopify.com/admin/oauth/access_token") {
				tokenCalls++;
				return Response.json({
					access_token: "shpca_24h_test_token",
					expires_in: 86399,
				});
			}

			if (url === "https://demo-store.myshopify.com/admin/api/2026-04/graphql.json") {
				const body = JSON.parse(String(init?.body || "{}")) as {
					query: string;
					variables?: {
						metafields?: Array<{
							type: string;
							namespace: string;
							key: string;
							value: string;
						}>;
					};
				};

				if (body.query.includes("GetLocationAddress")) {
					locationCalls++;
					return Response.json({
						data: {
							location: {
								id: "gid://shopify/Location/11223344",
								name: "Main Warehouse",
								address: {
									formatted: ["100 Warehouse Rd, Sydney NSW 2000, Australia"],
								},
							},
						},
					});
				}

				if (body.query.includes("metafieldsSet")) {
					const mf = body.variables!.metafields![0];
					expect(mf.type).toBe("single_line_text_field");
					expect(mf.namespace).toBe("custom");
					expect(mf.key).toBe("delivery_distance");
					savedValues.push(mf.value);
					return Response.json({
						data: {
							metafieldsSet: {
								metafields: [
									{
										id: "gid://shopify/Metafield/1",
										namespace: mf.namespace,
										key: mf.key,
										value: mf.value,
									},
								],
								userErrors: [],
							},
						},
					});
				}
			}

			if (url === "https://routes.googleapis.com/directions/v2:computeRoutes") {
				googleCalls++;
				const distance = googleCalls === 1 ? 15432.6 : 28900.2;
				return Response.json({
					routes: [{ distanceMeters: distance }],
				});
			}

			throw new Error(`Unexpected outbound fetch: ${url}`);
		});

		const paidPayload = JSON.stringify({
			id: 5550001,
			admin_graphql_api_id: "gid://shopify/Order/5550001",
			name: "#1001",
			financial_status: "paid",
			shipping_address: {
				address1: "1 Martin Pl",
				city: "Sydney",
				province_code: "NSW",
				zip: "2000",
				country: "Australia",
			},
		});
		const paidHmac = await hmacSha256Base64(paidPayload, clientSecret);

		const paidRes = await callWorker(
			new Request("https://app.example.com/webhooks/shopify/orders", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"x-shopify-topic": "orders/paid",
					"x-shopify-webhook-id": "wh_paid_1",
					"x-shopify-hmac-sha256": paidHmac,
				},
				body: paidPayload,
			})
		);
		expect(paidRes.status).toBe(200);
		expect(savedValues).toEqual(["15433"]);
		expect(tokenCalls).toBe(1);
		expect(locationCalls).toBe(1);
		expect(googleCalls).toBe(1);

		// Verify 24h token was cached in D1
		const cachedApp = await getSettings(testEnv.DB, APP_SETTING_ID, testEnv.ENCRYPTION_KEY);
		expect(cachedApp.access_token).toBe("shpca_24h_test_token");

		// 1) Duplicate webhook_id should NOT call Google or Shopify again
		await callWorker(
			new Request("https://app.example.com/webhooks/shopify/orders", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"x-shopify-topic": "orders/paid",
					"x-shopify-webhook-id": "wh_paid_1",
					"x-shopify-hmac-sha256": paidHmac,
				},
				body: paidPayload,
			})
		);
		expect(googleCalls).toBe(1);

		// 2) orders/updated with SAME shipping address (e.g. triggered by our metafield write) must NOT recalculate
		await callWorker(
			new Request("https://app.example.com/webhooks/shopify/orders", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"x-shopify-topic": "orders/updated",
					"x-shopify-webhook-id": "wh_upd_same_1",
					"x-shopify-hmac-sha256": paidHmac,
				},
				body: paidPayload,
			})
		);
		expect(googleCalls).toBe(1);

		// 3) orders/updated with UNPAID status must be ignored
		const unpaidPayload = JSON.stringify({
			id: 5550002,
			name: "#1002",
			financial_status: "pending",
			shipping_address: { address1: "99 George St", city: "Sydney", country: "Australia" },
		});
		const unpaidHmac = await hmacSha256Base64(unpaidPayload, clientSecret);
		await callWorker(
			new Request("https://app.example.com/webhooks/shopify/orders", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"x-shopify-topic": "orders/updated",
					"x-shopify-webhook-id": "wh_upd_unpaid_1",
					"x-shopify-hmac-sha256": unpaidHmac,
				},
				body: unpaidPayload,
			})
		);
		expect(googleCalls).toBe(1);

		// 4) orders/updated with CHANGED shipping address on paid order MUST recalculate (using cached token & warehouse!)
		const changedAddressPayload = JSON.stringify({
			id: 5550001,
			admin_graphql_api_id: "gid://shopify/Order/5550001",
			name: "#1001",
			financial_status: "paid",
			shipping_address: {
				address1: "500 Parramatta Rd",
				city: "Parramatta",
				province_code: "NSW",
				zip: "2150",
				country: "Australia",
			},
		});
		const changedHmac = await hmacSha256Base64(changedAddressPayload, clientSecret);
		await callWorker(
			new Request("https://app.example.com/webhooks/shopify/orders", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"x-shopify-topic": "orders/updated",
					"x-shopify-webhook-id": "wh_upd_changed_1",
					"x-shopify-hmac-sha256": changedHmac,
				},
				body: changedAddressPayload,
			})
		);

		expect(savedValues).toEqual(["15433", "28900"]);
		expect(tokenCalls).toBe(1); // Reused cached 24h token
		expect(locationCalls).toBe(1); // Reused cached warehouse address
		expect(googleCalls).toBe(2);

		// 5) Digital / local pickup order without shipping_address is skipped cleanly
		const noAddrPayload = JSON.stringify({
			id: 5550003,
			name: "#1003",
			financial_status: "paid",
			shipping_address: null,
		});
		const noAddrHmac = await hmacSha256Base64(noAddrPayload, clientSecret);
		await callWorker(
			new Request("https://app.example.com/webhooks/shopify/orders", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"x-shopify-topic": "orders/paid",
					"x-shopify-webhook-id": "wh_no_addr_1",
					"x-shopify-hmac-sha256": noAddrHmac,
				},
				body: noAddrPayload,
			})
		);
		expect(googleCalls).toBe(2);

		const logs = await getRecentWebhookLogs(testEnv.DB, DISTANCE_SETTING_ID, 10);
		expect(logs.length).toBe(3);
		expect(logs[0].status).toBe("skipped");
		expect(logs[1].distance_meters).toBe(28900);
		expect(logs[1].topic).toBe("orders/updated");
		expect(logs[2].distance_meters).toBe(15433);
		expect(logs[2].topic).toBe("orders/paid");
	});

	it("surfaces decryption mismatch warning with key fingerprint and supports SESSION_SECRET fallback", async () => {
		const cookie = await makeAdminCookie();

		// 1) Value encrypted with a completely different key should trigger clear UI warning
		const foreignCiphertext = await encryptValue("shpss_other_env", "completely-different-key");
		await testEnv.DB.prepare(
			"INSERT INTO settings (setting_id, key, value) VALUES ('app', 'client_secret', ?)"
		)
			.bind(foreignCiphertext)
			.run();

		const warnRes = await callWorker(
			new Request("https://app.example.com/features/app-settings", {
				headers: { Cookie: cookie },
			})
		);
		expect(warnRes.status).toBe(200);
		const warnHtml = await warnRes.text();
		expect(warnHtml).toContain("Decryption failed");
		expect(warnHtml).toContain("client_secret");

		// 2) Value encrypted with SESSION_SECRET should decrypt via fallback even when ENCRYPTION_KEY is set
		const sessionKeyCiphertext = await encryptValue("shpss_legacy_session", testEnv.SESSION_SECRET!);
		await testEnv.DB.prepare(
			"UPDATE settings SET value = ? WHERE setting_id = 'app' AND key = 'client_secret'"
		)
			.bind(sessionKeyCiphertext)
			.run();

		const okRes = await callWorker(
			new Request("https://app.example.com/features/app-settings", {
				headers: { Cookie: cookie },
			})
		);
		const okHtml = await okRes.text();
		expect(okHtml).not.toContain("Decryption failed");
		expect(okHtml).toContain("Saved (••••••••sion)");
	});

	it("calculates net ex-tax/ex-shipping amounts and classifies firstVisit sources accurately", () => {
		// Tax-exclusive store
		expect(
			computeOrderNetSubtotalExTax({
				id: "1",
				name: "#1",
				createdAt: "2026-11-01T00:00:00Z",
				taxesIncluded: false,
				currentSubtotalPriceSet: { shopMoney: { amount: "80.00", currencyCode: "USD" } },
				currentShippingPriceSet: { shopMoney: { amount: "10.00" } },
				currentTotalTaxSet: { shopMoney: { amount: "8.00" } },
			})
		).toBe(80);

		// Tax-inclusive AU GST (10%): $110 product incl GST + $11 shipping incl GST -> $100 net product
		expect(
			computeOrderNetSubtotalExTax({
				id: "2",
				name: "#2",
				createdAt: "2026-11-01T00:00:00Z",
				taxesIncluded: true,
				currentSubtotalPriceSet: { shopMoney: { amount: "110.00", currencyCode: "AUD" } },
				currentShippingPriceSet: { shopMoney: { amount: "11.00" } },
				currentTotalTaxSet: { shopMoney: { amount: "11.00" } },
				shippingLines: { nodes: [{ taxLines: [{ rate: 0.1 }] }] },
			})
		).toBe(100);

		// Partial refund on AU GST order: $55 product remaining + $11 shipping -> $50 net product
		expect(
			computeOrderNetSubtotalExTax({
				id: "3",
				name: "#3",
				createdAt: "2026-11-01T00:00:00Z",
				taxesIncluded: true,
				currentSubtotalPriceSet: { shopMoney: { amount: "55.00", currencyCode: "AUD" } },
				currentShippingPriceSet: { shopMoney: { amount: "11.00" } },
				currentTotalTaxSet: { shopMoney: { amount: "6.00" } },
				shippingLines: { nodes: [{ taxLines: [{ rate: 0.1 }] }] },
			})
		).toBe(50);

		expect(
			classifyFirstVisitSource({
				source: "Google",
				sourceType: "SEO",
				landingPage: "https://shop.example.com/products/widget?gclid=CjwKCAiA123",
			}).category
		).toBe("Google Ads");

		expect(
			classifyFirstVisitSource({
				source: "Google",
				sourceType: "SEO",
				referrerUrl: "https://www.google.com.au/",
			}).category
		).toBe("Organic Search");

		expect(
			classifyFirstVisitSource({
				source: "Facebook",
				sourceType: "AD",
				utmParameters: { source: "facebook", medium: "paid_social", campaign: "spring" },
			}).category
		).toBe("Meta Ads");

		expect(classifyFirstVisitSource(null).category).toBe("Direct / Unknown");
	});

	it("serves Order Source Report page and paginated API with auth protection", async () => {
		// Unauthenticated API returns 401 JSON
		const unauthApi = await callWorker(
			new Request(
				"https://app.example.com/api/order-source-report/page?start=2026-11-01&end=2026-11-30&statuses=paid"
			)
		);
		expect(unauthApi.status).toBe(401);

		await setSettings(
			testEnv.DB,
			APP_SETTING_ID,
			{
				shop_domain: "demo-store.myshopify.com",
				client_id: "demo_client_id",
				client_secret: "shpss_secret",
				access_token: "shpca_valid_token",
				access_token_expires_at: String(Date.now() + 3600_000),
			},
			APP_SECRET_KEYS,
			testEnv.ENCRYPTION_KEY
		);

		const cookie = await makeAdminCookie();
		const pageHtmlRes = await callWorker(
			new Request("https://app.example.com/features/order-source-report", {
				headers: { Cookie: cookie },
			})
		);
		expect(pageHtmlRes.status).toBe(200);
		const html = await pageHtmlRes.text();
		expect(html).toContain("Order Source Report");
		expect(html).toContain("chart.js");

		let capturedQuery = "";
		vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
			const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
			if (url === "https://demo-store.myshopify.com/admin/api/2026-04/graphql.json") {
				const body = JSON.parse(String(init?.body || "{}")) as {
					variables?: { query?: string };
				};
				capturedQuery = body.variables?.query || "";
				return Response.json({
					data: {
						orders: {
							nodes: [
								{
									id: "gid://shopify/Order/101",
									name: "#2001",
									createdAt: "2026-11-10T02:00:00Z",
									displayFinancialStatus: "PAID",
									taxesIncluded: true,
									currentSubtotalPriceSet: {
										shopMoney: { amount: "220.00", currencyCode: "AUD" },
									},
									currentShippingPriceSet: { shopMoney: { amount: "11.00" } },
									currentTotalTaxSet: { shopMoney: { amount: "21.00" } },
									shippingLines: { nodes: [{ taxLines: [{ rate: 0.1 }] }] },
									shippingAddress: {
										city: "north sydney",
										province: "New South Wales",
										provinceCode: "NSW",
										countryCodeV2: "AU",
									},
									customerJourneySummary: {
										firstVisit: {
											source: "Google",
											sourceType: "AD",
											landingPage: "https://demo-store.myshopify.com/?gclid=abc123",
											utmParameters: { source: "google", medium: "cpc", campaign: "brand" },
										},
									},
								},
								{
									id: "gid://shopify/Order/102",
									name: "#2002",
									createdAt: "2026-11-11T05:00:00Z",
									displayFinancialStatus: "PARTIALLY_REFUNDED",
									taxesIncluded: true,
									currentSubtotalPriceSet: {
										shopMoney: { amount: "55.00", currencyCode: "AUD" },
									},
									currentShippingPriceSet: { shopMoney: { amount: "0.00" } },
									currentTotalTaxSet: { shopMoney: { amount: "5.00" } },
									shippingLines: { nodes: [] },
									shippingAddress: null,
									customerJourneySummary: {
										firstVisit: null,
									},
								},
							],
							pageInfo: {
								hasNextPage: false,
								endCursor: null,
							},
						},
					},
				});
			}
			throw new Error(`Unexpected fetch: ${url}`);
		});

		const apiRes = await callWorker(
			new Request(
				"https://app.example.com/api/order-source-report/page?start=2026-11-01&end=2026-11-30&statuses=paid,partially_refunded&tzOffset=-660",
				{ headers: { Cookie: cookie } }
			)
		);
		expect(apiRes.status).toBe(200);
		expect(capturedQuery).toContain("(financial_status:paid OR financial_status:partially_refunded)");

		const data = (await apiRes.json()) as OrderReportPageResponse;
		expect(data.hasNextPage).toBe(false);
		expect(data.currencyCode).toBe("AUD");
		expect(data.orders).toHaveLength(2);
		expect(data.orders[0]).toMatchObject({
			name: "#2001",
			netAmount: 200,
			suburb: "North Sydney",
			state: "NSW",
			source: "Google Ads",
		});
		expect(data.orders[1]).toMatchObject({
			name: "#2002",
			netAmount: 50,
			suburb: "No Shipping Address",
			state: "No Shipping Address",
			source: "Direct / Unknown",
		});
	});

	it("exports distance orders page with configured metafield or fallback custom.shipping_distance", async () => {
		const unauthRes = await callWorker(
			new Request(
				"https://app.example.com/api/distance-calculation/export-page?start=2026-11-01&end=2026-11-30&statuses=paid"
			)
		);
		expect(unauthRes.status).toBe(401);

		await setSettings(
			testEnv.DB,
			APP_SETTING_ID,
			{
				shop_domain: "demo-store.myshopify.com",
				client_id: "demo_client_id",
				client_secret: "shpss_secret",
				access_token: "shpca_valid_token",
				access_token_expires_at: String(Date.now() + 3600_000),
			},
			APP_SECRET_KEYS,
			testEnv.ENCRYPTION_KEY
		);

		const cookie = await makeAdminCookie();
		const seenVariables: Array<{ mfNamespace?: string; mfKey?: string }> = [];

		vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
			const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
			if (url === "https://demo-store.myshopify.com/admin/api/2026-04/graphql.json") {
				const body = JSON.parse(String(init?.body || "{}")) as {
					variables?: { mfNamespace?: string; mfKey?: string };
				};
				seenVariables.push({
					mfNamespace: body.variables?.mfNamespace,
					mfKey: body.variables?.mfKey,
				});
				return Response.json({
					data: {
						orders: {
							nodes: [
								{
									id: "gid://shopify/Order/9000123",
									name: "#3001",
									createdAt: "2026-11-15T01:00:00Z",
									displayFinancialStatus: "PAID",
									taxesIncluded: true,
									currentSubtotalPriceSet: {
										shopMoney: { amount: "165.00", currencyCode: "AUD" },
									},
									currentShippingPriceSet: { shopMoney: { amount: "11.00" } },
									currentTotalTaxSet: { shopMoney: { amount: "16.00" } },
									shippingLines: { nodes: [{ taxLines: [{ rate: 0.1 }] }] },
									shippingAddress: {
										address1: "10 George St",
										city: "Sydney",
										provinceCode: "NSW",
										zip: "2000",
										country: "Australia",
									},
									metafield: { value: "12850" },
								},
							],
							pageInfo: { hasNextPage: false, endCursor: null },
						},
					},
				});
			}
			throw new Error(`Unexpected fetch: ${url}`);
		});

		// 1) Without configured distance metafield -> falls back to custom.shipping_distance
		const fallbackRes = await callWorker(
			new Request(
				"https://app.example.com/api/distance-calculation/export-page?start=2026-11-01&end=2026-11-30&statuses=paid,partially_refunded&tzOffset=-660",
				{ headers: { Cookie: cookie } }
			)
		);
		expect(fallbackRes.status).toBe(200);
		const fallbackData = (await fallbackRes.json()) as DistanceExportPageResponse;
		expect(fallbackData.metafieldTarget).toBe("custom.shipping_distance");
		expect(seenVariables[0]).toEqual({ mfNamespace: "custom", mfKey: "shipping_distance" });
		expect(fallbackData.orders).toEqual([
			{
				orderId: "9000123",
				orderName: "#3001",
				createdAt: "2026-11-15T01:00:00Z",
				financialStatus: "paid",
				netAmount: 150,
				currencyCode: "AUD",
				shippingAddress: "10 George St, Sydney, NSW, 2000, Australia",
				distanceValue: "12850",
			},
		]);

		// 2) With configured distance metafield -> queries configured namespace & key
		await setSettings(
			testEnv.DB,
			DISTANCE_SETTING_ID,
			{
				metafield_namespace: "logistics",
				metafield_key: "road_distance_m",
			},
			DISTANCE_SECRET_KEYS,
			testEnv.ENCRYPTION_KEY
		);
		const configuredRes = await callWorker(
			new Request(
				"https://app.example.com/api/distance-calculation/export-page?start=2026-11-01&end=2026-11-30&statuses=paid",
				{ headers: { Cookie: cookie } }
			)
		);
		expect(configuredRes.status).toBe(200);
		const configuredData = (await configuredRes.json()) as DistanceExportPageResponse;
		expect(configuredData.metafieldTarget).toBe("logistics.road_distance_m");
		expect(seenVariables[1]).toEqual({ mfNamespace: "logistics", mfKey: "road_distance_m" });
	});

	it("merges shared Product & Variant metafield columns and enforces strict ownership guard on save", async () => {
		// 1) Pure column merging logic
		const merged = buildEditorColumns(
			[
				{
					id: "p1",
					name: "Material",
					namespace: "custom",
					key: "material",
					fullKey: "custom.material",
					type: "single_line_text_field",
					ownerType: "PRODUCT",
				},
				{
					id: "p2",
					name: "Colour",
					namespace: "custom",
					key: "colour",
					fullKey: "custom.colour",
					type: "color",
					ownerType: "PRODUCT",
				},
			],
			[
				{
					id: "v1",
					name: "Material",
					namespace: "custom",
					key: "material",
					fullKey: "custom.material",
					type: "single_line_text_field",
					ownerType: "PRODUCTVARIANT",
				},
				{
					id: "v2",
					name: "Warehouse Bin",
					namespace: "custom",
					key: "bin",
					fullKey: "custom.bin",
					type: "single_line_text_field",
					ownerType: "PRODUCTVARIANT",
				},
			],
			["custom.material", "custom.colour"],
			["custom.material", "custom.bin"]
		);
		expect(merged).toHaveLength(3);
		expect(merged[0]).toMatchObject({ fullKey: "custom.material", hasProduct: true, hasVariant: true });
		expect(merged[1]).toMatchObject({ fullKey: "custom.colour", hasProduct: true, hasVariant: false });
		expect(merged[2]).toMatchObject({ fullKey: "custom.bin", hasProduct: false, hasVariant: true });

		// 2) Full API flow: definitions filtering, selection persistence, products/variants fetch, and save-batch guard
		await setSettings(
			testEnv.DB,
			APP_SETTING_ID,
			{
				shop_domain: "demo-store.myshopify.com",
				client_id: "demo_client_id",
				client_secret: "shpss_secret",
				access_token: "shpca_valid_token",
				access_token_expires_at: String(Date.now() + 3600_000),
			},
			APP_SECRET_KEYS,
			testEnv.ENCRYPTION_KEY
		);

		const cookie = await makeAdminCookie();
		let capturedVariantBulkVars: Record<string, unknown> | null = null;
		let capturedMetafieldSets: Array<Record<string, unknown>> = [];
		let capturedMetafieldDeletes: Array<Record<string, unknown>> = [];

		vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
			const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
			if (url !== "https://demo-store.myshopify.com/admin/api/2026-04/graphql.json") {
				throw new Error(`Unexpected fetch: ${url}`);
			}
			const body = JSON.parse(String(init?.body || "{}")) as {
				query: string;
				variables?: Record<string, unknown>;
			};

			if (body.query.includes("GetMetafieldDefinitions")) {
				const ownerType = body.variables?.ownerType;
				if (ownerType === "PRODUCT") {
					return Response.json({
						data: {
							metafieldDefinitions: {
								nodes: [
									{
										id: "gid://shopify/MetafieldDefinition/1",
										name: "Colour",
										namespace: "custom",
										key: "colour",
										type: { name: "color" },
									},
									{
										id: "gid://shopify/MetafieldDefinition/2",
										name: "Gallery",
										namespace: "custom",
										key: "gallery",
										type: { name: "list.file_reference" },
									},
								],
								pageInfo: { hasNextPage: false, endCursor: null },
							},
						},
					});
				}
				return Response.json({
					data: {
						metafieldDefinitions: {
							nodes: [
								{
									id: "gid://shopify/MetafieldDefinition/3",
									name: "Bin Code",
									namespace: "custom",
									key: "bin",
									type: { name: "single_line_text_field" },
								},
							],
							pageInfo: { hasNextPage: false, endCursor: null },
						},
					},
				});
			}

			if (body.query.includes("BulkUpdateVariantsPriceSku")) {
				capturedVariantBulkVars = body.variables || null;
				return Response.json({
					data: {
						productVariantsBulkUpdate: {
							productVariants: [{ id: "gid://shopify/ProductVariant/10", price: "29.95", sku: "NEW-SKU" }],
							userErrors: [],
						},
					},
				});
			}

			if (body.query.includes("BulkSetEditorMetafields")) {
				capturedMetafieldSets = (body.variables?.metafields as Array<Record<string, unknown>>) || [];
				return Response.json({
					data: {
						metafieldsSet: {
							metafields: capturedMetafieldSets.map((m, idx) => ({
								id: `gid://shopify/Metafield/${idx + 1}`,
								namespace: m.namespace,
								key: m.key,
								value: m.value,
							})),
							userErrors: [],
						},
					},
				});
			}

			if (body.query.includes("BulkDeleteEditorMetafields")) {
				capturedMetafieldDeletes = (body.variables?.metafields as Array<Record<string, unknown>>) || [];
				return Response.json({
					data: {
						metafieldsDelete: {
							deletedMetafields: capturedMetafieldDeletes,
							userErrors: [],
						},
					},
				});
			}

			throw new Error(`Unexpected GraphQL query: ${body.query}`);
		});

		// Save selection & fetch definitions
		const selRes = await callWorker(
			new Request("https://app.example.com/api/product-variant-editor/selection", {
				method: "POST",
				headers: { Cookie: cookie, "Content-Type": "application/json" },
				body: JSON.stringify({
					productKeys: ["custom.colour"],
					variantKeys: ["custom.bin"],
				}),
			})
		);
		expect(selRes.status).toBe(200);

		const defsRes = await callWorker(
			new Request("https://app.example.com/api/product-variant-editor/definitions", {
				headers: { Cookie: cookie },
			})
		);
		expect(defsRes.status).toBe(200);
		const defsData = (await defsRes.json()) as {
			productDefs: Array<{ fullKey: string }>;
			variantDefs: Array<{ fullKey: string }>;
			skippedProductCount: number;
			selectedProductKeys: string[];
			selectedVariantKeys: string[];
		};
		expect(defsData.productDefs.map((d) => d.fullKey)).toEqual(["custom.colour"]);
		expect(defsData.skippedProductCount).toBe(1); // list.file_reference filtered out
		expect(defsData.variantDefs.map((d) => d.fullKey)).toEqual(["custom.bin"]);
		expect(defsData.selectedProductKeys).toEqual(["custom.colour"]);
		expect(defsData.selectedVariantKeys).toEqual(["custom.bin"]);

		// Save batch: includes valid variant price/SKU, valid product colour, valid variant delete,
		// AND a DISALLOWED attempt to write product-only `custom.colour` onto a Variant!
		const saveRes = await callWorker(
			new Request("https://app.example.com/api/product-variant-editor/save-batch", {
				method: "POST",
				headers: { Cookie: cookie, "Content-Type": "application/json" },
				body: JSON.stringify({
					variantUpdates: [
						{
							productId: "gid://shopify/Product/1",
							variantId: "gid://shopify/ProductVariant/10",
							price: "29.95",
							sku: "NEW-SKU",
						},
					],
					metafieldSets: [
						{
							ownerId: "gid://shopify/Product/1",
							ownerType: "PRODUCT",
							namespace: "custom",
							key: "colour",
							value: "#ff0000",
						},
						{
							// Disallowed! Variant does NOT own custom.colour
							ownerId: "gid://shopify/ProductVariant/10",
							ownerType: "PRODUCTVARIANT",
							namespace: "custom",
							key: "colour",
							value: "#00ff00",
						},
					],
					metafieldDeletes: [
						{
							ownerId: "gid://shopify/ProductVariant/10",
							ownerType: "PRODUCTVARIANT",
							namespace: "custom",
							key: "bin",
						},
					],
				}),
			})
		);
		expect(saveRes.status).toBe(200);
		const saveResult = (await saveRes.json()) as SaveEditorBatchResult;
		expect(saveResult.errors).toEqual([]);
		expect(saveResult.savedVariantCount).toBe(1);
		expect(saveResult.savedMetafieldCount).toBe(1);
		expect(saveResult.deletedMetafieldCount).toBe(1);
		expect(saveResult.ignoredDisallowedCount).toBe(1);

		expect(capturedVariantBulkVars).toEqual({
			productId: "gid://shopify/Product/1",
			variants: [
				{
					id: "gid://shopify/ProductVariant/10",
					price: "29.95",
					inventoryItem: { sku: "NEW-SKU" },
				},
			],
		});
		expect(capturedMetafieldSets).toEqual([
			{
				ownerId: "gid://shopify/Product/1",
				namespace: "custom",
				key: "colour",
				type: "color",
				value: "#ff0000",
			},
		]);
		expect(capturedMetafieldDeletes).toEqual([
			{
				ownerId: "gid://shopify/ProductVariant/10",
				namespace: "custom",
				key: "bin",
			},
		]);
	});
});
