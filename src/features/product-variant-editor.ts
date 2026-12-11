import { getSettings, setSettings } from "../lib/db";
import { shopifyGraphQL } from "../lib/shopify";
import type { AppBindings } from "../types";

export const EDITOR_SETTING_ID = "product_variant_editor";

export const SUPPORTED_EDITOR_METAFIELD_TYPES = new Set<string>([
	"single_line_text_field",
	"multi_line_text_field",
	"number_integer",
	"number_decimal",
	"boolean",
	"date",
	"date_time",
	"color",
	"url",
]);

export type EditorOwnerType = "PRODUCT" | "PRODUCTVARIANT";

export interface MetafieldDefInfo {
	id: string;
	name: string;
	namespace: string;
	key: string;
	fullKey: string;
	type: string;
	ownerType: EditorOwnerType;
}

export interface EditorColumnSchema {
	fullKey: string;
	namespace: string;
	key: string;
	label: string;
	hasProduct: boolean;
	hasVariant: boolean;
	productType?: string;
	variantType?: string;
}

export interface EditorSelectionSettings {
	productKeys: string[];
	variantKeys: string[];
}

export interface EditorProductRow {
	id: string;
	title: string;
	handle: string;
	status: string;
	metafields: Record<string, string>;
}

export interface EditorVariantRow {
	id: string;
	productId: string;
	title: string;
	sku: string;
	price: string;
	position: number;
	metafields: Record<string, string>;
}

export interface VariantBaseUpdateInput {
	productId: string;
	variantId: string;
	price?: string;
	sku?: string;
}

export interface MetafieldSetChangeInput {
	ownerId: string;
	ownerType: EditorOwnerType;
	namespace: string;
	key: string;
	value: string;
}

export interface MetafieldDeleteChangeInput {
	ownerId: string;
	ownerType: EditorOwnerType;
	namespace: string;
	key: string;
}

export interface SaveEditorBatchPayload {
	variantUpdates?: VariantBaseUpdateInput[];
	metafieldSets?: MetafieldSetChangeInput[];
	metafieldDeletes?: MetafieldDeleteChangeInput[];
}

export interface SaveEditorBatchResult {
	savedVariantCount: number;
	savedMetafieldCount: number;
	deletedMetafieldCount: number;
	ignoredDisallowedCount: number;
	errors: Array<{ target: string; message: string }>;
}

function parseJsonStringArray(raw?: string): string[] {
	if (!raw) return [];
	try {
		const parsed = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		return parsed
			.map((v) => String(v || "").trim())
			.filter((v) => v.includes("."));
	} catch {
		return [];
	}
}

export function splitFullMetafieldKey(fullKey: string): { namespace: string; key: string } | null {
	const trimmed = fullKey.trim();
	const dotIdx = trimmed.indexOf(".");
	if (dotIdx <= 0 || dotIdx === trimmed.length - 1) {
		return null;
	}
	return {
		namespace: trimmed.slice(0, dotIdx).trim(),
		key: trimmed.slice(dotIdx + 1).trim(),
	};
}

export async function getEditorSelectionSettings(
	env: AppBindings
): Promise<EditorSelectionSettings> {
	const data = await getSettings(env.DB, EDITOR_SETTING_ID);
	return {
		productKeys: parseJsonStringArray(data.selected_product_metafields),
		variantKeys: parseJsonStringArray(data.selected_variant_metafields),
	};
}

export async function saveEditorSelectionSettings(
	env: AppBindings,
	productKeys: string[],
	variantKeys: string[]
): Promise<EditorSelectionSettings> {
	const cleanProduct = Array.from(
		new Set(productKeys.map((k) => k.trim()).filter((k) => splitFullMetafieldKey(k) !== null))
	);
	const cleanVariant = Array.from(
		new Set(variantKeys.map((k) => k.trim()).filter((k) => splitFullMetafieldKey(k) !== null))
	);
	await setSettings(env.DB, EDITOR_SETTING_ID, {
		selected_product_metafields: JSON.stringify(cleanProduct),
		selected_variant_metafields: JSON.stringify(cleanVariant),
	});
	return { productKeys: cleanProduct, variantKeys: cleanVariant };
}

