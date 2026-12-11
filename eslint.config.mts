import obsidianmd from "eslint-plugin-obsidianmd";
import globals from "globals";
import { defineConfig, globalIgnores } from "eslint/config";
import { fileURLToPath } from "url";
import path from "path";

// All DEFAULT_BRANDS from eslint-plugin-obsidianmd, extended with this plugin's AI services.
// Keep in sync when updating eslint-plugin-obsidianmd.
const SENTENCE_CASE_BRANDS = [
	// Operating systems
	"iOS", "iPadOS", "macOS", "Windows", "Android", "Linux",
	// Obsidian
	"Obsidian", "Obsidian Sync", "Obsidian Publish",
	// Cloud storage
	"Google Drive", "Dropbox", "OneDrive", "iCloud Drive",
	// Communication
	"YouTube", "Slack", "Discord", "Telegram", "WhatsApp", "Twitter", "X",
	// Productivity
	"Readwise", "Zotero", "Excalidraw", "Mermaid",
	// Languages
	"Markdown", "LaTeX", "JavaScript", "TypeScript", "Node.js",
	// Dev tools
	"npm", "pnpm", "Yarn", "Git", "GitHub", "GitLab",
	// Other
	"Notion", "Evernote", "Roam Research", "Logseq", "Anki", "Reddit",
	"VS Code", "Visual Studio Code", "IntelliJ IDEA", "WebStorm", "PyCharm",
	// AI services, agents and browsers
	"ChatGPT", "Claude", "Claude Code", "Antigravity", "Codex", "DeepSeek", "Perplexity", "Gemini", "Grok",
	"Copilot", "Manus AI", "Kimi", "Google", "xAI", "OmniChat", "Chrome", "Ollama", "OpenAI", "Anthropic",
	"OpenCode", "Pi", "MCP", "Zen", "Sonnet", "Opus", "Haiku", "Inflection",
	"GPT-4o", "Groq", "LM Studio",
	"API", "CLI", "GUI", "JSON", "PATH", "TODOs",
	// Sibling plugins & tools
	"Mermaid Flow", "NoteFlare", "WYSIWYG",
	// Donation / Sponsor brands
	"Buy Me a Coffee",
];

export default defineConfig(
	{
		languageOptions: {
			globals: {
				...globals.browser,
			},
			parserOptions: {
				projectService: {
					allowDefaultProject: [
						'eslint.config.js',
						'eslint.config.mts',
						'manifest.json'
					]
				},
				tsconfigRootDir: path.dirname(fileURLToPath(import.meta.url)),
				extraFileExtensions: ['.json']
			},
		},
	},
	...obsidianmd.configs.recommended,
	{
		// Override sentence-case rule to include this plugin's AI service brand names.
		plugins: { obsidianmd },
		rules: {
			"obsidianmd/ui/sentence-case": ["error", {
				enforceCamelCaseLower: true,
				brands: SENTENCE_CASE_BRANDS,
			}],
		},
	},
	globalIgnores([
		"node_modules",
		"dist",
		"esbuild.config.mjs",
		"eslint.config.js",
		"version-bump.mjs",
		"versions.json",
		"main.js",
		"package.json",
		"scripts/**",
		"site/**",
		// Test infrastructure — not part of the plugin source
		"__mocks__/**",
		"src/__tests__/**",
		"vitest.config.ts",
	]),
);
