import {
	Component,
	MarkdownRenderer,
	MarkdownView,
	Menu,
	Notice,
	setIcon,
	TFile,
	TFolder,
} from "obsidian";
import type AIChatPlugin from "../main";
import {
	AGENT_ENGINES,
	type AgentAttachment,
	type AgentEngineKey,
	type AgentMessage,
	type AgentWorkflowMode,
} from "../types/agent";
import {
	detectCli,
	executeCliPrompt,
	getCliWorkingDirectory,
	resolveCliEngineBinary,
	type CliExecutionHandle,
	type CliToolEvent,
} from "../services/AgentCliService";
import { fetchOllamaModels, streamAnthropic, streamOllama, streamOpenAI } from "../services/AgentApiService";
import { ChatHistoryService } from "../services/ChatHistoryService";
import { VaultQueryService } from "../services/VaultQueryService";
import { getConfiguredMcpServers } from "../services/McpConfigService";
import { ContextSearchModal } from "../modals/ContextSearchModal";
import { FolderPickerModal } from "../modals/FolderPickerModal";
import { McpServersModal } from "../modals/McpServersModal";
import { computeWordDiff, extractEditDiffFromTool } from "../utils/wordDiff";
import { t } from "../i18n";

interface MentionCandidate {
	kind: "vault" | "file" | "folder" | "command";
	label: string;
	sublabel: string;
	value: string;
	file?: TFile;
	folder?: TFolder;
}

const SLASH_COMMANDS: readonly { cmd: string; desc: string }[] = [
	{ cmd: "/agent", desc: "Switch to Agent mode (full vault read/write/bash)" },
	{ cmd: "/plan", desc: "Switch to Plan mode (propose plan before editing)" },
	{ cmd: "/ask", desc: "Switch to Ask mode (read-only Q&A)" },
	{ cmd: "/vault", desc: "Toggle Ask Vault automatic note search" },
	{ cmd: "/new", desc: "Start a new conversation" },
	{ cmd: "/clear", desc: "Clear current conversation messages" },
	{ cmd: "/compact", desc: "Summarize conversation context to save tokens" },
	{ cmd: "/mcp", desc: "Show configured MCP servers" },
	{ cmd: "/zen", desc: "Toggle distraction-free Zen Mode" },
];