const METAFIELD_DEFS_QUERY = `
query GetMetafieldDefinitions($ownerType: MetafieldOwnerType!, $after: String) {
	metafieldDefinitions(ownerType: $ownerType, first: 100, after: $after) {
		nodes {
			id
			name
			namespace
			key
			type {
				name
			}
		}
		pageInfo {
			hasNextPage
			endCursor
		}
	}
}
`;

async function fetchDefinitionsForOwner(
	env: AppBindings,
	ownerType: EditorOwnerType
): Promise<{ supported: MetafieldDefInfo[]; skippedCount: number }> {
	const supported: MetafieldDefInfo[] = [];
	let skippedCount = 0;
	let cursor: string | null = null;
	let guard = 0;

	while (guard < 10) {
		guard += 1;
		const data: {
			metafieldDefinitions: {
				nodes: Array<{
					id: string;
					name: string;
					namespace: string;
					key: string;
					type: { name: string };
				}>;
				pageInfo: { hasNextPage: boolean; endCursor: string | null };
			};
		} = await shopifyGraphQL(env, METAFIELD_DEFS_QUERY, {
			ownerType,
			after: cursor,
		});

		for (const node of data.metafieldDefinitions.nodes) {
			const typeName = node.type?.name || "";
			if (!SUPPORTED_EDITOR_METAFIELD_TYPES.has(typeName)) {
				skippedCount += 1;
				continue;
			}
			supported.push({
				id: node.id,
				name: node.name || `${node.namespace}.${node.key}`,
				namespace: node.namespace,
				key: node.key,
				fullKey: `${node.namespace}.${node.key}`,
				type: typeName,
				ownerType,
			});
		}

		if (!data.metafieldDefinitions.pageInfo.hasNextPage || !data.metafieldDefinitions.pageInfo.endCursor) {
			break;
		}
		cursor = data.metafieldDefinitions.pageInfo.endCursor;
	}

	supported.sort((a, b) => a.name.localeCompare(b.name) || a.fullKey.localeCompare(b.fullKey));
	return { supported, skippedCount };
}

export async function fetchEditableMetafieldDefinitions(env: AppBindings): Promise<{
	productDefs: MetafieldDefInfo[];
	variantDefs: MetafieldDefInfo[];
	skippedProductCount: number;
	skippedVariantCount: number;
}> {
	const [prodRes, varRes] = await Promise.all([
		fetchDefinitionsForOwner(env, "PRODUCT"),
		fetchDefinitionsForOwner(env, "PRODUCTVARIANT"),
	]);
	return {
		productDefs: prodRes.supported,
		variantDefs: varRes.supported,
		skippedProductCount: prodRes.skippedCount,
		skippedVariantCount: varRes.skippedCount,
	};
}

/**
 * Merges selected Product & Variant metafields into unified table columns:
 * - Shared namespace.key (selected for both) -> 1 column (hasProduct: true, hasVariant: true)
 * - Product-only -> 1 column (hasProduct: true, hasVariant: false)
 * - Variant-only -> 1 column (hasProduct: false, hasVariant: true)
 */
export function buildEditorColumns(
	productDefs: MetafieldDefInfo[],
	variantDefs: MetafieldDefInfo[],
	selectedProductKeys: string[],
	selectedVariantKeys: string[]
): EditorColumnSchema[] {
	const prodMap = new Map(productDefs.map((d) => [d.fullKey, d]));
	const varMap = new Map(variantDefs.map((d) => [d.fullKey, d]));

	const selectedProdSet = new Set(selectedProductKeys.filter((k) => prodMap.has(k)));
	const selectedVarSet = new Set(selectedVariantKeys.filter((k) => varMap.has(k)));

	const orderedKeys: string[] = [];
	for (const k of selectedProductKeys) {
		if (selectedProdSet.has(k) && !orderedKeys.includes(k)) {
			orderedKeys.push(k);
		}
	}
	for (const k of selectedVariantKeys) {
		if (selectedVarSet.has(k) && !orderedKeys.includes(k)) {
			orderedKeys.push(k);
		}
	}

	return orderedKeys.map((fullKey) => {
		const pDef = selectedProdSet.has(fullKey) ? prodMap.get(fullKey) : undefined;
		const vDef = selectedVarSet.has(fullKey) ? varMap.get(fullKey) : undefined;
		const ref = pDef || vDef!;
		return {
			fullKey,
			namespace: ref.namespace,
			key: ref.key,
			label: pDef?.name || vDef?.name || fullKey,
			hasProduct: Boolean(pDef),
			hasVariant: Boolean(vDef),
			productType: pDef?.type,
			variantType: vDef?.type,
		};
	});
}

