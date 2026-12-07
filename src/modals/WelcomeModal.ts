import { App, Modal, sanitizeHTMLToDom, setIcon } from "obsidian";
import type AIChatPlugin from "../main";
import { t, type LocaleKey } from "../i18n";

interface OnboardingFeature {
	icon: string;
	titleKey: LocaleKey;
	descKey: LocaleKey;
}

const ONBOARDING_FEATURES: OnboardingFeature[] = [
	{
		icon: "layout-grid",
		titleKey: "modal.welcome.feat.switchTitle",
		descKey: "modal.welcome.feat.switchDesc",
	},
	{
		icon: "text-select",
		titleKey: "modal.welcome.feat.selectionTitle",
		descKey: "modal.welcome.feat.selectionDesc",
	},
	{
		icon: "folder-open",
		titleKey: "modal.welcome.feat.contextTitle",
		descKey: "modal.welcome.feat.contextDesc",
	},
	{
		icon: "save",
		titleKey: "modal.welcome.feat.saveTitle",
		descKey: "modal.welcome.feat.saveDesc",
	},
	{
		icon: "columns",
		titleKey: "modal.welcome.feat.splitTitle",
		descKey: "modal.welcome.feat.splitDesc",
	},
	{
		icon: "link",
		titleKey: "modal.welcome.feat.customTitle",
		descKey: "modal.welcome.feat.customDesc",
	},
];

/** Official OmniChat logo SVG (from assests/logo.svg), without SVG filters stripped by sanitizeHTMLToDom. */
const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 80 80" fill="none" class="oc-modal-logo" aria-hidden="true">
  <defs>
    <radialGradient id="wm-omniGlow" cx="0.5" cy="1.3" r="0.9">
      <stop offset="0%" stop-color="rgb(139,92,246)"/>
      <stop offset="100%" stop-color="rgb(139,92,246)" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="wm-omniSheen" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="rgb(255,255,255)" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="rgb(0,0,0)" stop-opacity="0.18"/>
    </linearGradient>
    <clipPath id="wm-omniTile"><rect width="80" height="80" rx="16"/></clipPath>
  </defs>
  <g clip-path="url(#wm-omniTile)">
    <rect width="80" height="80" fill="rgb(131,94,238)"/>
    <rect width="80" height="80" fill="url(#wm-omniSheen)" opacity="0.5"/>
    <rect width="80" height="80" fill="url(#wm-omniGlow)"/>
  </g>
  <rect x="0.5" y="0.5" width="79" height="79" rx="15.5" fill="none"
        stroke="rgb(255,255,255)" stroke-opacity="0.1" stroke-width="1"/>
  <g transform="translate(20 20) scale(1.66667)"
     fill="none" stroke="#ffffff" stroke-width="2"
     stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 8V4H8"/>
    <rect width="16" height="12" x="4" y="8" rx="2"/>
    <path d="M2 14h2"/>
    <path d="M20 14h2"/>
    <path d="M15 13v2"/>
    <path d="M9 13v2"/>
  </g>
</svg>`;

/**
 * First-run welcome / feature tour. Shown once when lastSeenVersion is empty.
 */
export class WelcomeModal extends Modal {
	private plugin: AIChatPlugin;
	private step = 0;

	constructor(app: App, plugin: AIChatPlugin) {
		super(app);
		this.plugin = plugin;
	}

	onOpen(): void {
		this.modalEl.addClass("oc-welcome-modal-el");
		this.renderStep();
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private renderStep(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("oc-feedback-modal");
		contentEl.addClass("oc-welcome-modal");

		if (this.step === 0) {
			this.renderWelcome();
		} else {
			this.renderFeatures();
		}
	}

	private renderWelcome(): void {
		const { contentEl } = this;

		const hero = contentEl.createDiv({ cls: "oc-welcome-hero" });

		// Plugin logo at the top
		const logoWrap = hero.createDiv({ cls: "oc-modal-logo-wrap" });
		logoWrap.appendChild(sanitizeHTMLToDom(LOGO_SVG));

		hero.createEl("h2", { text: t("modal.welcome.title") });
		hero.createEl("p", {
			text: t("modal.welcome.subtitle"),
			cls: "oc-feedback-lead",
		});

		const actions = contentEl.createDiv({ cls: "oc-feedback-actions" });
		const laterBtn = actions.createEl("button", { text: t("modal.welcome.maybeLater") });
		laterBtn.addEventListener("click", () => this.close());

		const nextBtn = actions.createEl("button", { text: t("modal.welcome.seeWhatsInside"), cls: "mod-cta" });
		nextBtn.addEventListener("click", () => {
			this.step = 1;
			this.renderStep();
		});
	}

	private renderFeatures(): void {
		const { contentEl } = this;

		// Logo at the top of features step too
		const logoWrap = contentEl.createDiv({ cls: "oc-modal-logo-wrap" });
		logoWrap.appendChild(sanitizeHTMLToDom(LOGO_SVG));

		contentEl.createEl("h3", { text: t("modal.welcome.whatYouCanDo") });
		contentEl.createEl("p", {
			text: t("modal.welcome.featuresLead"),
			cls: "oc-feedback-lead",
		});

		const list = contentEl.createDiv({ cls: "oc-welcome-features" });
		for (const feature of ONBOARDING_FEATURES) {
			const row = list.createDiv({ cls: "oc-welcome-feature" });
			const iconEl = row.createDiv({ cls: "oc-welcome-feature-icon" });
			setIcon(iconEl, feature.icon);
			const text = row.createDiv({ cls: "oc-welcome-feature-text" });
			text.createEl("strong", { text: t(feature.titleKey) });
			text.createSpan({ text: t(feature.descKey) });
		}

		const tip = contentEl.createDiv({ cls: "oc-welcome-tip" });
		tip.createEl("strong", { text: t("modal.welcome.tipLabel") });
		tip.createSpan({
			text: t("modal.welcome.tipText"),
		});

		const actions = contentEl.createDiv({ cls: "oc-feedback-actions" });
		const backBtn = actions.createEl("button", { text: t("common.back") });
		backBtn.addEventListener("click", () => {
			this.step = 0;
			this.renderStep();
		});

		const closeBtn = actions.createEl("button", { text: t("common.close") });
		closeBtn.addEventListener("click", () => this.close());

		const startBtn = actions.createEl("button", { text: t("modal.welcome.openOmniChat"), cls: "mod-cta" });
		startBtn.addEventListener("click", () => {
			this.close();
			void this.plugin.activateView();
		});
	}
}
