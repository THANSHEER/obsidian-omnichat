import { App, Modal, Notice, TFile } from "obsidian";
import { FilePickerModal } from "./FilePickerModal";
import { formatAIResponseText } from "../utils";
import { t } from "../i18n";

export class SaveDestinationModal extends Modal {
	private text: string;
	private saveNoteFolder: string;
	private useDateSubfolder: boolean;
	private sourceService: string | null;

	constructor(
		app: App,
		text: string,
		saveNoteFolder: string,
		useDateSubfolder = false,
		sourceService: string | null = null,
		formatEnabled = true,
	) {
		super(app);
		this.text             = formatEnabled ? formatAIResponseText(text) : text;
		this.saveNoteFolder   = saveNoteFolder;
		this.useDateSubfolder = useDateSubfolder;
		this.sourceService    = sourceService;
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();

		contentEl.createEl("h3", { text: t("modal.saveResponse.title") });
		contentEl.createEl("p", {
			text: t("modal.saveResponse.subtitle"),
			cls: "save-dest-subtitle",
		});

		const btns = contentEl.createDiv({ cls: "save-dest-buttons" });

		const newBtn = btns.createEl("button", { text: t("modal.saveResponse.newNote"), cls: "mod-cta save-dest-btn" });
		newBtn.addEventListener("click", () => { void this.saveAsNewNote(); });

		const appendBtn = btns.createEl("button", { text: t("modal.saveResponse.appendNote"), cls: "save-dest-btn" });
		appendBtn.addEventListener("click", () => { this.appendToExisting(); });

		const cursorBtn = btns.createEl("button", { text: t("modal.saveResponse.insertCursor"), cls: "save-dest-btn" });
		cursorBtn.addEventListener("click", () => { this.insertAtCursor(); });
	}

	private insertAtCursor(): void {
		this.close();
		const editor = this.app.workspace.activeEditor?.editor;
		if (!editor) {
			new Notice(t("modal.saveResponse.noActiveNote"));
			return;
		}
		editor.replaceSelection(this.text);
		new Notice(t("modal.saveResponse.insertedCursor"));
	}

	private buildFrontmatter(now: Date): string {
		const escape = (v: string): string => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
		return `---\nsource: ${escape(this.sourceService ?? "Unknown")}\nsaved: ${escape(now.toISOString())}\n---\n\n`;
	}

	private async saveAsNewNote(): Promise<void> {
		this.close();
		try {
			const baseFolder = this.saveNoteFolder.trim() || "AI Notes";
			const now        = new Date();
			const pad        = (n: number): string => String(n).padStart(2, "0");
			const dateStr    = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
			const folder     = this.useDateSubfolder ? `${baseFolder}/${dateStr}` : baseFolder;
			if (!this.app.vault.getAbstractFileByPath(folder)) {
				await this.app.vault.createFolder(folder);
			}
			const ms3  = String(now.getMilliseconds()).padStart(3, "0");
			const name = `AI Response ${dateStr} ${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}-${ms3}`;
			const path = `${folder}/${name}.md`;
			const file = await this.app.vault.create(path, this.buildFrontmatter(now) + this.text);
			new Notice(t("modal.saveResponse.savedTo", { path: file.path }));
			const leaf = this.app.workspace.getLeaf(false);
			if (leaf) await leaf.openFile(file);
		} catch (err) {
			console.error("OmniChat: failed to save note", err);
			new Notice(t("modal.saveResponse.saveError"));
		}
	}

	private appendToExisting(): void {
		this.close();
		new FilePickerModal(this.app, (file: TFile) => void this.appendToFile(file)).open();
	}

	private async appendToFile(file: TFile): Promise<void> {
		try {
			const existing  = await this.app.vault.read(file);
			const separator = existing.trim() ? "\n\n---\n\n" : "";
			await this.app.vault.modify(file, existing + separator + this.text);
			new Notice(t("modal.saveResponse.appendedTo", { path: file.path }));
			const leaf = this.app.workspace.getLeaf(false);
			if (leaf) await leaf.openFile(file);
		} catch (err) {
			console.error("OmniChat: failed to append to note", err);
			new Notice(t("modal.saveResponse.appendError"));
		}
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