function buildAliasedMetafieldSelections(keys: string[]): {
	varDecls: string;
	fieldSelections: string;
	variables: Record<string, string>;
	keyEntries: Array<{ alias: string; fullKey: string }>;
} {
	const varDecls: string[] = [];
	const fieldSelections: string[] = [];
	const variables: Record<string, string> = {};
	const keyEntries: Array<{ alias: string; fullKey: string }> = [];

	keys.forEach((rawKey, idx) => {
		const parsed = splitFullMetafieldKey(rawKey);
		if (!parsed) return;
		const alias = `mf_${idx}`;
		const nsVar = `mfNs${idx}`;
		const keyVar = `mfKey${idx}`;
		varDecls.push(`$${nsVar}: String!, $${keyVar}: String!`);
		fieldSelections.push(`${alias}: metafield(namespace: $${nsVar}, key: $${keyVar}) { value }`);
		variables[nsVar] = parsed.namespace;
		variables[keyVar] = parsed.key;
		keyEntries.push({ alias, fullKey: `${parsed.namespace}.${parsed.key}` });
	});

	return {
		varDecls: varDecls.length > 0 ? `, ${varDecls.join(", ")}` : "",
		fieldSelections: fieldSelections.join("\n\t\t\t"),
		variables,
		keyEntries,
	};
}

export async function fetchEditorProductsPage(
	env: AppBindings,
	selectedProductKeys: string[],
	cursor?: string | null
): Promise<{
	products: EditorProductRow[];
	hasNextPage: boolean;
	endCursor: string | null;
}> {
	const uniqueKeys = Array.from(
		new Set(selectedProductKeys.map((k) => k.trim()).filter((k) => splitFullMetafieldKey(k) !== null))
	);
	const { varDecls, fieldSelections, variables, keyEntries } =
		buildAliasedMetafieldSelections(uniqueKeys);

	// Keep Shopify GraphQL query cost comfortably below 1000 points
	const perNodeCost = 2 + keyEntries.length;
	const first = Math.max(10, Math.min(100, Math.floor(700 / perNodeCost)));

	const query = `
query FetchEditorProductsPage($first: Int!, $after: String${varDecls}) {
	products(first: $first, after: $after, sortKey: TITLE) {
		nodes {
			id
			title
			handle
			status
			${fieldSelections}
		}
		pageInfo {
			hasNextPage
			endCursor
		}
	}
}
`;

	const data = await shopifyGraphQL<{
		products: {
			nodes: Array<Record<string, unknown>>;
			pageInfo: { hasNextPage: boolean; endCursor: string | null };
		};
	}>(env, query, {
		first,
		after: cursor || null,
		...variables,
	});

	const products: EditorProductRow[] = data.products.nodes.map((node) => {
		const metafields: Record<string, string> = {};
		for (const entry of keyEntries) {
			const mfObj = node[entry.alias] as { value?: string | null } | null | undefined;
			metafields[entry.fullKey] = mfObj?.value ?? "";
		}
		return {
			id: String(node.id || ""),
			title: String(node.title || ""),
			handle: String(node.handle || ""),
			status: String(node.status || "ACTIVE").toUpperCase(),
			metafields,
		};
	});

	return {
		products,
		hasNextPage: data.products.pageInfo.hasNextPage,
		endCursor: data.products.pageInfo.endCursor,
	};
}

