import { App, Modal } from "obsidian";
import { productFormSiteUrl } from "../feedback/constants";
import { t } from "../i18n";

/**
 * Feature requests are submitted on the Geekstash website, not inside the
 * plugin (see CLAUDE.md — plugins must not call the Worker API or embed
 * Turnstile). This modal just confirms before handing off to the browser.
 */
export class FeatureRequestModal extends Modal {
	constructor(app: App) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("oc-feedback-modal");

		contentEl.createEl("h3", { text: t("modal.featureRequest.title") });
		contentEl.createEl("p", {
			text: t("modal.featureRequest.lead"),
			cls: "oc-feedback-lead",
		});

		const actions = contentEl.createDiv({ cls: "oc-feedback-actions" });
		const cancelBtn = actions.createEl("button", { text: t("common.cancel") });
		cancelBtn.addEventListener("click", () => this.close());

		const openBtn = actions.createEl("button", { text: t("modal.featureRequest.openBtn"), cls: "mod-cta" });
		openBtn.addEventListener("click", () => {
			window.open(productFormSiteUrl("feature-request"), "_blank");
			this.close();
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
