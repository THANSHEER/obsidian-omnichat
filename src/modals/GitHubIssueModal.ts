import { App, Modal, setIcon } from "obsidian";
import { GITHUB_REPO } from "../feedback/constants";
import { t, type LocaleKey } from "../i18n";

const ISSUE_TYPES: readonly {
	icon: string;
	labelKey: LocaleKey;
	descKey: LocaleKey;
	template: string;
}[] = [
	{
		icon: "bug",
		labelKey: "modal.githubIssue.bugLabel",
		descKey: "modal.githubIssue.bugDesc",
		template: "bug_report",
	},
	{
		icon: "lightbulb",
		labelKey: "modal.githubIssue.featureLabel",
		descKey: "modal.githubIssue.featureDesc",
		template: "feature_request",
	},
];

/** Opens a GitHub new-issue page with the appropriate template pre-selected. */
export class GitHubIssueModal extends Modal {
	constructor(app: App) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("oc-feedback-modal");
		contentEl.addClass("oc-issue-modal");

		contentEl.createEl("h3", { text: t("modal.githubIssue.title") });
		contentEl.createEl("p", {
			text: t("modal.githubIssue.lead"),
			cls: "oc-feedback-lead",
		});

		const cards = contentEl.createDiv({ cls: "oc-issue-cards" });

		for (const type of ISSUE_TYPES) {
			const card = cards.createDiv({ cls: "oc-issue-card" });

			const iconEl = card.createDiv({ cls: "oc-issue-card-icon" });
			setIcon(iconEl, type.icon);

			const textEl = card.createDiv({ cls: "oc-issue-card-text" });
			textEl.createEl("strong", { text: t(type.labelKey) });
			textEl.createSpan({ text: t(type.descKey) });

			card.addEventListener("click", () => {
				const url = `https://github.com/${GITHUB_REPO}/issues/new?template=${type.template}.md`;
				window.open(url, "_blank");
				this.close();
			});
		}

		const actions = contentEl.createDiv({ cls: "oc-feedback-actions" });
		const cancelBtn = actions.createEl("button", { text: t("common.cancel") });
		cancelBtn.addEventListener("click", () => this.close());
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