export async function fetchEditorVariantsPage(
	env: AppBindings,
	selectedVariantKeys: string[],
	cursor?: string | null
): Promise<{
	variants: EditorVariantRow[];
	hasNextPage: boolean;
	endCursor: string | null;
}> {
	const uniqueKeys = Array.from(
		new Set(selectedVariantKeys.map((k) => k.trim()).filter((k) => splitFullMetafieldKey(k) !== null))
	);
	const { varDecls, fieldSelections, variables, keyEntries } =
		buildAliasedMetafieldSelections(uniqueKeys);

	const perNodeCost = 3 + keyEntries.length;
	const first = Math.max(10, Math.min(100, Math.floor(700 / perNodeCost)));

	const query = `
query FetchEditorVariantsPage($first: Int!, $after: String${varDecls}) {
	productVariants(first: $first, after: $after) {
		nodes {
			id
			title
			sku
			price
			position
			product {
				id
			}
			${fieldSelections}
		}
		pageInfo {
			hasNextPage
			endCursor
		}
	}
}
`;

	const data = await shopifyGraphQL<{
		productVariants: {
			nodes: Array<Record<string, unknown>>;
			pageInfo: { hasNextPage: boolean; endCursor: string | null };
		};
	}>(env, query, {
		first,
		after: cursor || null,
		...variables,
	});

	const variants: EditorVariantRow[] = data.productVariants.nodes.map((node) => {
		const metafields: Record<string, string> = {};
		for (const entry of keyEntries) {
			const mfObj = node[entry.alias] as { value?: string | null } | null | undefined;
			metafields[entry.fullKey] = mfObj?.value ?? "";
		}
		const productObj = node.product as { id?: string } | null | undefined;
		return {
			id: String(node.id || ""),
			productId: String(productObj?.id || ""),
			title: String(node.title || "Default Title"),
			sku: node.sku !== null && node.sku !== undefined ? String(node.sku) : "",
			price: node.price !== null && node.price !== undefined ? String(node.price) : "",
			position: typeof node.position === "number" ? node.position : 0,
			metafields,
		};
	});

	return {
		variants,
		hasNextPage: data.productVariants.pageInfo.hasNextPage,
		endCursor: data.productVariants.pageInfo.endCursor,
	};
}

const BULK_UPDATE_VARIANTS_MUTATION = `
mutation BulkUpdateVariantsPriceSku($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
	productVariantsBulkUpdate(productId: $productId, variants: $variants) {
		productVariants {
			id
			price
			sku
		}
		userErrors {
			field
			message
		}
	}
}
`;

const BULK_SET_METAFIELDS_MUTATION = `
mutation BulkSetEditorMetafields($metafields: [MetafieldsSetInput!]!) {
	metafieldsSet(metafields: $metafields) {
		metafields {
			id
			namespace
			key
			value
		}
		userErrors {
			field
			message
			code
		}
	}
}
`;

const BULK_DELETE_METAFIELDS_MUTATION = `
mutation BulkDeleteEditorMetafields($metafields: [MetafieldIdentifierInput!]!) {
	metafieldsDelete(metafields: $metafields) {
		deletedMetafields {
			ownerId
			namespace
			key
		}
		userErrors {
			field
			message
		}
	}
}
`;

function matchesOwnerIdPrefix(ownerId: string, ownerType: EditorOwnerType): boolean {
	if (ownerType === "PRODUCT") {
		return ownerId.startsWith("gid://shopify/Product/");
	}
	return ownerId.startsWith("gid://shopify/ProductVariant/");
}

