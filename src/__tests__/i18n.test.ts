import { describe, expect, it } from "vitest";
import { getActiveLocale, LOCALES, normalizeLocale, setLocale, SUPPORTED_LOCALES, t } from "../i18n";
import { en } from "../i18n/locales/en";
import { zhCN } from "../i18n/locales/zh-CN";

describe("i18n localization", () => {
	it("normalizes common locale variants to registered locales", () => {
		expect(normalizeLocale("en")).toBe("en");
		expect(normalizeLocale("en-US")).toBe("en");
		expect(normalizeLocale("zh")).toBe("zh-CN");
		expect(normalizeLocale("zh-cn")).toBe("zh-CN");
		expect(normalizeLocale("zh_CN")).toBe("zh-CN");
		expect(normalizeLocale("zh-Hans")).toBe("zh-CN");
		expect(normalizeLocale("zh-Hans-CN")).toBe("zh-CN");
		expect(normalizeLocale("fr-FR")).toBe("en");
	});

	it("switches active locale and interpolates variables", () => {
		setLocale("zh-CN");
		expect(getActiveLocale()).toBe("zh-CN");
		expect(t("view.mode.browser")).toBe("网页");
		expect(t("view.loading", { service: "Claude" })).toBe("正在加载 Claude…");

		setLocale("en");
		expect(getActiveLocale()).toBe("en");
		expect(t("view.mode.browser")).toBe("Web");
		expect(t("view.loading", { service: "Claude" })).toBe("Loading Claude…");
	});

	it("registers every supported locale and enforces full key and placeholder parity", () => {
		const enKeys = Object.keys(en) as Array<keyof typeof en>;
		const enKeySet = new Set<string>(enKeys);

		for (const loc of SUPPORTED_LOCALES) {
			const dict = LOCALES[loc.code];
			expect(dict).toBeDefined();
			if (!dict) continue;

			// Every key in the locale must exist in en
			for (const key of Object.keys(dict)) {
				expect(enKeySet.has(key)).toBe(true);
			}

			// Every key in en must be present, non-empty, and preserve placeholders
			for (const key of enKeys) {
				const translated = dict[key];
				expect(translated, `Missing translation for "${key}" in ${loc.code}`).toBeTruthy();
				const expectedVars = [...en[key].matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]);
				for (const v of expectedVars) {
					expect(translated, `Missing {${v}} placeholder for "${key}" in ${loc.code}`).toContain(`{${v}}`);
				}
			}
		}
		expect(Object.keys(zhCN).length).toBe(enKeys.length);
	});
});
