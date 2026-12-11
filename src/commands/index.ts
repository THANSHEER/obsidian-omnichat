import { App, Editor, FuzzySuggestModal, Notice } from "obsidian";
import AIChatPlugin from "../main";
import { SERVICE_META } from "../constants";
import { PromptTemplate } from "../settings";
import { t } from "../i18n";

class TemplatePickerModal extends FuzzySuggestModal<PromptTemplate> {
	private readonly templates: PromptTemplate[];
	private readonly onSelect: (t: PromptTemplate) => void;

	constructor(app: App, templates: PromptTemplate[], onSelect: (t: PromptTemplate) => void) {
		super(app);
		this.templates = templates;
		this.onSelect  = onSelect;
		this.setPlaceholder(t("view.context.templatePlaceholder"));
	}

	getItems(): PromptTemplate[]                   { return this.templates; }
	getItemText(t: PromptTemplate): string         { return t.label; }
	onChooseItem(t: PromptTemplate): void          { this.onSelect(t); }
}

export function registerCommands(plugin: AIChatPlugin): void {
	plugin.addCommand({
		id: "open",
		name: t("cmd.open"),
		callback: () => void plugin.openAIChat(),
	});

	// One "Open <Service>" command per built-in service, derived from the registry.
	// IDs (open-<key>) and names match the previous hand-written commands, so any
	// user-bound hotkeys are preserved.
	for (const svc of SERVICE_META) {
		plugin.addCommand({
			id: `open-${svc.key}`,
			name: t("cmd.openService", { service: svc.label }),
			callback: () => void plugin.openService(svc.key),
		});
	}

	plugin.addCommand({
		id: "open-split-panel",
		name: t("cmd.openSplitPanelShort"),
		callback: () => void plugin.openSplitPanel(),
	});

	plugin.addCommand({
		id: "open-agent-gui",
		name: t("cmd.openAgentGui"),
		callback: () => void plugin.openAgentGUI(),
	});

	plugin.addCommand({
		id: "toggle-dual-mode",
		name: t("cmd.toggleDualMode"),
		callback: () => void plugin.toggleDualMode(),
	});

	plugin.addCommand({
		id: "open-claude-agent",
		name: t("cmd.openClaudeAgent"),
		callback: () => void plugin.openAgentGUI("claude-cli"),
	});

	plugin.addCommand({
		id: "open-antigravity-agent",
		name: t("cmd.openAntigravityAgent"),
		callback: () => void plugin.openAgentGUI("antigravity-cli"),
	});

	plugin.addCommand({
		id: "open-codex-agent",
		name: t("cmd.openCodexAgent"),
		callback: () => void plugin.openAgentGUI("codex-cli"),
	});

	plugin.addCommand({
		id: "send-selection",
		name: t("cmd.sendSelectionToAi"),
		editorCallback: (editor: Editor) => void plugin.sendSelectionToAI(editor.getSelection()),
	});

	plugin.addCommand({
		id: "toggle",
		name: t("cmd.toggleSidebar"),
		callback: () => void plugin.toggleView(),
	});

	plugin.addCommand({
		id: "cycle-service",
		name: t("cmd.cycleNextService"),
		callback: () => void plugin.cycleService(),
	});

	plugin.addCommand({
		id: "add-active-note-to-context",
		name: t("cmd.addActiveNoteToContext"),
		callback: () => void plugin.addActiveNoteToContext(),
	});

	plugin.addCommand({
		id: "clear-all-context",
		name: t("cmd.clearAllContext"),
		callback: () => void plugin.clearAllContext(),
	});

	plugin.addCommand({
		id: "save-ai-response",
		name: t("cmd.saveAiResponse"),
		callback: () => void plugin.saveAIResponse(),
	});

	plugin.addCommand({
		id: "send-selection-with-template",
		name: t("cmd.sendSelectionWithTemplate"),
		editorCallback: (editor: Editor) => {
			const selection = editor.getSelection();
			if (!selection.trim()) { new Notice(t("cmd.notice.selectTextFirst")); return; }
			const templates = plugin.settings.promptTemplates;
			if (!templates.length) { new Notice(t("cmd.notice.noTemplates")); return; }
			new TemplatePickerModal(plugin.app, templates, (tmpl) => {
				void plugin.sendSelectionWithTemplate(selection, tmpl.text);
			}).open();
		},
	});

	plugin.addCommand({
		id: "toggle-agent-zen-mode",
		name: t("cmd.toggleAgentZenMode"),
		callback: () => void plugin.toggleAgentZenMode(),
	});

	plugin.addCommand({
		id: "show-release-notes",
		name: t("cmd.showReleaseNotes"),
		callback: () => void plugin.showReleaseNotesModal(),
	});
}
