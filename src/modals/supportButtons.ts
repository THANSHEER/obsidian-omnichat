import { t } from "../i18n";

export const DEFAULT_BMC_URL = "https://www.buymeacoffee.com/thanshi26";
export const BMC_BUTTON_IMG_URL =
	"https://img.buymeacoffee.com/button-api/?text=Buy%20me%20a%20coffee&emoji=&slug=thanshi26&button_colour=5F7FFF&font_colour=ffffff&font_family=Cookie&outline_colour=000000&coffee_colour=FFDD00";

/** Extract the Buy Me a Coffee URL from manifest fundingUrl. */
export function resolveBmcUrl(funding?: string | Record<string, string>): string {
	if (typeof funding === "string" && funding.trim()) return funding;
	if (typeof funding === "object" && funding !== null) {
		const match = Object.entries(funding).find(([k]) => {
			const lower = k.toLowerCase();
			return lower.includes("coffee") || lower.includes("buymeacoffee");
		})?.[1];
		if (match) return match;
	}
	return DEFAULT_BMC_URL;
}

/** Render the Buy Me a Coffee button into containerEl. */
export function renderFundingButtons(
	containerEl: HTMLElement,
	funding?: string | Record<string, string>,
): HTMLElement {
	const bmcUrl = resolveBmcUrl(funding);
	const btnsEl = containerEl.createDiv({ cls: "oc-support-banner-btns" });

	const bmcBtn = btnsEl.createEl("a", {
		cls: "oc-support-bmc-img-link",
		href: bmcUrl,
		attr: { target: "_blank", rel: "noopener noreferrer", "aria-label": "Buy Me a Coffee" },
	});
	bmcBtn.createEl("img", {
		cls: "oc-support-bmc-img",
		attr: {
			src: BMC_BUTTON_IMG_URL,
			alt: t("settings.support.buyMeACoffee"),
			height: "36",
		},
	});
	bmcBtn.addEventListener("click", (e) => {
		e.preventDefault();
		window.open(bmcUrl, "_blank");
	});

	return btnsEl;
}
