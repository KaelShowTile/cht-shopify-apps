import type { FeatureDefinition } from "../types";

export const FEATURES: FeatureDefinition[] = [
	{
		id: "app",
		title: "App Settings",
		subtitle: "Core Connection",
		description:
			"Configure Shopify Store Domain, Dev Dashboard Client ID & Client Secret, and manage 24h Admin API access tokens.",
		href: "/features/app-settings",
		icon: "settings",
		accent: "#2563eb",
	},
	{
		id: "distance_calculation",
		title: "Distance Calculation",
		subtitle: "Order Logistics",
		description:
			"Automatically calculate driving distance (in meters) from warehouse to shipping address when orders are paid or addresses change.",
		href: "/features/distance-calculation",
		icon: "route",
		accent: "#059669",
	},
	{
		id: "order_source_report",
		title: "Order Source Report",
		subtitle: "Sales Analytics",
		description:
			"Analyze orders by date range and payment status with pie charts for delivery region (Suburb / State) and customer first-visit source.",
		href: "/features/order-source-report",
		icon: "pie",
		accent: "#7c3aed",
	},
	{
		id: "product_variant_editor",
		title: "Product & Variant Editor",
		subtitle: "Bulk Metafields",
		description:
			"Select product and variant metafields to bulk edit alongside SKU and price in a unified product-variant table.",
		href: "/features/product-variant-editor",
		icon: "table",
		accent: "#d97706",
	},
];
