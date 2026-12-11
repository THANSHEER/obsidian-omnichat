import { Modal, Notice, Setting, setIcon } from "obsidian";
import type AIChatPlugin from "../main";
import { getConfiguredMcpServers } from "../services/McpConfigService";

/** Modal to inspect and manage Model Context Protocol (MCP) servers for CLI agents. */
export class McpServersModal extends Modal {
	private plugin: AIChatPlugin;
	private onUpdated?: () => void;

	constructor(plugin: AIChatPlugin, onUpdated?: () => void) {
		super(plugin.app);
		this.plugin = plugin;
		this.onUpdated = onUpdated;
	}

	onOpen(): void {
		this.render();
	}

	private render(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("agent-mcp-modal");

		contentEl.createEl("h2", { text: "MCP servers" });
		contentEl.createEl("p", {
			cls: "setting-item-description",
			text: "Model Context Protocol servers discovered from vault .mcp.json and OmniChat settings.",
		});

		const servers = getConfiguredMcpServers(this.app, this.plugin.settings);
		const listEl = contentEl.createDiv({ cls: "agent-mcp-list" });

		if (servers.length === 0) {
			listEl.createDiv({
				cls: "agent-mcp-empty",
				text: "No MCP servers configured yet. Add a .mcp.json file to your vault root or paste JSON below.",
			});
		} else {
			for (const srv of servers) {
				const row = listEl.createDiv({ cls: "agent-mcp-row" });
				const iconEl = row.createSpan({ cls: "agent-mcp-row-icon" });
				setIcon(iconEl, "plug");

				const info = row.createDiv({ cls: "agent-mcp-row-info" });
				const titleRow = info.createDiv({ cls: "agent-mcp-row-title" });
				titleRow.createSpan({ text: srv.name });
				titleRow.createSpan({ cls: "agent-mcp-badge", text: srv.transport });
				titleRow.createSpan({ cls: "agent-mcp-source", text: srv.source });
				info.createDiv({ cls: "agent-mcp-row-detail", text: srv.detail });
			}
		}

		new Setting(contentEl)
			.setName("Auto-discover vault MCP config")
			.setDesc("Automatically load .mcp.json from the vault root.")
			.addToggle((tog) =>
				tog.setValue(this.plugin.settings.mcpAutoDiscoverVault).onChange(async (v) => {
					this.plugin.settings.mcpAutoDiscoverVault = v;
					await this.plugin.saveSettings();
					this.onUpdated?.();
					this.render();
				}),
			);

		let jsonDraft = this.plugin.settings.mcpServersJson;
		new Setting(contentEl)
			.setName("Additional MCP servers JSON")
			.setDesc("Optional JSON mapping server names to command, args, or URL configs.")
			.addTextArea((txt) => {
				txt.setPlaceholder('{\n  "obsidian": { "command": "npx", "args": ["-y", "mcp-obsidian"] }\n}');
				txt.setValue(jsonDraft);
				txt.inputEl.rows = 5;
				txt.onChange((v) => {
					jsonDraft = v;
				});
			});

		const footer = contentEl.createDiv({ cls: "agent-mcp-footer" });
		const saveBtn = footer.createEl("button", { cls: "mod-cta", text: "Save MCP config" });
		saveBtn.addEventListener("click", () => {
			void (async () => {
				if (jsonDraft.trim()) {
					try {
						JSON.parse(jsonDraft);
					} catch {
						new Notice("Invalid JSON in MCP servers configuration.");
						return;
					}
				}
				this.plugin.settings.mcpServersJson = jsonDraft.trim();
				await this.plugin.saveSettings();
				this.onUpdated?.();
				new Notice("MCP configuration saved.");
				this.close();
			})();
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
