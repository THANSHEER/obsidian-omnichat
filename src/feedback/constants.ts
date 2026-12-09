export const GITHUB_REPO = "THANSHEER/obsidian-omnichat";

export const PAGES_BASE_URL = "https://thansheer.github.io/obsidian-omnichat";

export type GitHubIssueTemplate = "bug_report" | "feature_request";

/** Build the GitHub new-issue URL, optionally pre-selecting an issue template. */
export function githubIssueUrl(template?: GitHubIssueTemplate): string {
	const base = `https://github.com/${GITHUB_REPO}/issues/new`;
	return template ? `${base}?template=${template}.md` : base;
}
