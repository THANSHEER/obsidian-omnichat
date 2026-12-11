import type { App } from "obsidian";
import { FileSystemAdapter } from "obsidian";
import type { DockSettings } from "../settings";

export interface McpServerSummary {
	name: string;
	transport: "stdio" | "http" | "sse";
	detail: string;
	source: "vault" | "settings";
}

interface NodeFs {
	existsSync: (path: string) => boolean;
	readFileSync: (path: string, encoding: string) => string;
	writeFileSync: (path: string, data: string, encoding: string) => void;
}

interface NodePath {
	join: (...parts: string[]) => string;
}

interface NodeOs {
	tmpdir: () => string;
}

function getNodeModule<T>(name: string): T | null {
	try {
		if (typeof window !== "undefined") {
			const win = window as unknown as { require?: (id: string) => unknown };
			if (typeof win.require === "function") {
				return win.require(name) as T;
			}
		}
	} catch {
		// Not in Electron Node environment
	}
	return null;
}

/** Parse an MCP servers JSON object (either `{ mcpServers: {...} }` or `{ serverName: {...} }`). */
export function parseMcpServersRecord(rawJson: string): Record<string, Record<string, unknown>> {
	if (!rawJson.trim()) return {};
	try {
		const parsed = JSON.parse(rawJson) as Record<string, unknown>;
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
		const root =
			parsed.mcpServers && typeof parsed.mcpServers === "object" && !Array.isArray(parsed.mcpServers)
				? (parsed.mcpServers as Record<string, unknown>)
				: parsed;

		const result: Record<string, Record<string, unknown>> = {};
		for (const [key, val] of Object.entries(root)) {
			if (val && typeof val === "object" && !Array.isArray(val)) {
				result[key] = val as Record<string, unknown>;
			}
		}
		return result;
	} catch {
		return {};
	}
}

/** Summarize configured MCP servers from vault `.mcp.json` and plugin settings. */
export function getConfiguredMcpServers(app: App, settings: DockSettings): McpServerSummary[] {
	const summaries: McpServerSummary[] = [];
	const fs = getNodeModule<NodeFs>("fs");
	const path = getNodeModule<NodePath>("path");

	const addEntries = (record: Record<string, Record<string, unknown>>, source: "vault" | "settings") => {
		for (const [name, cfg] of Object.entries(record)) {
			const url = typeof cfg.url === "string" ? cfg.url : "";
			const command = typeof cfg.command === "string" ? cfg.command : "";
			const transport: McpServerSummary["transport"] = url
				? (cfg.type === "sse" ? "sse" : "http")
				: "stdio";
			const args = Array.isArray(cfg.args) ? cfg.args.map(String).join(" ") : "";
			const detail = url || [command, args].filter(Boolean).join(" ") || "configured";
			const existingIdx = summaries.findIndex((s) => s.name === name);
			const item: McpServerSummary = { name, transport, detail, source };
			if (existingIdx >= 0) summaries[existingIdx] = item;
			else summaries.push(item);
		}
	};

	if (settings.mcpAutoDiscoverVault && fs && path && app.vault.adapter instanceof FileSystemAdapter) {
		const vaultMcpPath = path.join(app.vault.adapter.getBasePath(), ".mcp.json");
		try {
			if (fs.existsSync(vaultMcpPath)) {
				const raw = fs.readFileSync(vaultMcpPath, "utf8");
				addEntries(parseMcpServersRecord(raw), "vault");
			}
		} catch {
			// Ignore malformed or unreadable .mcp.json
		}
	}

	if (settings.mcpServersJson?.trim()) {
		addEntries(parseMcpServersRecord(settings.mcpServersJson), "settings");
	}

	return summaries;
}

/**
 * Resolve a filesystem path to an MCP config JSON file for CLI flags (`--mcp-config`),
 * merging vault `.mcp.json` and plugin settings if needed. Returns `null` if none configured.
 */
export function resolveMcpConfigPath(app: App, settings: DockSettings): string | null {
	const fs = getNodeModule<NodeFs>("fs");
	const path = getNodeModule<NodePath>("path");
	const os = getNodeModule<NodeOs>("os");
	if (!fs || !path) return null;

	let vaultServers: Record<string, Record<string, unknown>> = {};
	let vaultMcpPath = "";
	if (settings.mcpAutoDiscoverVault && app.vault.adapter instanceof FileSystemAdapter) {
		vaultMcpPath = path.join(app.vault.adapter.getBasePath(), ".mcp.json");
		try {
			if (fs.existsSync(vaultMcpPath)) {
				vaultServers = parseMcpServersRecord(fs.readFileSync(vaultMcpPath, "utf8"));
			}
		} catch {
			vaultServers = {};
		}
	}

	const settingsServers = parseMcpServersRecord(settings.mcpServersJson ?? "");
	const hasSettingsServers = Object.keys(settingsServers).length > 0;
	const hasVaultServers = Object.keys(vaultServers).length > 0;

	if (!hasSettingsServers && !hasVaultServers) return null;
	if (!hasSettingsServers && hasVaultServers && vaultMcpPath) {
		return vaultMcpPath;
	}

	if (!os) return vaultMcpPath || null;
	const merged = {
		mcpServers: {
			...vaultServers,
			...settingsServers,
		},
	};
	try {
		const tmpFile = path.join(os.tmpdir(), "omnichat-mcp-config.json");
		fs.writeFileSync(tmpFile, JSON.stringify(merged, null, 2), "utf8");
		return tmpFile;
	} catch {
		return vaultMcpPath || null;
	}
}