export async function saveEditorBatch(
	env: AppBindings,
	payload: SaveEditorBatchPayload
): Promise<SaveEditorBatchResult> {
	const result: SaveEditorBatchResult = {
		savedVariantCount: 0,
		savedMetafieldCount: 0,
		deletedMetafieldCount: 0,
		ignoredDisallowedCount: 0,
		errors: [],
	};

	const variantUpdates = Array.isArray(payload.variantUpdates) ? payload.variantUpdates : [];
	const metafieldSets = Array.isArray(payload.metafieldSets) ? payload.metafieldSets : [];
	const metafieldDeletes = Array.isArray(payload.metafieldDeletes) ? payload.metafieldDeletes : [];

	// 1. Save Variant Price / SKU updates grouped by productId
	if (variantUpdates.length > 0) {
		const grouped = new Map<string, VariantBaseUpdateInput[]>();
		for (const item of variantUpdates) {
			if (!item.productId || !item.variantId) continue;
			if (item.price === undefined && item.sku === undefined) continue;
			const list = grouped.get(item.productId) || [];
			list.push(item);
			grouped.set(item.productId, list);
		}

		for (const [productId, items] of grouped.entries()) {
			const variantInputs = items.map((item) => {
				const vInput: Record<string, unknown> = { id: item.variantId };
				if (item.price !== undefined) {
					vInput.price = item.price.trim();
				}
				if (item.sku !== undefined) {
					vInput.inventoryItem = { sku: item.sku };
				}
				return vInput;
			});

			try {
				const res = await shopifyGraphQL<{
					productVariantsBulkUpdate: {
						productVariants: Array<{ id: string }>;
						userErrors: Array<{ field?: string[]; message: string }>;
					};
				}>(env, BULK_UPDATE_VARIANTS_MUTATION, {
					productId,
					variants: variantInputs,
				});

				const errs = res.productVariantsBulkUpdate.userErrors || [];
				if (errs.length > 0) {
					for (const e of errs) {
						result.errors.push({
							target: productId,
							message: e.message,
						});
					}
				} else {
					result.savedVariantCount += items.length;
				}
			} catch (err) {
				result.errors.push({
					target: productId,
					message: err instanceof Error ? err.message : String(err),
				});
			}
		}
	}

	// 2. Validate metafield ownership against live Shopify metafieldDefinitions (strict backend guard)
	if (metafieldSets.length > 0 || metafieldDeletes.length > 0) {
		const { productDefs, variantDefs } = await fetchEditableMetafieldDefinitions(env);
		const prodDefMap = new Map(productDefs.map((d) => [d.fullKey, d]));
		const varDefMap = new Map(variantDefs.map((d) => [d.fullKey, d]));

		// Filter & build valid metafieldsSet inputs (max 25 per call)
		const validSets: Array<{
			ownerId: string;
			namespace: string;
			key: string;
			type: string;
			value: string;
		}> = [];

		for (const item of metafieldSets) {
			const fullKey = `${item.namespace}.${item.key}`;
			if (!matchesOwnerIdPrefix(item.ownerId, item.ownerType)) {
				result.ignoredDisallowedCount += 1;
				continue;
			}
			const def = item.ownerType === "PRODUCT" ? prodDefMap.get(fullKey) : varDefMap.get(fullKey);
			if (!def) {
				// Disallowed: record does not own this metafield definition -> silently ignore, never save
				result.ignoredDisallowedCount += 1;
				continue;
			}
			validSets.push({
				ownerId: item.ownerId,
				namespace: def.namespace,
				key: def.key,
				type: def.type,
				value: item.value,
			});
		}

		for (let i = 0; i < validSets.length; i += 25) {
			const chunk = validSets.slice(i, i + 25);
			try {
				const res = await shopifyGraphQL<{
					metafieldsSet: {
						metafields: Array<{ id: string }>;
						userErrors: Array<{ field?: string[]; message: string }>;
					};
				}>(env, BULK_SET_METAFIELDS_MUTATION, { metafields: chunk });

				const errs = res.metafieldsSet.userErrors || [];
				if (errs.length > 0) {
					for (const e of errs) {
						result.errors.push({
							target: (e.field || []).join(".") || "metafieldsSet",
							message: e.message,
						});
					}
				} else {
					result.savedMetafieldCount += chunk.length;
				}
			} catch (err) {
				result.errors.push({
					target: "metafieldsSet",
					message: err instanceof Error ? err.message : String(err),
				});
			}
		}

		// Filter & build valid metafieldsDelete inputs
		const validDeletes: Array<{ ownerId: string; namespace: string; key: string }> = [];
		for (const item of metafieldDeletes) {
			const fullKey = `${item.namespace}.${item.key}`;
			if (!matchesOwnerIdPrefix(item.ownerId, item.ownerType)) {
				result.ignoredDisallowedCount += 1;
				continue;
			}
			const def = item.ownerType === "PRODUCT" ? prodDefMap.get(fullKey) : varDefMap.get(fullKey);
			if (!def) {
				result.ignoredDisallowedCount += 1;
				continue;
			}
			validDeletes.push({
				ownerId: item.ownerId,
				namespace: def.namespace,
				key: def.key,
			});
		}

		for (let i = 0; i < validDeletes.length; i += 50) {
			const chunk = validDeletes.slice(i, i + 50);
			try {
				const res = await shopifyGraphQL<{
					metafieldsDelete: {
						deletedMetafields: Array<{ ownerId: string } | null>;
						userErrors: Array<{ field?: string[]; message: string }>;
					};
				}>(env, BULK_DELETE_METAFIELDS_MUTATION, { metafields: chunk });

				const errs = res.metafieldsDelete.userErrors || [];
				if (errs.length > 0) {
					for (const e of errs) {
						result.errors.push({
							target: (e.field || []).join(".") || "metafieldsDelete",
							message: e.message,
						});
					}
				} else {
					result.deletedMetafieldCount += chunk.length;
				}
			} catch (err) {
				result.errors.push({
					target: "metafieldsDelete",
					message: err instanceof Error ? err.message : String(err),
				});
			}
		}
	}

	return result;
}