function formatRelativeTime(timestamp: number): string {
	const diff = Date.now() - timestamp;
	const sec = Math.floor(diff / 1000);
	if (sec < 60) return "Just now";
	const min = Math.floor(sec / 60);
	if (min < 60) return `${min}m ago`;
	const hrs = Math.floor(min / 60);
	if (hrs < 24) return `${hrs}h ago`;
	const days = Math.floor(hrs / 24);
	if (days === 1) return "Yesterday";
	if (days < 7) return `${days}d ago`;
	return new Date(timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function formatToolSummaryLabel(name: string, inputJson?: string): string {
	if (!inputJson) return name;
	try {
		const obj = JSON.parse(inputJson) as Record<string, unknown>;
		const filePath =
			(typeof obj.file_path === "string" && obj.file_path) ||
			(typeof obj.path === "string" && obj.path) ||
			(typeof obj.target_file === "string" && obj.target_file);
		if (filePath) {
			const shortPath = filePath.split(/[/\\]/).slice(-2).join("/");
			return `${name}: ${shortPath}`;
		}
		if (typeof obj.command === "string" && obj.command) {
			const cmd = obj.command.trim().split("\n")[0] ?? "";
			return `${name}: ${cmd.length > 44 ? `${cmd.slice(0, 44)}…` : cmd}`;
		}
		if (typeof obj.pattern === "string" && obj.pattern) {
			return `${name}: ${obj.pattern}`;
		}
	} catch {
		// Fallback to raw name
	}
	return name;
}

export class AgentChatUI {
	container: HTMLElement;
	plugin: AIChatPlugin;
	private component: Component;

	// ── State ─────────────────────────────────────────────────
	private messages: AgentMessage[] = [];
	private activeEngine: AgentEngineKey;
	private workflowMode: AgentWorkflowMode;
	private activeSessionId: string | null = null;
	private isGenerating = false;
	private isAskVaultActive = false;
	private isZenMode = false;
	private includeActiveNote = true;
	private cliSessionId: string | undefined;
	private cliHandle: CliExecutionHandle | null = null;
	private abortController: AbortController | null = null;
	private ollamaModels: string[] = [];
	private selectedModel = "";
	private historyFilterQuery = "";
	private generationStartedAt = 0;
	private generationTimerId: number | null = null;
	private attachments: AgentAttachment[] = [];

	// Mention / Slash popover state
	private popoverCandidates: MentionCandidate[] = [];
	private popoverSelectedIdx = 0;
	private popoverTriggerRange: { start: number; end: number; mode: "@" | "/" } | null = null;

	// ── DOM Refs ──────────────────────────────────────────────
	private sessionTitleEl!: HTMLElement;
	private statusDotEl!: HTMLElement;
	private statusLabelEl!: HTMLElement;
	private zenBtnEl!: HTMLButtonElement;
	private historyDrawerEl: HTMLElement | null = null;
	private historyListContainerEl: HTMLElement | null = null;
	private scrollAreaEl!: HTMLElement;
	private chatLogEl!: HTMLElement;

	// Composer DOM Refs
	private composerWrapEl!: HTMLElement;
	private popoverEl!: HTMLElement;
	private chipsRowEl!: HTMLElement;
	private inputEl!: HTMLTextAreaElement;
	private modeSelectEl!: HTMLSelectElement;
	private engineSelectEl!: HTMLSelectElement;
	private modelSelectEl!: HTMLSelectElement;
	private askVaultBtnEl!: HTMLButtonElement;
	private cliPermBtnEl!: HTMLButtonElement;
	private mcpBtnEl!: HTMLButtonElement;
	private sendBtnEl!: HTMLButtonElement;
	private hiddenImageInputEl!: HTMLInputElement;

	constructor(parent: HTMLElement, plugin: AIChatPlugin) {
		this.container = parent.createDiv({ cls: "agent-chat-container" });
		this.plugin = plugin;
		this.component = new Component();
		this.component.load();
		this.activeEngine = this.plugin.settings.agentEngine || "claude-cli";
		this.workflowMode = this.plugin.settings.agentWorkflowMode || "agent";
		this.selectedModel = this.plugin.settings.agentModelOverrides?.[this.activeEngine] || "";

		if (!this.plugin.chatHistory) {
			this.plugin.chatHistory = new ChatHistoryService(this.plugin);
		}

		this.render();
		this.component.registerEvent(
			this.plugin.app.workspace.on("active-leaf-change", () => {
				this.renderAttachmentChips();
			}),
		);
		void this.initSession();
		void this.initEngineStatus();
	}

	public destroy(): void {
		if (this.generationTimerId !== null) {
			window.clearInterval(this.generationTimerId);
			this.generationTimerId = null;
		}
		this.stopGeneration();
		this.component.unload();
		this.container.empty();
	}

	public setEngine(engineKey: AgentEngineKey): void {
		this.activeEngine = engineKey;
		this.plugin.settings.agentEngine = engineKey;
		this.selectedModel = this.plugin.settings.agentModelOverrides?.[engineKey] || "";
		if (this.activeSessionId) {
			this.plugin.chatHistory.updateSessionMessages(this.activeSessionId, this.messages, engineKey);
		}
		this.updateEngineUI();
	}

	public getEngine(): AgentEngineKey {
		return this.activeEngine;
	}

	public reload(): void {
		this.activeEngine = this.plugin.settings.agentEngine || "claude-cli";
		this.workflowMode = this.plugin.settings.agentWorkflowMode || "agent";
		this.selectedModel = this.plugin.settings.agentModelOverrides?.[this.activeEngine] || "";
		this.updateEngineUI();
	}

	public toggleZenMode(forced?: boolean): void {
		this.isZenMode = forced !== undefined ? forced : !this.isZenMode;
		this.container.toggleClass("is-zen-mode", this.isZenMode);
		if (this.zenBtnEl) {
			this.zenBtnEl.empty();
			setIcon(this.zenBtnEl, this.isZenMode ? "minimize-2" : "maximize-2");
			this.zenBtnEl.title = this.isZenMode ? "Exit Zen mode" : "Enter Zen mode";
			this.zenBtnEl.toggleClass("is-active", this.isZenMode);
		}
	}

	private async initSession(): Promise<void> {
		await this.plugin.chatHistory.loadStore();
		let session = this.plugin.chatHistory.getActiveSession();
		if (!session) {
			session = this.plugin.chatHistory.createSession(this.activeEngine, "New Chat");
		}
		this.activeSessionId = session.id;
		this.activeEngine = session.engine;
		this.cliSessionId = session.cliSessionId;
		if (session.mode) this.workflowMode = session.mode;
		this.messages = [...session.messages];
		this.updateSessionTitleDisplay();
		this.updateEngineUI();
		this.renderMessages();
		this.renderAttachmentChips();
	}

	private render(): void {
		this.container.empty();

		// ── Minimal Top Session Bar ────────────────────────────
		const sessionBar = this.container.createDiv({ cls: "agent-session-bar" });

		const titleWrap = sessionBar.createDiv({ cls: "agent-session-title-wrap" });
		this.statusDotEl = titleWrap.createSpan({ cls: "agent-status-dot is-idle" });
		this.statusDotEl.title = "Agent status";

		this.sessionTitleEl = titleWrap.createSpan({ cls: "agent-session-title", text: t("agent.newChat") });
		this.sessionTitleEl.addEventListener("click", () => this.renameCurrentSession());

		this.statusLabelEl = titleWrap.createSpan({ cls: "agent-header-status-pill" });

		const navRight = sessionBar.createDiv({ cls: "agent-session-nav-right" });

		const newChatBtn = navRight.createEl("button", {
			cls: "agent-session-btn",
			attr: { "aria-label": "New chat" },
		});
		setIcon(newChatBtn, "plus");
		newChatBtn.title = "New chat";
		newChatBtn.addEventListener("click", () => this.startNewChat());

		const historyBtn = navRight.createEl("button", {
			cls: "agent-session-btn",
			attr: { "aria-label": "Chat history" },
		});
		setIcon(historyBtn, "history");
		historyBtn.title = "Chat history";
		historyBtn.addEventListener("click", () => this.toggleHistoryDrawer());

		const exportBtn = navRight.createEl("button", {
			cls: "agent-session-btn",
			attr: { "aria-label": "Save chat to note" },
		});
		setIcon(exportBtn, "save");
		exportBtn.title = "Save conversation to note";
		exportBtn.addEventListener("click", () => void this.exportChatToNote());

		this.zenBtnEl = navRight.createEl("button", {
			cls: "agent-session-btn",
			attr: { "aria-label": "Toggle Zen mode" },
		});
		setIcon(this.zenBtnEl, "maximize-2");
		this.zenBtnEl.title = "Enter Zen mode";
		this.zenBtnEl.addEventListener("click", () => this.toggleZenMode());

		// ── Scroll Area & Chat Log ─────────────────────────────
		this.scrollAreaEl = this.container.createDiv({ cls: "agent-scroll-area" });
		this.chatLogEl = this.scrollAreaEl.createDiv({ cls: "agent-chat-log" });
		this.renderWelcomeCard();

		// ── Bottom Copilot-Style Composer ──────────────────────
		this.composerWrapEl = this.container.createDiv({ cls: "agent-composer-wrap" });

		this.popoverEl = this.composerWrapEl.createDiv({ cls: "agent-mention-popover" });
		this.popoverEl.hide();

		const composerCard = this.composerWrapEl.createDiv({ cls: "agent-composer-card" });

		this.chipsRowEl = composerCard.createDiv({ cls: "agent-composer-chips" });
		this.chipsRowEl.hide();

		this.inputEl = composerCard.createEl("textarea", { cls: "agent-composer-input" });
		this.inputEl.rows = 1;
		this.updatePlaceholder();

		this.hiddenImageInputEl = composerCard.createEl("input", {
			type: "file",
			cls: "agent-hidden-file-input",
			attr: { accept: "image/*", multiple: "true" },
		});
		this.hiddenImageInputEl.addEventListener("change", () => {
			const files = this.hiddenImageInputEl.files;
			if (files) void this.handleImageFiles(files);
			this.hiddenImageInputEl.value = "";
		});

		// Single compact bottom control bar inside the composer card
		const toolbar = composerCard.createDiv({ cls: "agent-composer-toolbar" });
		const toolbarLeft = toolbar.createDiv({ cls: "agent-composer-toolbar-left" });

		const attachBtn = toolbarLeft.createEl("button", {
			cls: "agent-toolbar-icon-btn",
			attr: { "aria-label": "Attach context" },
		});
		setIcon(attachBtn, "plus");
		attachBtn.title = "Attach note, folder, or image (@)";
		attachBtn.addEventListener("click", (e) => this.openAttachMenu(e));

		this.modeSelectEl = toolbarLeft.createEl("select", {
			cls: "agent-pill-select agent-mode-select",
			attr: { "aria-label": "Workflow mode" },
		});
		const modeOptions: { value: AgentWorkflowMode; label: string }[] = [
			{ value: "agent", label: "Agent" },
			{ value: "plan", label: "Plan" },
			{ value: "ask", label: "Ask" },
		];
		for (const opt of modeOptions) {
			const el = this.modeSelectEl.createEl("option", { value: opt.value, text: opt.label });
			if (opt.value === this.workflowMode) el.selected = true;
		}
		this.modeSelectEl.title = "Workflow mode: Agent (full vault), plan (plan first), ask (read-only)";
		this.modeSelectEl.addEventListener("change", () => {
			this.setWorkflowMode(this.modeSelectEl.value as AgentWorkflowMode);
		});

		this.engineSelectEl = toolbarLeft.createEl("select", {
			cls: "agent-pill-select agent-engine-select",
			attr: { "aria-label": "Select agent engine" },
		});
		for (const eng of AGENT_ENGINES) {
			const el = this.engineSelectEl.createEl("option", { value: eng.key, text: eng.label });
			if (eng.key === this.activeEngine) el.selected = true;
		}
		this.engineSelectEl.title = "Switch CLI harness or AI provider";
		this.engineSelectEl.addEventListener("change", () => {
			this.setEngine(this.engineSelectEl.value as AgentEngineKey);
			void this.plugin.saveSettings();
		});

		this.modelSelectEl = toolbarLeft.createEl("select", {
			cls: "agent-pill-select agent-model-select",
			attr: { "aria-label": "Select model" },
		});
		this.modelSelectEl.title = "Select model";
		this.modelSelectEl.addEventListener("change", () => {
			this.selectedModel = this.modelSelectEl.value;
			this.plugin.settings.agentModelOverrides = {
				...this.plugin.settings.agentModelOverrides,
				[this.activeEngine]: this.selectedModel,
			};
			void this.plugin.saveSettings();
		});

		this.askVaultBtnEl = toolbarLeft.createEl("button", {
			cls: `agent-toolbar-icon-btn ${this.isAskVaultActive ? "is-active" : ""}`,
			attr: { "aria-label": "Toggle ask vault" },
		});
		setIcon(this.askVaultBtnEl, "book-open");
		this.askVaultBtnEl.title = "Toggle ask vault: automatically search notes for context";
		this.askVaultBtnEl.addEventListener("click", () => this.toggleAskVault());

		this.cliPermBtnEl = toolbarLeft.createEl("button", {
			cls: "agent-toolbar-icon-btn",
			attr: { "aria-label": "Toggle auto-approve permissions" },
		});
		this.cliPermBtnEl.addEventListener("click", () => {
			this.plugin.settings.dangerouslySkipPermissions = !this.plugin.settings.dangerouslySkipPermissions;
			void this.plugin.saveSettings();
			this.updateInlineControls();
			new Notice(
				this.plugin.settings.dangerouslySkipPermissions
					? t("agent.notice.permAutoApprove")
					: t("agent.notice.permSafe"),
			);
		});

		this.mcpBtnEl = toolbarLeft.createEl("button", {
			cls: "agent-toolbar-mcp-btn",
			attr: { "aria-label": "MCP servers" },
		});
		this.mcpBtnEl.addEventListener("click", () => this.showMcpNotice());

		const toolbarRight = toolbar.createDiv({ cls: "agent-composer-toolbar-right" });
		this.sendBtnEl = toolbarRight.createEl("button", {
			cls: "agent-send-btn",
			attr: { "aria-label": "Send prompt" },
		});
		this.sendBtnEl.disabled = true;
		setIcon(this.sendBtnEl, "arrow-up");

		this.updateInlineControls();
		this.setupListeners();
	}

	private setupListeners(): void {
		this.inputEl.addEventListener("input", () => {
			this.inputEl.style.removeProperty("height");
			this.inputEl.setCssProps({ height: `${Math.min(this.inputEl.scrollHeight, 140)}px` });
			this.sendBtnEl.disabled =
				this.inputEl.value.trim() === "" && this.attachments.length === 0 && !this.isGenerating;
			this.checkAutocompleteTrigger();
		});

		this.inputEl.addEventListener("keydown", (e: KeyboardEvent) => {
			if (!this.popoverEl.hidden && this.popoverCandidates.length > 0) {
				if (e.key === "ArrowDown") {
					e.preventDefault();
					this.popoverSelectedIdx = (this.popoverSelectedIdx + 1) % this.popoverCandidates.length;
					this.renderPopover();
					return;
				}
				if (e.key === "ArrowUp") {
					e.preventDefault();
					this.popoverSelectedIdx =
						(this.popoverSelectedIdx - 1 + this.popoverCandidates.length) % this.popoverCandidates.length;
					this.renderPopover();
					return;
				}
				if (e.key === "Enter" || e.key === "Tab") {
					e.preventDefault();
					const chosen = this.popoverCandidates[this.popoverSelectedIdx];
					if (chosen) void this.applyPopoverSelection(chosen);
					return;
				}
				if (e.key === "Escape") {
					e.preventDefault();
					this.closePopover();
					return;
				}
			}

			if (e.key === "Enter" && !e.shiftKey) {
				e.preventDefault();
				void this.handleSend();
			} else if (e.key === "Escape") {
				if (this.isGenerating) {
					e.preventDefault();
					this.stopGeneration();
				} else if (this.isZenMode) {
					e.preventDefault();
					this.toggleZenMode(false);
				}
			}
		});

		this.inputEl.addEventListener("paste", (e: ClipboardEvent) => {
			const items = e.clipboardData?.items;
			if (!items) return;
			const imageFiles: File[] = [];
			for (let i = 0; i < items.length; i++) {
				const item = items[i];
				if (item && item.kind === "file" && item.type.startsWith("image/")) {
					const file = item.getAsFile();
					if (file) imageFiles.push(file);
				}
			}
			if (imageFiles.length > 0) {
				e.preventDefault();
				void this.handleImageFiles(imageFiles);
			}
		});

		this.composerWrapEl.addEventListener("dragover", (e: DragEvent) => {
			e.preventDefault();
			this.composerWrapEl.addClass("is-dragover");
		});
		this.composerWrapEl.addEventListener("dragleave", () => {
			this.composerWrapEl.removeClass("is-dragover");
		});
		this.composerWrapEl.addEventListener("drop", (e: DragEvent) => {
			e.preventDefault();
			this.composerWrapEl.removeClass("is-dragover");
			const files = e.dataTransfer?.files;
			if (files && files.length > 0) {
				const imgs = Array.from(files).filter((f) => f.type.startsWith("image/"));
				if (imgs.length > 0) void this.handleImageFiles(imgs);
			}
		});

		this.sendBtnEl.addEventListener("click", () => {
			if (this.isGenerating) {
				this.stopGeneration();
			} else {
				void this.handleSend();
			}
		});
	}

	// ── Autocomplete (@ Mentions & / Slash Commands) ──────────

	private checkAutocompleteTrigger(): void {
		const cursor = this.inputEl.selectionStart ?? this.inputEl.value.length;
		const before = this.inputEl.value.slice(0, cursor);

		// Slash command at start of input
		if (before.startsWith("/") && !before.includes(" ") && !before.includes("\n")) {
			const q = before.slice(1).toLowerCase();
			this.popoverCandidates = SLASH_COMMANDS
				.filter((s) => s.cmd.slice(1).includes(q) || s.desc.toLowerCase().includes(q))
				.map((s) => ({
					kind: "command" as const,
					label: s.cmd,
					sublabel: s.desc,
					value: s.cmd,
				}));
			this.popoverTriggerRange = { start: 0, end: cursor, mode: "/" };
			this.popoverSelectedIdx = 0;
			this.renderPopover();
			return;
		}

		// @ mention anywhere after start or whitespace
		const match = /(?:^|\s)@([^\s]*)$/.exec(before);
		if (match) {
			const query = (match[1] ?? "").toLowerCase();
			const atStart = cursor - (match[1]?.length ?? 0) - 1;
			const candidates: MentionCandidate[] = [];

			if ("vault".includes(query)) {
				candidates.push({
					kind: "vault",
					label: "@vault",
					sublabel: "Search entire vault notes for context",
					value: "@vault",
				});
			}

			const allFiles = this.plugin.app.vault.getFiles();
			for (const file of allFiles) {
				if (
					file.basename.toLowerCase().includes(query) ||
					file.path.toLowerCase().includes(query)
				) {
					candidates.push({
						kind: "file",
						label: file.basename,
						sublabel: file.path,
						value: file.path,
						file,
					});
					if (candidates.length >= 10) break;
				}
			}

			if (candidates.length < 12) {
				const loaded = this.plugin.app.vault.getAllLoadedFiles();
				for (const item of loaded) {
					if (item instanceof TFolder && item.path !== "/" && item.path.toLowerCase().includes(query)) {
						candidates.push({
							kind: "folder",
							label: item.name || item.path,
							sublabel: `${item.path}/`,
							value: item.path,
							folder: item,
						});
						if (candidates.length >= 14) break;
					}
				}
			}

			this.popoverCandidates = candidates;
			this.popoverTriggerRange = { start: atStart, end: cursor, mode: "@" };
			this.popoverSelectedIdx = 0;
			this.renderPopover();
			return;
		}

		this.closePopover();
	}

	private renderPopover(): void {
		if (this.popoverCandidates.length === 0) {
			this.closePopover();
			return;
		}
		this.popoverEl.empty();
		this.popoverEl.show();

		this.popoverCandidates.forEach((cand, idx) => {
			const row = this.popoverEl.createDiv({
				cls: `agent-mention-item ${idx === this.popoverSelectedIdx ? "is-selected" : ""}`,
			});
			const iconEl = row.createSpan({ cls: "agent-mention-icon" });
			setIcon(
				iconEl,
				cand.kind === "command"
					? "terminal"
					: cand.kind === "vault"
						? "book-open"
						: cand.kind === "folder"
							? "folder"
							: "file-text",
			);
			const textWrap = row.createDiv({ cls: "agent-mention-text" });
			textWrap.createSpan({ cls: "agent-mention-label", text: cand.label });
			textWrap.createSpan({ cls: "agent-mention-sub", text: cand.sublabel });

			row.addEventListener("mousedown", (e) => {
				e.preventDefault();
				void this.applyPopoverSelection(cand);
			});
		});
	}

	private async applyPopoverSelection(cand: MentionCandidate): Promise<void> {
		const range = this.popoverTriggerRange;
		this.closePopover();
		if (!range) return;

		if (cand.kind === "command") {
			this.inputEl.value = "";
			this.inputEl.dispatchEvent(new Event("input"));
			this.executeSlashCommand(cand.value);
			return;
		}

		const val = this.inputEl.value;
		const before = val.slice(0, range.start);
		const after = val.slice(range.end);

		if (cand.kind === "vault") {
			this.toggleAskVault(true);
			this.inputEl.value = `${before}${after}`.trimStart();
		} else if (cand.kind === "file" && cand.file) {
			try {
				const content = await this.plugin.app.vault.read(cand.file);
				this.addAttachment({
					id: `file-${cand.file.path}`,
					kind: "file",
					name: cand.file.basename,
					path: cand.file.path,
					content,
				});
			} catch (err) {
				new Notice(t("agent.notice.readNoteFailed", { name: cand.file.basename, error: String(err) }));
			}
			this.inputEl.value = `${before}@${cand.file.path} ${after}`;
		} else if (cand.kind === "folder" && cand.folder) {
			const childFiles = cand.folder.children.filter((c): c is TFile => c instanceof TFile).slice(0, 8);
			const summaries: string[] = [];
			for (const cf of childFiles) {
				try {
					const txt = await this.plugin.app.vault.read(cf);
					summaries.push(`### ${cf.path}\n${txt.slice(0, 1500)}`);
				} catch {
					// Skip unreadable file
				}
			}
			this.addAttachment({
				id: `folder-${cand.folder.path}`,
				kind: "folder",
				name: `${cand.folder.name}/`,
				path: cand.folder.path,
				content: summaries.join("\n\n"),
			});
			this.inputEl.value = `${before}@${cand.folder.path}/ ${after}`;
		}

		this.inputEl.dispatchEvent(new Event("input"));
		this.inputEl.focus();
	}

	private closePopover(): void {
		this.popoverCandidates = [];
		this.popoverTriggerRange = null;
		this.popoverEl.empty();
		this.popoverEl.hide();
	}

	private executeSlashCommand(cmd: string): void {
		switch (cmd) {
			case "/agent":
				this.setWorkflowMode("agent");
				break;
			case "/plan":
				this.setWorkflowMode("plan");
				break;
			case "/ask":
				this.setWorkflowMode("ask");
				break;
			case "/vault":
				this.toggleAskVault();
				break;
			case "/new":
			case "/clear":
				this.startNewChat();
				break;
			case "/compact":
				if (this.messages.length > 4) {
					const recent = this.messages.slice(-4);
					this.messages = recent;
					if (this.activeSessionId) {
						this.plugin.chatHistory.updateSessionMessages(this.activeSessionId, this.messages, this.activeEngine);
					}
					this.renderMessages();
					new Notice("Compacted conversation to the last 4 messages.");
				} else {
					new Notice("Conversation is already compact.");
				}
				break;
			case "/mcp":
				this.showMcpNotice();
				break;
			case "/zen":
				this.toggleZenMode();
				break;
		}
	}

	// ── Attachments (Notes, Folders, Images) ──────────────────

	private openAttachMenu(e: MouseEvent): void {
		const menu = new Menu();
		const activeFile = this.plugin.app.workspace.getActiveFile();
		if (activeFile) {
			menu.addItem((item) =>
				item
					.setTitle(`Active note: ${activeFile.basename}`)
					.setIcon("file")
					.onClick(() => {
						void this.plugin.app.vault.read(activeFile).then((content) => {
							this.addAttachment({
								id: `file-${activeFile.path}`,
								kind: "file",
								name: activeFile.basename,
								path: activeFile.path,
								content,
							});
						});
					}),
			);
		}
		menu.addItem((item) =>
			item
				.setTitle("Attach note…")
				.setIcon("file-search")
				.onClick(() => this.openNotePicker()),
		);
		menu.addItem((item) =>
			item
				.setTitle("Attach folder…")
				.setIcon("folder-open")
				.onClick(() => this.openFolderPicker()),
		);
		menu.addItem((item) =>
			item
				.setTitle("Attach image…")
				.setIcon("image")
				.onClick(() => this.hiddenImageInputEl.click()),
		);
		menu.showAtMouseEvent(e);
	}

	private openFolderPicker(): void {
		new FolderPickerModal(this.plugin.app, (folder: TFolder) => {
			void (async () => {
				const childFiles = folder.children.filter((c): c is TFile => c instanceof TFile).slice(0, 8);
				const parts: string[] = [];
				for (const f of childFiles) {
					try {
						const content = await this.plugin.app.vault.read(f);
						parts.push(`### ${f.path}\n${content.slice(0, 1500)}`);
					} catch {
						// Skip
					}
				}
				this.addAttachment({
					id: `folder-${folder.path}`,
					kind: "folder",
					name: `${folder.name}/`,
					path: folder.path,
					content: parts.join("\n\n"),
				});
			})();
		}).open();
	}

	private async handleImageFiles(files: FileList | File[]): Promise<void> {
		for (const file of Array.from(files)) {
			if (!file.type.startsWith("image/")) continue;
			const dataUrl = await new Promise<string>((resolve) => {
				const reader = new FileReader();
				reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
				reader.onerror = () => resolve("");
				reader.readAsDataURL(file);
			});
			if (!dataUrl) continue;
			this.addAttachment({
				id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
				kind: "image",
				name: file.name || "image.png",
				path: file.name || "image.png",
				dataUrl,
				mimeType: file.type,
			});
		}
	}

	private addAttachment(att: AgentAttachment): void {
		if (!this.attachments.some((a) => a.id === att.id)) {
			this.attachments.push(att);
			this.renderAttachmentChips();
			this.inputEl.dispatchEvent(new Event("input"));
		}
	}

	private renderAttachmentChips(): void {
		this.chipsRowEl.empty();
		const activeFile = this.plugin.app.workspace.getActiveFile();
		const hasActivePill =
			this.includeActiveNote &&
			activeFile !== null &&
			!this.attachments.some((a) => a.path === activeFile.path);

		if (this.attachments.length === 0 && !hasActivePill) {
			this.chipsRowEl.hide();
			return;
		}
		this.chipsRowEl.show();

		if (hasActivePill && activeFile) {
			const pill = this.chipsRowEl.createDiv({ cls: "agent-attachment-chip is-active-note" });
			const iconSpan = pill.createSpan({ cls: "agent-chip-icon" });
			setIcon(iconSpan, "file-text");
			pill.createSpan({ cls: "agent-chip-label", text: `Current: ${activeFile.basename}` });
			pill.title = `Active note (${activeFile.path}) is automatically included as context`;
			const removeBtn = pill.createEl("button", {
				cls: "agent-chip-remove",
				attr: { "aria-label": "Exclude active note" },
			});
			setIcon(removeBtn, "x");
			removeBtn.addEventListener("click", () => {
				this.includeActiveNote = false;
				this.renderAttachmentChips();
			});
		}

		this.attachments.forEach((att, idx) => {
			const chip = this.chipsRowEl.createDiv({ cls: "agent-attachment-chip" });
			if (att.kind === "image" && att.dataUrl) {
				chip.createEl("img", {
					cls: "agent-image-thumb",
					attr: { src: att.dataUrl, alt: att.name },
				});
			} else {
				const iconSpan = chip.createSpan({ cls: "agent-chip-icon" });
				setIcon(iconSpan, att.kind === "folder" ? "folder" : "file-text");
			}
			chip.createSpan({ cls: "agent-chip-label", text: att.name });
			const removeBtn = chip.createEl("button", {
				cls: "agent-chip-remove",
				attr: { "aria-label": `Remove ${att.name}` },
			});
			setIcon(removeBtn, "x");
			removeBtn.addEventListener("click", () => {
				this.attachments.splice(idx, 1);
				this.renderAttachmentChips();
				this.inputEl.dispatchEvent(new Event("input"));
			});
		});
	}

	// ── Mode & Engine Controls ────────────────────────────────

	public setWorkflowMode(mode: AgentWorkflowMode): void {
		this.workflowMode = mode;
		this.plugin.settings.agentWorkflowMode = mode;
		void this.plugin.saveSettings();
		if (this.modeSelectEl) this.modeSelectEl.value = mode;
		this.updatePlaceholder();
		this.updateInlineControls();
	}

	private showMcpNotice(): void {
		new McpServersModal(this.plugin, () => this.updateInlineControls()).open();
	}

	// ── Session Management (New, Rename, Delete, Switch) ──────

	public startNewChat(): void {
		this.stopGeneration();
		const session = this.plugin.chatHistory.createSession(this.activeEngine, "New Chat");
		this.activeSessionId = session.id;
		this.cliSessionId = undefined;
		this.includeActiveNote = true;
		this.messages = [];
		this.updateSessionTitleDisplay();
		this.renderMessages();
		this.renderAttachmentChips();
		this.closeHistoryDrawer();
		this.inputEl.focus();
		new Notice(t("agent.notice.startedNewChat"));
	}

	public loadSession(sessionId: string): void {
		const session = this.plugin.chatHistory.setActiveSession(sessionId);
		if (!session) return;
		this.stopGeneration();
		this.activeSessionId = session.id;
		this.activeEngine = session.engine;
		this.cliSessionId = session.cliSessionId;
		this.plugin.settings.agentEngine = session.engine;
		if (session.mode) this.workflowMode = session.mode;
		this.messages = [...session.messages];
		this.updateSessionTitleDisplay();
		this.updateEngineUI();
		this.renderMessages();
		this.renderAttachmentChips();
		this.closeHistoryDrawer();
	}

	public renameCurrentSession(): void {
		if (!this.activeSessionId) return;
		const session = this.plugin.chatHistory.getSession(this.activeSessionId);
		if (!session) return;

		this.sessionTitleEl.empty();
		const input = this.sessionTitleEl.createEl("input", {
			cls: "agent-session-rename-input",
			type: "text",
			value: session.title,
		});
		input.focus();
		input.select();

		let committed = false;
		const commit = () => {
			if (committed) return;
			committed = true;
			const newTitle = input.value.trim() || session.title;
			this.plugin.chatHistory.renameSession(session.id, newTitle);
			this.updateSessionTitleDisplay();
			if (this.historyDrawerEl) this.renderHistoryList();
		};

		input.addEventListener("keydown", (e) => {
			if (e.key === "Enter") {
				e.preventDefault();
				commit();
			} else if (e.key === "Escape") {
				committed = true;
				this.updateSessionTitleDisplay();
			}
		});
		input.addEventListener("blur", () => commit());
	}

	public deleteSession(sessionId: string): void {
		const session = this.plugin.chatHistory.getSession(sessionId);
		const title = session?.title ?? "Chat";
		const wasActive = this.activeSessionId === sessionId;

		this.plugin.chatHistory.deleteSession(sessionId);
		new Notice(t("agent.notice.deletedSession", { title }));

		if (wasActive) {
			const next = this.plugin.chatHistory.getActiveSession();
			if (next) {
				this.loadSession(next.id);
			} else {
				this.startNewChat();
			}
		} else if (this.historyDrawerEl) {
			this.renderHistoryList();
		}
	}

	private updateSessionTitleDisplay(): void {
		if (!this.sessionTitleEl) return;
		const session = this.activeSessionId ? this.plugin.chatHistory.getSession(this.activeSessionId) : undefined;
		this.sessionTitleEl.setText(session?.title ?? "New Chat");
		this.sessionTitleEl.title = `Current Chat: ${session?.title ?? "New Chat"} (Click to rename)`;
	}

	// ── History Drawer ────────────────────────────────────────

	private toggleHistoryDrawer(): void {
		if (this.historyDrawerEl) this.closeHistoryDrawer();
		else this.openHistoryDrawer();
	}

	private openHistoryDrawer(): void {
		if (this.historyDrawerEl) return;
		this.historyDrawerEl = this.container.createDiv({ cls: "agent-history-drawer" });
		this.renderHistoryDrawer();
	}

	private closeHistoryDrawer(): void {
		if (this.historyDrawerEl) {
			this.historyDrawerEl.remove();
			this.historyDrawerEl = null;
			this.historyListContainerEl = null;
		}
	}

	private renderHistoryDrawer(): void {
		if (!this.historyDrawerEl) return;
		this.historyDrawerEl.empty();

		const header = this.historyDrawerEl.createDiv({ cls: "agent-history-header" });
		const titleGroup = header.createDiv({ cls: "agent-history-header-left" });
		titleGroup.createSpan({ cls: "agent-history-title", text: t("agent.chatHistory") });

		const allSessions = this.plugin.chatHistory.getAllSessions();
		titleGroup.createSpan({ cls: "agent-history-badge", text: `${allSessions.length}` });

		const headerActions = header.createDiv({ cls: "agent-history-header-actions" });
		const newChatBtn = headerActions.createEl("button", {
			cls: "agent-history-new-btn",
			text: t("agent.newChat"),
		});
		newChatBtn.addEventListener("click", () => this.startNewChat());

		const closeBtn = headerActions.createEl("button", {
			cls: "agent-history-close-btn",
			attr: { "aria-label": "Close history" },
		});
		setIcon(closeBtn, "x");
		closeBtn.addEventListener("click", () => this.closeHistoryDrawer());

		const searchWrap = this.historyDrawerEl.createDiv({ cls: "agent-history-search-wrap" });
		const searchIcon = searchWrap.createSpan({ cls: "agent-history-search-icon" });
		setIcon(searchIcon, "search");
		const searchInput = searchWrap.createEl("input", {
			cls: "agent-history-search-input",
			type: "text",
			placeholder: "Filter chat history…",
		});
		searchInput.value = this.historyFilterQuery;
		searchInput.addEventListener("input", () => {
			this.historyFilterQuery = searchInput.value.trim().toLowerCase();
			this.renderHistoryList();
		});

		this.historyListContainerEl = this.historyDrawerEl.createDiv({ cls: "agent-history-list" });
		this.renderHistoryList();

		const footer = this.historyDrawerEl.createDiv({ cls: "agent-history-footer" });
		const clearAllBtn = footer.createEl("button", {
			cls: "agent-history-clear-all-btn",
			text: t("agent.clearAllHistory"),
		});
		let confirmingClear = false;
		clearAllBtn.addEventListener("click", () => {
			if (!confirmingClear) {
				confirmingClear = true;
				clearAllBtn.setText("Click again to confirm");
				window.setTimeout(() => {
					confirmingClear = false;
					clearAllBtn.setText(t("agent.clearAllHistory"));
				}, 4000);
				return;
			}
			this.plugin.chatHistory.clearAllSessions(this.activeEngine);
			this.startNewChat();
			new Notice(t("agent.notice.historyCleared"));
		});
	}

	private renderHistoryList(): void {
		if (!this.historyListContainerEl) return;
		this.historyListContainerEl.empty();

		const sessions = this.plugin.chatHistory.getAllSessions();
		const filtered = this.historyFilterQuery
			? sessions.filter(
					(s) =>
						s.title.toLowerCase().includes(this.historyFilterQuery) ||
						s.messages.some((m) => m.content.toLowerCase().includes(this.historyFilterQuery)),
				)
			: sessions;

		if (filtered.length === 0) {
			const empty = this.historyListContainerEl.createDiv({ cls: "agent-history-empty" });
			empty.setText(this.historyFilterQuery ? "No chats matching filter." : "No conversations yet.");
			return;
		}

		for (const session of filtered) {
			const item = this.historyListContainerEl.createDiv({
				cls: `agent-history-item ${session.id === this.activeSessionId ? "is-active" : ""}`,
			});

			const body = item.createDiv({ cls: "agent-history-item-body" });
			const titleEl = body.createDiv({ cls: "agent-history-item-title", text: session.title });
			titleEl.title = session.title;

			const meta = body.createDiv({ cls: "agent-history-item-meta" });
			meta.createSpan({ text: formatRelativeTime(session.updatedAt) });
			meta.createSpan({ text: "•" });
			const engMeta = AGENT_ENGINES.find((e) => e.key === session.engine);
			meta.createSpan({ text: engMeta?.label ?? session.engine });

			item.addEventListener("click", (e) => {
				const target = e.target as HTMLElement;
				if (target.closest(".agent-history-item-actions")) return;
				this.loadSession(session.id);
			});

			const actions = item.createDiv({ cls: "agent-history-item-actions" });
			const deleteBtn = actions.createEl("button", {
				cls: "agent-history-item-action-btn is-delete",
				attr: { "aria-label": "Delete chat" },
			});
			setIcon(deleteBtn, "trash-2");
			deleteBtn.title = "Delete";
			deleteBtn.addEventListener("click", (e) => {
				e.stopPropagation();
				this.deleteSession(session.id);
			});
		}
	}

	// ── Ask Vault & Note Picker ───────────────────────────────

	public toggleAskVault(forcedState?: boolean): void {
		this.isAskVaultActive = forcedState !== undefined ? forcedState : !this.isAskVaultActive;
		this.askVaultBtnEl.toggleClass("is-active", this.isAskVaultActive);
		this.updatePlaceholder();
	}

	public openNotePicker(): void {
		new ContextSearchModal(this.plugin.app, (file: TFile) => {
			void (async () => {
				try {
					const content = await this.plugin.app.vault.read(file);
					this.addAttachment({
						id: `file-${file.path}`,
						kind: "file",
						name: file.basename,
						path: file.path,
						content,
					});
					new Notice(t("agent.notice.attachedNote", { name: file.basename }));
				} catch (err) {
					new Notice(t("agent.notice.readNoteFailed", { name: file.basename, error: String(err) }));
				}
			})();
		}).open();
	}

	private updatePlaceholder(): void {
		if (this.isAskVaultActive) {
			this.inputEl.placeholder = "Ask across your vault… (@ for files, / for commands)";
			return;
		}
		if (this.workflowMode === "plan") {
			this.inputEl.placeholder = "Describe what to plan… (@ for files, / for commands)";
			return;
		}
		if (this.workflowMode === "ask") {
			this.inputEl.placeholder = "Ask a question… (@ for files, / for commands)";
			return;
		}
		this.inputEl.placeholder = "Ask anything, @ to mention notes, / for commands…";
	}

	private updateStatusText(custom?: string): void {
		if (!this.statusLabelEl) return;
		if (custom) {
			this.statusLabelEl.setText(custom);
			return;
		}
		if (this.isGenerating) {
			const elapsed =
				this.generationStartedAt > 0
					? Math.floor((Date.now() - this.generationStartedAt) / 1000)
					: 0;
			this.statusLabelEl.setText(elapsed > 0 ? `Running · ${elapsed}s` : "Running…");
		} else {
			this.statusLabelEl.setText("");
		}
	}

	private updateInlineControls(): void {
		if (!this.modelSelectEl || !this.cliPermBtnEl || !this.engineSelectEl) return;
		this.engineSelectEl.value = this.activeEngine;
		this.modeSelectEl.value = this.workflowMode;

		const meta = AGENT_ENGINES.find((e) => e.key === this.activeEngine);

		// Populate model selector
		this.modelSelectEl.empty();
		const models =
			this.activeEngine === "ollama"
				? this.ollamaModels
				: [...(meta?.models ?? [])];

		if (models.length > 0) {
			this.modelSelectEl.createEl("option", { text: "Default model", value: "" });
			for (const m of models) {
				const opt = this.modelSelectEl.createEl("option", { text: m, value: m });
				if (m === this.selectedModel) opt.selected = true;
			}
			this.modelSelectEl.show();
		} else {
			this.modelSelectEl.hide();
		}

		// Permission toggle (only for CLI agents in agent mode)
		if (meta?.type === "cli" && (this.activeEngine === "claude-cli" || this.activeEngine === "antigravity-cli")) {
			const autoApprove = this.plugin.settings.dangerouslySkipPermissions;
			this.cliPermBtnEl.empty();
			setIcon(this.cliPermBtnEl, autoApprove ? "shield-alert" : "shield-check");
			this.cliPermBtnEl.toggleClass("is-warning", autoApprove);
			this.cliPermBtnEl.title = autoApprove
				? "Auto-approve enabled (--dangerously-skip-permissions). Click for safe mode."
				: "Safe mode (asks permission). Click to toggle auto-approve.";
			this.cliPermBtnEl.show();
		} else {
			this.cliPermBtnEl.hide();
		}

		// MCP badge
		const mcpServers = getConfiguredMcpServers(this.plugin.app, this.plugin.settings);
		this.mcpBtnEl.empty();
		setIcon(this.mcpBtnEl, "plug");
		if (mcpServers.length > 0) {
			this.mcpBtnEl.createSpan({ text: `${mcpServers.length}` });
			this.mcpBtnEl.addClass("has-servers");
			this.mcpBtnEl.title = `${mcpServers.length} MCP server(s) active`;
		} else {
			this.mcpBtnEl.removeClass("has-servers");
			this.mcpBtnEl.title = "MCP servers (click for info)";
		}
		if (meta?.supportsMcp) this.mcpBtnEl.show();
		else this.mcpBtnEl.hide();
	}

	private updateEngineUI(): void {
		this.updatePlaceholder();
		this.updateStatusText();
		this.updateInlineControls();
		void this.initEngineStatus();
	}

	private async initEngineStatus(): Promise<void> {
		this.statusDotEl.className = "agent-status-dot is-idle";
		if (this.activeEngine === "ollama") {
			this.ollamaModels = await fetchOllamaModels(this.plugin.settings.ollamaApiUrl);
			if (this.ollamaModels.length > 0) {
				if (!this.selectedModel || !this.ollamaModels.includes(this.selectedModel)) {
					this.selectedModel = this.ollamaModels[0] ?? "";
				}
				this.statusDotEl.className = "agent-status-dot is-ready";
				this.statusDotEl.title = `Ollama ready (${this.ollamaModels.length} models)`;
			} else {
				this.statusDotEl.className = "agent-status-dot is-error";
				this.statusDotEl.title = "Ollama not running or no models installed";
			}
			this.updateInlineControls();
			return;
		}

		const meta = AGENT_ENGINES.find((e) => e.key === this.activeEngine);
		if (meta?.type === "cli") {
			let bin = meta.defaultCommand || "claude";
			let custom = "";
			if (this.activeEngine === "custom-cli") {
				bin = this.plugin.settings.customCliCommand.trim().split(/\s+/)[0] ?? "";
				if (!bin) {
					this.statusDotEl.className = "agent-status-dot is-warning";
					this.statusDotEl.title = "Custom CLI command not configured";
					return;
				}
			} else {
				const resolved = resolveCliEngineBinary(this.activeEngine, this.plugin.settings);
				bin = resolved.binName;
				custom = resolved.customPath;
			}
			const res = await detectCli(bin, custom);
			if (res.found) {
				this.statusDotEl.className = "agent-status-dot is-ready";
				this.statusDotEl.title = `${meta.label} ready (${res.version ?? res.path})`;
			} else {
				this.statusDotEl.className = "agent-status-dot is-warning";
				this.statusDotEl.title = `${meta.label} not found in PATH`;
			}
		} else {
			this.statusDotEl.className = "agent-status-dot is-ready";
			this.statusDotEl.title = `${meta?.label ?? "API"} ready`;
		}
	}

	public injectContext(text: string, executeImmediately = false): void {
		if (executeImmediately) {
			void this.sendMessageDirect(text);
			return;
		}
		this.inputEl.value = this.inputEl.value ? `${this.inputEl.value}\n\n${text}` : text;
		this.inputEl.dispatchEvent(new Event("input"));
		this.inputEl.focus();
	}

	// ── Chat Log Rendering ────────────────────────────────────

	private renderMessages(): void {
		this.chatLogEl.empty();
		if (this.messages.length === 0) {
			this.renderWelcomeCard();
			return;
		}

		for (const m of this.messages) {
			const { thoughtEl, toolsEl } = this.appendMessage(
				m.role === "system" ? "assistant" : m.role,
				m.content,
				m.contextFiles,
				m.tools,
				m.attachments,
			);
			if (m.thoughts && thoughtEl) {
				thoughtEl.parentElement?.show();
				thoughtEl.setText(m.thoughts);
			}
			if (m.tools && m.tools.length > 0 && toolsEl) {
				toolsEl.show();
			}
		}
		this.scrollToBottom();
	}

	private renderWelcomeCard(): void {
		const card = this.chatLogEl.createDiv({ cls: "agent-welcome-card" });
		const iconEl = card.createDiv({ cls: "agent-welcome-icon" });
		setIcon(iconEl, "sparkles");
		card.createEl("h3", { text: "Full-vault agent" });

		const cwd = getCliWorkingDirectory(this.plugin.app, this.plugin.settings);
		const folderName = cwd ? cwd.split(/[/\\]/).pop() : "Vault";
		card.createEl("p", {
			text: `Working in ${folderName || "vault"}. Mention notes with @, paste images, or use / for commands.`,
		});

		const quickChips = card.createDiv({ cls: "agent-quick-chips" });
		const samplePrompts = [
			{ label: "Search vault", isVault: true, text: "Find key notes and summarize the main themes across my vault." },
			{ label: "Summarize active note", isVault: false, text: "Summarize the active note and list key takeaways." },
			{ label: "Find TODOs", isVault: true, text: "Search the vault for open TODOs and action items." },
			{ label: "Plan a refactor", isVault: false, text: "Analyze the structure of this note and propose improvements." },
		];

		for (const p of samplePrompts) {
			const chip = quickChips.createEl("button", { cls: "agent-quick-chip", text: p.label });
			chip.addEventListener("click", () => {
				if (p.isVault) this.toggleAskVault(true);
				this.inputEl.value = p.text;
				this.inputEl.dispatchEvent(new Event("input"));
				this.inputEl.focus();
			});
		}
	}

	private appendMessage(
		role: "user" | "assistant",
		content: string,
		contextFiles?: string[],
		tools?: AgentMessage["tools"],
		attachments?: AgentAttachment[],
	): {
		wrapper: HTMLElement;
		bodyEl: HTMLElement;
		thoughtEl?: HTMLElement;
		toolsEl?: HTMLElement;
		stderrEl?: HTMLElement;
	} {
		const welcome = this.chatLogEl.querySelector(".agent-welcome-card");
		if (welcome) welcome.remove();

		const wrapper = this.chatLogEl.createDiv({ cls: `agent-msg-wrapper ${role}` });
		const bubble = wrapper.createDiv({ cls: `agent-bubble ${role}` });

		if (role === "user") {
			const hasChips = (contextFiles && contextFiles.length > 0) || (attachments && attachments.length > 0);
			if (hasChips) {
				const ctxContainer = bubble.createDiv({ cls: "agent-bubble-context-list" });
				if (attachments) {
					for (const att of attachments) {
						if (att.kind === "image" && att.dataUrl) {
							const imgChip = ctxContainer.createSpan({ cls: "agent-bubble-context-badge" });
							imgChip.createEl("img", {
								cls: "agent-image-thumb",
								attr: { src: att.dataUrl, alt: att.name },
							});
							imgChip.createSpan({ text: att.name });
						}
					}
				}
				if (contextFiles) {
					for (const f of contextFiles) {
						const badge = ctxContainer.createSpan({ cls: "agent-bubble-context-badge" });
						const icon = badge.createSpan({ cls: "agent-badge-icon" });
						setIcon(icon, f.startsWith("📚") ? "book-open" : "paperclip");
						badge.createSpan({ text: f });
					}
				}
			}
		}

		let thoughtEl: HTMLElement | undefined;
		let toolsEl: HTMLElement | undefined;
		let stderrEl: HTMLElement | undefined;
		if (role === "assistant" && this.plugin.settings.showThoughts) {
			const thoughtDetails = bubble.createEl("details", { cls: "agent-thought-block" });
			thoughtDetails.createEl("summary", { text: t("agent.reasoningTitle") });
			thoughtEl = thoughtDetails.createDiv({ cls: "agent-thought-content" });
			thoughtDetails.hide();
		}

		if (role === "assistant") {
			toolsEl = bubble.createDiv({ cls: "agent-tools-container" });
			if (!tools || tools.length === 0) {
				toolsEl.hide();
			} else {
				for (const item of tools) {
					this.upsertToolCard(toolsEl, {
						id: `${item.name}-${Math.random()}`,
						name: item.name,
						input: item.input,
						output: item.output,
						status: item.status,
					});
				}
			}
		}

		const bodyEl = bubble.createDiv({ cls: "agent-bubble-body markdown-rendered" });

		if (content) {
			void this.renderMarkdownContent(bodyEl, content);
		}

		if (role === "assistant") {
			const stderrDetails = bubble.createEl("details", { cls: "agent-stderr-block" });
			stderrDetails.createEl("summary", { text: t("agent.stderrSummary") });
			stderrEl = stderrDetails.createEl("pre", { cls: "agent-stderr-content" });
			stderrDetails.hide();
		}

		if (role === "assistant") {
			const actionsBar = wrapper.createDiv({ cls: "agent-msg-actions" });

			const copyBtn = actionsBar.createEl("button", {
				cls: "agent-action-btn",
				attr: { "aria-label": "Copy text" },
			});
			setIcon(copyBtn, "copy");
			copyBtn.title = "Copy to clipboard";
			copyBtn.addEventListener("click", () => {
				void navigator.clipboard.writeText(content);
				new Notice(t("agent.notice.copiedResponse"));
			});

			const insertBtn = actionsBar.createEl("button", {
				cls: "agent-action-btn",
				attr: { "aria-label": "Insert in active note" },
			});
			setIcon(insertBtn, "file-input");
			insertBtn.title = "Insert at cursor in active document";
			insertBtn.addEventListener("click", () => {
				const view = this.plugin.app.workspace.getActiveViewOfType(MarkdownView);
				if (view?.editor) {
					view.editor.replaceSelection(content);
					new Notice(t("agent.notice.insertedDoc"));
				} else {
					new Notice(t("agent.notice.noActiveEditor"));
				}
			});

			const saveNoteBtn = actionsBar.createEl("button", {
				cls: "agent-action-btn",
				attr: { "aria-label": "Save as new note" },
			});
			setIcon(saveNoteBtn, "file-plus");
			saveNoteBtn.title = "Save response as note in vault";
			saveNoteBtn.addEventListener("click", () => {
				void this.saveTextToNote(content);
			});

			const retryBtn = actionsBar.createEl("button", {
				cls: "agent-action-btn",
				attr: { "aria-label": "Retry prompt" },
			});
			setIcon(retryBtn, "rotate-cw");
			retryBtn.title = "Retry last prompt";
			retryBtn.addEventListener("click", () => {
				if (this.isGenerating) return;
				const allWrappers = Array.from(this.chatLogEl.querySelectorAll(".agent-msg-wrapper"));
				const msgIdx = allWrappers.indexOf(wrapper);
				if (msgIdx < 0) return;

				// Find the user prompt immediately preceding this assistant response
				let userIdx = -1;
				for (let i = Math.min(msgIdx, this.messages.length - 1); i >= 0; i--) {
					if (this.messages[i]?.role === "user") {
						userIdx = i;
						break;
					}
				}
				const targetUser = userIdx >= 0 ? this.messages[userIdx] : undefined;
				if (!targetUser) return;

				this.messages = this.messages.slice(0, userIdx);
				this.renderMessages();
				void this.sendMessageDirect(targetUser.content);
			});
		}

		this.scrollToBottom();
		return { wrapper, bodyEl, thoughtEl, toolsEl, stderrEl };
	}

	private upsertToolCard(container: HTMLElement, event: CliToolEvent): void {
		container.show();
		const safeId = event.id.replace(/[^a-zA-Z0-9_-]/g, "_");
		let card = container.querySelector<HTMLDetailsElement>(`[data-tool-id="${safeId}"]`);
		if (!card) {
			card = container.createEl("details", { cls: "agent-tool-card" });
			card.setAttribute("data-tool-id", safeId);
		} else {
			card.empty();
		}

		card.removeClass("is-running", "is-done", "is-error");
		card.addClass(`is-${event.status}`);

		const extractedDiff = extractEditDiffFromTool(event.name, event.input);
		const diffResult = extractedDiff ? computeWordDiff(extractedDiff.oldText, extractedDiff.newText) : null;

		const summary = card.createEl("summary", { cls: "agent-tool-summary" });
		const iconEl = summary.createSpan({ cls: "agent-tool-icon" });
		setIcon(
			iconEl,
			event.status === "running"
				? "loader"
				: event.status === "error"
					? "alert-circle"
					: "check-circle-2",
		);
		summary.createSpan({
			cls: "agent-tool-name",
			text: formatToolSummaryLabel(event.name, event.input),
		});

		if (diffResult) {
			const stats = summary.createSpan({ cls: "agent-diff-stats" });
			if (diffResult.additions > 0) {
				stats.createSpan({ cls: "agent-diff-stat-add", text: `+${diffResult.additions}` });
			}
			if (diffResult.deletions > 0) {
				stats.createSpan({ cls: "agent-diff-stat-del", text: `-${diffResult.deletions}` });
			}
		}

		summary.createSpan({
			cls: "agent-tool-status",
			text: event.status === "running" ? "Running" : event.status === "error" ? "Error" : "Done",
		});

		if (extractedDiff && diffResult) {
			const diffWrap = card.createDiv({ cls: "agent-diff-preview" });
			const diffHeader = diffWrap.createDiv({ cls: "agent-diff-header" });
			diffHeader.createSpan({ cls: "agent-diff-path", text: extractedDiff.filePath });

			const diffActions = diffHeader.createDiv({ cls: "agent-diff-actions" });

			if (extractedDiff.oldText && !extractedDiff.isNewFile) {
				const revertBtn = diffActions.createEl("button", {
					cls: "agent-diff-open-btn",
					text: "Revert",
				});
				revertBtn.addEventListener("click", (e) => {
					e.preventDefault();
					e.stopPropagation();
					void this.revertToolEdit(extractedDiff.filePath, extractedDiff.oldText, extractedDiff.newText);
				});
			}

			const openBtn = diffActions.createEl("button", {
				cls: "agent-diff-open-btn",
				text: "Open",
			});
			openBtn.addEventListener("click", (e) => {
				e.preventDefault();
				e.stopPropagation();
				const file = this.plugin.app.vault.getAbstractFileByPath(extractedDiff.filePath);
				if (file instanceof TFile) {
					void this.plugin.app.workspace.getLeaf(false).openFile(file);
				} else {
					new Notice(`File not found in vault: ${extractedDiff.filePath}`);
				}
			});

			const diffBody = diffWrap.createDiv({ cls: "agent-diff-body" });
			for (const seg of diffResult.segments) {
				if (seg.type === "equal") {
					diffBody.createSpan({ cls: "agent-diff-eq", text: seg.text });
				} else if (seg.type === "add") {
					diffBody.createSpan({ cls: "agent-diff-add", text: seg.text });
				} else {
					diffBody.createSpan({ cls: "agent-diff-del", text: seg.text });
				}
			}
			// Auto-open diff preview for edits
			card.open = true;
		} else {
			if (event.input) {
				const inputPre = card.createEl("pre", { cls: "agent-tool-pre" });
				inputPre.createEl("code", { text: event.input });
			}
			if (event.output) {
				const outPre = card.createEl("pre", { cls: "agent-tool-pre agent-tool-output" });
				outPre.createEl("code", { text: event.output });
			}
		}
	}

	private async revertToolEdit(filePath: string, oldText: string, newText: string): Promise<void> {
		const abstract = this.plugin.app.vault.getAbstractFileByPath(filePath);
		if (!(abstract instanceof TFile)) {
			new Notice(`Cannot revert: "${filePath}" not found in vault.`);
			return;
		}
		try {
			let reverted = false;
			await this.plugin.app.vault.process(abstract, (data) => {
				if (newText && data.includes(newText)) {
					reverted = true;
					return data.replace(newText, oldText);
				}
				return data;
			});
			if (reverted) {
				new Notice(`Reverted edit in ${filePath}`);
			} else {
				new Notice(`Could not match edited snippet in ${filePath} (file may have changed).`);
			}
		} catch (err) {
			new Notice(`Failed to revert ${filePath}: ${String(err)}`);
		}
	}

	private async renderMarkdownContent(targetEl: HTMLElement, markdown: string): Promise<void> {
		targetEl.empty();
		try {
			await MarkdownRenderer.render(
				this.plugin.app,
				markdown,
				targetEl,
				"",
				this.component,
			);
			this.attachCodeBlockActions(targetEl);
		} catch {
			targetEl.setText(markdown);
		}
	}

	private attachCodeBlockActions(container: HTMLElement): void {
		const pres = container.querySelectorAll("pre");
		pres.forEach((pre) => {
			if (pre.querySelector(".agent-code-actions")) return;
			const code = pre.querySelector("code");
			if (!code) return;

			const bar = pre.createDiv({ cls: "agent-code-actions" });

			const copyBtn = bar.createEl("button", { cls: "agent-code-btn", text: t("common.copy") });
			copyBtn.addEventListener("click", (e) => {
				e.stopPropagation();
				void navigator.clipboard.writeText(code.innerText);
				copyBtn.setText(t("agent.copied"));
				window.setTimeout(() => copyBtn.setText(t("common.copy")), 1500);
			});

			const insertBtn = bar.createEl("button", { cls: "agent-code-btn", text: t("common.insert") });
			insertBtn.addEventListener("click", (e) => {
				e.stopPropagation();
				const view = this.plugin.app.workspace.getActiveViewOfType(MarkdownView);
				if (view?.editor) {
					view.editor.replaceSelection(code.innerText);
					new Notice(t("agent.notice.insertedCode"));
				} else {
					new Notice(t("agent.notice.noActiveNote"));
				}
			});
		});
	}

	private scrollToBottom(): void {
		if (this.plugin.settings.autoScrollChat) {
			this.scrollAreaEl.scrollTop = this.scrollAreaEl.scrollHeight;
		}
	}

	// ── Sending & Execution ───────────────────────────────────

	private async handleSend(): Promise<void> {
		const text = this.inputEl.value.trim();
		if (!text && this.attachments.length === 0) return;

		if (text.startsWith("/") && !text.includes(" ")) {
			const matched = SLASH_COMMANDS.find((c) => c.cmd === text.toLowerCase());
			if (matched) {
				this.inputEl.value = "";
				this.inputEl.style.removeProperty("height");
				this.executeSlashCommand(matched.cmd);
				return;
			}
		}

		this.inputEl.value = "";
		this.inputEl.style.removeProperty("height");
		this.sendBtnEl.disabled = true;

		await this.sendMessageDirect(text || "Please inspect the attached context.");
	}

	private async sendMessageDirect(userPrompt: string): Promise<void> {
		if (this.isGenerating) return;

		let promptWithContext = userPrompt;
		const currentAttachments = [...this.attachments];

		// Auto-include active note if enabled and not already attached
		const activeFile = this.plugin.app.workspace.getActiveFile();
		if (
			this.includeActiveNote &&
			activeFile &&
			!currentAttachments.some((a) => a.path === activeFile.path)
		) {
			try {
				const activeContent = await this.plugin.app.vault.read(activeFile);
				currentAttachments.unshift({
					id: `active-${activeFile.path}`,
					kind: "file",
					name: activeFile.basename,
					path: activeFile.path,
					content: activeContent.slice(0, this.plugin.settings.maxContextLength),
				});
			} catch {
				// Ignore unreadable active file
			}
		}

		const contextNames = currentAttachments.filter((a) => a.kind !== "image").map((c) => c.name);
		const imageAttachments = currentAttachments
			.filter((a): a is AgentAttachment & { dataUrl: string } => a.kind === "image" && Boolean(a.dataUrl))
			.map((a) => ({ name: a.name, dataUrl: a.dataUrl }));
		const consultedNotes: string[] = [];

		if (this.isAskVaultActive || userPrompt.includes("@vault")) {
			const cleanQuery = userPrompt.replace(/@vault\b/gi, "").trim();
			this.updateStatusText("Searching vault…");
			try {
				const vaultResults = await VaultQueryService.queryVault(
					this.plugin.app,
					cleanQuery || userPrompt,
					{ maxNotes: 4, maxCharsPerNote: 2000 },
				);
				if (vaultResults.length > 0) {
					consultedNotes.push(...vaultResults.map((r) => r.title));
					promptWithContext = VaultQueryService.formatVaultPrompt(vaultResults, promptWithContext);
					new Notice(t("agent.notice.retrievedNotes", { count: vaultResults.length }));
				}
			} catch (err) {
				console.warn("OmniChat: Vault query search failed", err);
			}
		}

		const textAttachments = currentAttachments.filter((a) => a.kind !== "image" && a.content);
		if (textAttachments.length > 0) {
			const ctxBlocks = textAttachments
				.map((c) => `--- ${c.kind === "folder" ? "Folder" : "File"}: ${c.path} ---\n${c.content}\n--- End of ${c.path} ---`)
				.join("\n\n");
			promptWithContext = `${this.plugin.settings.contextPrefix ? `${this.plugin.settings.contextPrefix}\n\n` : ""}${ctxBlocks}\n\nUser Question:\n${promptWithContext}`;
		}

		this.attachments = [];
		this.renderAttachmentChips();

		const allContextBadges = [
			...contextNames,
			...consultedNotes.map((n) => `📚 ${n}`),
		];

		this.appendMessage("user", userPrompt, allContextBadges, undefined, currentAttachments);
		this.messages.push({
			id: Date.now().toString(),
			role: "user",
			content: userPrompt,
			timestamp: Date.now(),
			engine: this.activeEngine,
			contextFiles: allContextBadges,
			attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
		});

		if (this.activeSessionId) {
			const updated = this.plugin.chatHistory.updateSessionMessages(
				this.activeSessionId,
				this.messages,
				this.activeEngine,
			);
			if (updated) this.updateSessionTitleDisplay();
		}

		this.setGeneratingState(true);

		const { bodyEl, thoughtEl, toolsEl, stderrEl } = this.appendMessage("assistant", "");
		bodyEl.createSpan({ cls: "agent-typing-dot" });
		bodyEl.createSpan({ cls: "agent-typing-dot" });
		bodyEl.createSpan({ cls: "agent-typing-dot" });

		let accumulatedResponse = "";
		let accumulatedThoughts = "";
		let accumulatedStderr = "";
		let insideThought = false;
		let renderTimer: number | null = null;
		const trackedTools: CliToolEvent[] = [];

		const scheduleMarkdownRender = () => {
			if (renderTimer !== null) return;
			renderTimer = window.setTimeout(() => {
				renderTimer = null;
				if (accumulatedResponse) {
					void this.renderMarkdownContent(bodyEl, accumulatedResponse);
					this.scrollToBottom();
				}
			}, 120);
		};

		const onThoughtChunk = (thoughtChunk: string) => {
			accumulatedThoughts += thoughtChunk;
			if (thoughtEl) {
				thoughtEl.parentElement?.show();
				thoughtEl.setText(accumulatedThoughts);
			}
			this.scrollToBottom();
		};

		const onToolEvent = (event: CliToolEvent) => {
			if (bodyEl.querySelector(".agent-typing-dot")) bodyEl.empty();
			const existing = trackedTools.find((item) => item.id === event.id);
			if (existing) {
				existing.status = event.status;
				if (event.output !== undefined) existing.output = event.output;
				if (toolsEl) this.upsertToolCard(toolsEl, existing);
			} else {
				trackedTools.push({ ...event });
				if (toolsEl) this.upsertToolCard(toolsEl, event);
			}
			this.scrollToBottom();
		};

		const onStderr = (text: string) => {
			accumulatedStderr += text;
			if (stderrEl && accumulatedStderr.trim()) {
				stderrEl.parentElement?.show();
				stderrEl.setText(accumulatedStderr.trim());
			}
		};

		const onChunk = (chunk: string) => {
			if (bodyEl.querySelector(".agent-typing-dot")) bodyEl.empty();

			if (chunk.includes("<think>")) insideThought = true;

			if (insideThought) {
				if (chunk.includes("</think>")) {
					insideThought = false;
					const [thoughtPart, rest] = chunk.split("</think>");
					accumulatedThoughts += thoughtPart?.replace("<think>", "") ?? "";
					if (thoughtEl) {
						thoughtEl.parentElement?.show();
						thoughtEl.setText(accumulatedThoughts);
					}
					accumulatedResponse += rest ?? "";
					scheduleMarkdownRender();
				} else {
					accumulatedThoughts += chunk.replace("<think>", "");
					if (thoughtEl) {
						thoughtEl.parentElement?.show();
						thoughtEl.setText(accumulatedThoughts);
					}
				}
			} else {
				accumulatedResponse += chunk;
				scheduleMarkdownRender();
			}

			this.scrollToBottom();
		};

		const onDone = (fullText: string) => {
			if (renderTimer !== null) {
				window.clearTimeout(renderTimer);
				renderTimer = null;
			}
			this.setGeneratingState(false);
			accumulatedResponse = fullText;
			void this.renderMarkdownContent(bodyEl, accumulatedResponse);
			this.messages.push({
				id: Date.now().toString(),
				role: "assistant",
				content: accumulatedResponse,
				thoughts: accumulatedThoughts || undefined,
				tools: trackedTools.length > 0
					? trackedTools.map(({ name, input, output, status }) => ({ name, input, output, status }))
					: undefined,
				timestamp: Date.now(),
				engine: this.activeEngine,
			});

			if (this.activeSessionId) {
				this.plugin.chatHistory.updateSessionMessages(
					this.activeSessionId,
					this.messages,
					this.activeEngine,
				);
			}
		};

		const onError = (errMsg: string) => {
			if (renderTimer !== null) {
				window.clearTimeout(renderTimer);
				renderTimer = null;
			}
			this.setGeneratingState(false);
			bodyEl.empty();
			const errBox = bodyEl.createDiv({ cls: "agent-error-box" });
			const icon = errBox.createSpan({ cls: "agent-error-icon" });
			setIcon(icon, "alert-triangle");
			errBox.createSpan({ text: errMsg });
			new Notice(`OmniChat: ${errMsg}`);
		};

		const meta = AGENT_ENGINES.find((e) => e.key === this.activeEngine);

		if (meta?.type === "cli") {
			let cliPrompt = promptWithContext;
			// Fallback multi-turn history for CLIs without native --resume session ID
			if (!this.cliSessionId && this.messages.length > 1) {
				const prior = this.messages
					.slice(0, -1)
					.slice(-6)
					.map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 800)}`)
					.join("\n\n");
				if (prior) {
					cliPrompt = `Previous conversation:\n${prior}\n\nCurrent request:\n${cliPrompt}`;
				}
			}

			this.cliHandle = executeCliPrompt({
				app: this.plugin.app,
				settings: this.plugin.settings,
				engine: this.activeEngine,
				prompt: cliPrompt,
				model: this.selectedModel || undefined,
				workflowMode: this.workflowMode,
				cliSessionId: this.cliSessionId,
				imageAttachments,
				onChunk,
				onThoughtChunk,
				onToolEvent,
				onSessionId: (sid) => {
					this.cliSessionId = sid;
					if (this.activeSessionId) {
						const sess = this.plugin.chatHistory.getSession(this.activeSessionId);
						if (sess) sess.cliSessionId = sid;
					}
				},
				onStderr,
				onDone,
				onError,
			});
		} else {
			const history = this.messages.map((m, idx) => {
				const isLast = idx === this.messages.length - 1;
				const imgs = m.attachments
					?.filter((a): a is AgentAttachment & { dataUrl: string } => a.kind === "image" && Boolean(a.dataUrl))
					.map((a) => ({ dataUrl: a.dataUrl, mimeType: a.mimeType }));
				return {
					role: m.role,
					content: isLast ? promptWithContext : m.content,
					images: imgs && imgs.length > 0 ? imgs : undefined,
				};
			});

			if (this.activeEngine === "anthropic-api") {
				this.abortController = new AbortController();
				void streamAnthropic({
					apiKey: this.plugin.settings.anthropicApiKey,
					model: this.selectedModel || this.plugin.settings.anthropicModel,
					messages: history,
					systemPrompt: "You are an expert AI assistant helping with research and note-taking inside Obsidian.",
					onChunk,
					onDone,
					onError,
					signal: this.abortController.signal,
				});
			} else if (this.activeEngine === "openai-api") {
				this.abortController = new AbortController();
				void streamOpenAI({
					apiKey: this.plugin.settings.openaiApiKey,
					baseUrl: this.plugin.settings.openaiBaseUrl,
					model: this.selectedModel || this.plugin.settings.openaiModel,
					messages: history,
					systemPrompt: "You are an expert AI coding and writing assistant in Obsidian.",
					onChunk,
					onDone,
					onError,
					signal: this.abortController.signal,
				});
			} else if (this.activeEngine === "ollama") {
				this.abortController = new AbortController();
				void streamOllama({
					baseUrl: this.plugin.settings.ollamaApiUrl,
					model: this.selectedModel || "llama3",
					messages: history,
					onChunk,
					onDone,
					onError,
					signal: this.abortController.signal,
				});
			}
		}
	}

	private setGeneratingState(isGenerating: boolean): void {
		this.isGenerating = isGenerating;
		if (this.generationTimerId !== null) {
			window.clearInterval(this.generationTimerId);
			this.generationTimerId = null;
		}
		if (isGenerating) {
			this.generationStartedAt = Date.now();
			this.sendBtnEl.empty();
			this.sendBtnEl.createDiv({ cls: "agent-stop-square" });
			this.sendBtnEl.disabled = false;
			this.sendBtnEl.classList.add("is-generating");
			this.statusDotEl.className = "agent-status-dot is-running";
			this.updateStatusText();
			this.generationTimerId = window.setInterval(() => {
				if (this.isGenerating) this.updateStatusText();
			}, 1000);
		} else {
			this.generationStartedAt = 0;
			this.sendBtnEl.empty();
			setIcon(this.sendBtnEl, "arrow-up");
			this.sendBtnEl.classList.remove("is-generating");
			this.statusDotEl.className = "agent-status-dot is-ready";
			this.inputEl.dispatchEvent(new Event("input"));
			this.updateStatusText();
			this.cliHandle = null;
			this.abortController = null;
		}
	}

	private stopGeneration(): void {
		if (this.cliHandle) {
			this.cliHandle.kill();
			this.cliHandle = null;
		}
		if (this.abortController) {
			this.abortController.abort();
			this.abortController = null;
		}
		this.setGeneratingState(false);
		new Notice(t("agent.notice.generationStopped"));
	}

	private async exportChatToNote(): Promise<void> {
		if (this.messages.length === 0) {
			new Notice(t("agent.notice.noMessagesExport"));
			return;
		}

		const currentTitle = this.activeSessionId
			? this.plugin.chatHistory.getSession(this.activeSessionId)?.title
			: undefined;

		let md = `# ${currentTitle ?? "OmniChat Conversation"} (${new Date().toLocaleString()})\n\n`;
		md += `**Engine:** ${this.activeEngine}\n\n---\n\n`;

		for (const m of this.messages) {
			const label = m.role === "user" ? "🧑 **User**" : `🤖 **${m.engine}**`;
			md += `### ${label}\n\n${m.content}\n\n`;
			if (m.thoughts) {
				md += `> [!NOTE] Thoughts\n> ${m.thoughts.replace(/\n/g, "\n> ")}\n\n`;
			}
		}

		await this.saveTextToNote(md, `${currentTitle ?? "OmniChat"} - ${new Date().toISOString().substring(0, 10)}.md`);
	}

	private async saveTextToNote(content: string, defaultName?: string): Promise<void> {
		try {
			const folderPath = this.plugin.settings.saveNoteFolder.trim() || "AI Notes";
			if (!(await this.plugin.app.vault.adapter.exists(folderPath))) {
				await this.plugin.app.vault.createFolder(folderPath);
			}

			const fileName = defaultName || `AI Response ${Date.now()}.md`;
			const fullPath = `${folderPath}/${fileName}`;
			const file = await this.plugin.app.vault.create(fullPath, content);
			if (file instanceof TFile) {
				new Notice(t("agent.notice.savedNote", { path: fullPath }));
			}
		} catch (err) {
			new Notice(t("agent.notice.saveNoteFailed", { error: String(err) }));
		}
	}
}
