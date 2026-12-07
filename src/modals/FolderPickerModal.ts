import { App, FuzzySuggestModal, TAbstractFile, TFolder } from "obsidian";
import { t } from "../i18n";

export class FolderPickerModal extends FuzzySuggestModal<TFolder> {
	private onSelect: (folder: TFolder) => void;

	constructor(app: App, onSelect: (folder: TFolder) => void) {
		super(app);
		this.onSelect = onSelect;
		this.setPlaceholder(t("modal.picker.foldersPlaceholder"));
	}

	getItems(): TFolder[] {
		const folders: TFolder[] = [];
		const traverse = (item: TAbstractFile): void => {
			if (item instanceof TFolder) {
				folders.push(item);
				for (const child of item.children) {
					traverse(child);
				}
			}
		};
		traverse(this.app.vault.getRoot());
		return folders;
	}

	getItemText(folder: TFolder): string {
		return folder.isRoot() ? t("modal.picker.vaultRoot") : folder.path;
	}

	onChooseItem(folder: TFolder): void {
		this.onSelect(folder);
	}
}
