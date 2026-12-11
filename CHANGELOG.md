# Changelog

All notable changes to OmniChat are documented in this file.

## [1.9.0] - 2026-12-11

### v1.9.0 - Minimal Copilot-Style Full-Vault Agent Workspace

Transforms OmniChat's native Agent mode into a clean, minimal, GitHub Copilot Chat-style full-vault agentic workspace with multi-CLI harness support, workflow modes, inline word-level diff previews, `@`-mentions, image attachments, MCP server support, and Zen Mode.

### New Features & Improvements

- **Minimal Copilot-Style Agent UI & Zen Mode**:
  - Redesigned `AgentChatUI` (`src/views/AgentChatUI.ts`) with borderless assistant responses, a unified bottom composer card, and hid redundant top browser chrome (`vc-context-bar`, duplicate service selector) in Agent mode (`src/views/AIChatView.ts`).
  - Added full-viewport distraction-free **Zen Mode** (`Toggle agent Zen mode` command and header toggle, `Esc` to exit).
  - Added auto-updating dismissible `Current: <note>` context chip and clean **Retry** action on assistant messages.
- **Multi-Agent CLI Harnesses, Workflow Modes & Model Switching**:
  - Added first-class presets for `opencode-cli` (`opencode`), `pi-cli` (`pi`), `grok-cli` (`grok`), and `deepseek-cli` (`deepseek`) alongside `claude-cli`, `codex-cli`, `antigravity-cli`, `anthropic-api`, `openai-api`, `ollama`, and `custom-cli`.
  - Added `Agent`, `Plan`, and `Ask` workflow modes and per-engine model selectors directly in the bottom composer.
  - Added multi-turn CLI session continuity (`--resume` / `codex exec resume`), proper `codex exec` / `opencode run` subcommands, and updated Settings auto-detect scan to check all 7 CLI binaries.
- **Seamless Note Integration, Diffs, Images & MCP**:
  - Added `@`-mention autocomplete for `@vault`, vault files, and folders, plus `/` slash commands (`/agent`, `/plan`, `/ask`, `/vault`, `/new`, `/clear`, `/compact`, `/mcp`, `/zen`).
  - Added clipboard/drag-and-drop/picker image attachments for both CLI agents (with automatic temp file cleanup) and multimodal direct APIs (`streamAnthropic`, `streamOpenAI`, `streamOllama`).
  - Added word-level diff previews (`src/utils/wordDiff.ts`) on file-edit tool cards with **Open** and **Revert** actions.
  - Added Model Context Protocol (MCP) discovery (`.mcp.json` + settings) via `McpConfigService` and an interactive `McpServersModal`.
- **Codebase Cleanup**:
  - Removed dead `src/views/OllamaChatUI.ts`, unused `agent.ollama.*` i18n keys, legacy `defaultService` migration shim, and ~400+ lines of dead `.ollama-*` and old `.agent-*` CSS rules.
  - Added `chats.json` to `.gitignore`.

## [1.8.4] - 2026-12-09

### v1.8.4 - GitHub Issues, GitHub Pages Site & Post-Update Changelog UI

Removes all external `geekstash.dev` form/API references, routes bug reports and feature requests directly to GitHub Issues, adds a static GitHub Pages site (`site/`), and refreshes the post-update changelog modal with Buy Me a Coffee support.

### Improvements & Changes

- **GitHub Issues & Zero External Forms**:
  - Removed `FeedbackModal`, `FeatureRequestModal`, `UninstallFeedbackModal`, and the `uninstallPlugin` monkey-patch in `src/main.ts`.
  - Replaced `geekstash.dev` form links in Settings and the post-update modal with `GitHubIssueModal` and `githubIssueUrl()` (`src/feedback/constants.ts`).
  - Updated `PRIVACY.md`, `README.md`, and `CLAUDE.md` to reflect zero author-operated backend calls.
- **GitHub Pages Site (`site/` & `.github/workflows/pages.yml`)**:
  - Added a `brief2motion`-powered landing page (`site/index.html`), static `site/changelog.html`, and `site/privacy.html`, deployed automatically to GitHub Pages.
- **Post-Update Changelog UI & Buy Me a Coffee**:
  - Redesigned `UpdateNotesModal` (`src/modals/UpdateNotesModal.ts`, `styles.css`) with a cleaner header, release date badge, `Full changelog →` link, and a dedicated Buy Me a Coffee support card (`src/modals/supportButtons.ts`).
  - Replaced Ko-fi and GitHub Sponsors across `manifest.json`, `.github/FUNDING.yml`, `README.md`, Settings, and `site/` with Buy Me a Coffee (`thanshi26`).
- **Maintenance**:
  - Updated compatible dev dependencies (`@types/node`, `esbuild`, `tslib`, `typescript-eslint`) with 0 `npm audit` vulnerabilities.

## [1.8.3] - 2026-12-07

### v1.8.3 - Complete Simplified Chinese Localization & Security/Lint Updates

Completes Simplified Chinese (`zh-CN`) localization across all remaining modals, commands, menus, views, and settings (Issue #34), and resolves all `npm audit` dependency vulnerabilities.

### Localization

- **Complete Simplified Chinese (`zh-CN`) Coverage ([#34](https://github.com/THANSHEER/obsidian-omnichat/issues/34))**:
  - Expanded `src/i18n/locales/en.ts` and `src/i18n/locales/zh-CN.ts` with all previously unlocalized UI strings (269+ strings from the Issue #34 community translation update plus Agent/CLI/diagnostic entries).
  - Wired `t(...)` across all 12 modals (`WelcomeModal`, `UpdateNotesModal`, `SaveDestinationModal`, `OAuthLoginModal`, `ContextSearchModal`, `FilePickerModal`, `FolderPickerModal`, `FeedbackModal`, `FeatureRequestModal`, `UninstallFeedbackModal`, `GitHubIssueModal`, `siblingPlugins`), command palette & context menus (`src/commands/index.ts`, `src/main.ts`), views (`AIChatView`, `AgentChatUI`, `OllamaChatUI`), and `settings.ts`.
  - Replaced per-call `RegExp` construction in `t()` with `String.prototype.replaceAll` and added `"zh-hans-cn"` locale alias support.
  - Upgraded `src/__tests__/i18n.test.ts` to enforce 100% key and `{placeholder}` parity across all registered locales.

### Fixes & Maintenance

- **Security & Dependencies**:
  - Upgraded `eslint-plugin-obsidianmd` to `0.6.0` and added a `minimatch` (`^11.0.10`) override in `package.json`, bringing `npm audit` to 0 vulnerabilities.
- **Lint & Code Quality**:
  - Updated `eslint.config.mts` to use `defineConfig` from `eslint/config` and include `eslint.config.mts` in `allowDefaultProject`.
  - Updated `getCleanUserAgent` and `getFirefoxUserAgent` in `src/utils.ts` to rely on Obsidian's `Platform` API (`obsidianmd/platform`).
  - Replaced static `setCssProps({ height: "auto" })` in `src/views/AgentChatUI.ts` with `style.removeProperty("height")` (`obsidianmd/no-static-styles-assignment`).
  - Updated `CLAUDE.md` module layout and command documentation.

## [1.8.2] - 2026-11-25

### v1.8.2 - Obsidian Review Compliance & Release Asset Cleanup

Resolves all Obsidian Plugin Review lint/security findings and streamlines release assets.

### Fixes & Improvements

- **Agent CLI Service (`src/services/AgentCliService.ts`)**:
  - Removed the `new Function(...)` dynamic `require` fallback and its `eslint-disable` directive.
  - Replaced the control-character regex literal with a `String.fromCharCode(0x1b)`-constructed `RegExp` in `stripAnsiCodes()`, removing the `no-control-regex` disable directive.
  - Replaced untyped `Buffer` and global `process` references with `Uint8Array | string` (`TextDecoder`) and typed `NodeProcessLike` accessors to eliminate all `@typescript-eslint/no-unsafe-*` and unresolved type warnings.
- **Settings (`src/settings.ts`)**:
  - Removed the disallowed `obsidianmd/ui/sentence-case` disable directive and updated the CLI environment variables placeholder to sentence case.
- **Release Workflow (`.github/workflows/release.yml`)**:
  - Removed extra `.zip` and `.zip.sha256` release assets so releases only include `main.js`, `manifest.json`, and `styles.css`.

## [1.8.1] - 2026-11-25

### v1.8.1 - Pop-out Window Stability & Multi-Language i18n Support (zh-CN)

Resolves the detached pop-out window crash (Issue #33) and introduces a flexible multi-language localization system with Simplified Chinese (`zh-CN`) support (Issue #32).

### Fixes & Improvements

- **Pop-Out Window Crash Fix ([#33](https://github.com/THANSHEER/obsidian-omnichat/issues/33))**:
  - Tears down the embedded `<webview>` cleanly on tab `dragstart` (while preserving the current URL) and restores it on `dragend` if the drag is cancelled in the same window.
  - Registers `onWindowMigrated` on `contentEl` to remount the `<webview>` cleanly in the destination `BrowserWindow` instead of reparenting a live Chromium `GuestView` across windows.
  - Uses the view's own `Window` context (`this.contentEl.win ?? activeWindow`) for timers and external links in pop-out windows.

### New Features

- **Flexible Multi-Language Support & Simplified Chinese (`zh-CN`) ([#32](https://github.com/THANSHEER/obsidian-omnichat/issues/32))**:
  - Added an extensible `src/i18n/` localization registry (`t(key, vars?)`, `setLocale()`, `SUPPORTED_LOCALES`) with automatic Obsidian language detection and English fallback so new languages can be added easily.
  - Added **Simplified Chinese (`zh-CN`)** translations (contributed by [@imaginator-ycf](https://github.com/imaginator-ycf), credited in `README.md`).
  - Added a **Language** selector (`Auto (follow Obsidian)`, `English`, `简体中文`) under **Settings → General**.

## [1.8.0] - 2026-11-25

### v1.8.0 - Obsidian-Native UI Overhaul, Live Webview Theme Sync & Agent CLI Enhancements

Brings a cohesive, Obsidian-native look and feel across both embedded web AI services and the local CLI/API Agent GUI, plus PR #31's webview load watchdog and recovery.

### New Features & UI Improvements

- **Obsidian-Native Design System**: Replaced custom translucent glass overrides and hardcoded palettes with Obsidian's native CSS variables (`--background-primary`, `--background-secondary`, `--background-modifier-border`, `--interactive-accent`, `--font-interface`, `--font-monospace`).
- **Live Webview Theme Adaptation**: Added `WebviewThemeService` and an **Adapt web AI theme to Obsidian** setting (enabled by default in **Settings → Browser AI**) that syncs Obsidian's active color palette and scrollbars into embedded web AI services (ChatGPT, Claude, Gemini, DeepSeek, Perplexity) and updates live on `css-change`.
- **Browser Toolbar & Response Extraction**: Replaced emoji toolbar labels with Lucide icons, added **Back**, **Forward**, and **Open in default browser** controls, and added best-effort extraction of the latest assistant response when saving without a selection.
- **Structured CLI Streaming & Tool Call Cards**: Upgraded `claude-cli` to `--output-format stream-json --verbose` with collapsible **Tool Call cards** (`running` / `done` / `error`), collapsible **CLI diagnostics (stderr)** blocks, throttled live Markdown rendering during streaming, a live elapsed timer, and inline Ollama model / CLI permission controls.

### Fixes & Improvements (PR #31 — Webview Load Watchdog & Recovery)

- **Listener registration before first load**: `mountWebview()` now attaches all
  webview event listeners *before* assigning `src`. The initial load starts as soon as
  `src` is set, so events fired during that first load (`did-start-loading`,
  `did-fail-load`, …) could previously be missed, leaving the spinner running and the
  fallback never appearing.
- **Load watchdog**: a new 25-second watchdog arms on `did-start-loading` and is cleared
  on `dom-ready` / `did-stop-loading` / `did-fail-load`. If a load never completes
  (network stall, proxy interference, hung renderer) the panel leaves the loading state
  and shows the fallback with a reason instead of spinning indefinitely.
- **Renderer crash recovery**: `render-process-gone` is now handled — a crashed webview
  renderer shows the failure state instead of a dead spinner. The event never fires
  `did-fail-load`, so it previously had no user-visible outcome.
- **Reload button in the fallback**: the failure panel now includes a `Reload` button
  (and the failure reason), so recovery no longer requires reloading the whole view.
  `reloadWebview()` also re-arms the watchdog and hides the fallback.
- **Timer cleanup**: the watchdog is cleared in `onClose()`, `destroyWebview()` and
  before re-arming, so no timer outlives the view.

---

## [1.7.5] - 2026-09-18

### v1.7.5 - Perplexity Scrolling & Scrollbar Enhancements

Resolves scrolling issues in Perplexity by restoring visible scrollbars, fixing mouse wheel event propagation, and ensuring chats are fully scrollable to the bottom.

### Fixes & Improvements

- **Perplexity & Webview Scroll Restoration**: Fixed issue #29 where Perplexity displayed no scrollbar and would not scroll with the mouse wheel or reach the bottom of long conversations.
- **Visible Scrollbars**: Automatically injects styling to override sites that hide scrollbars via `::-webkit-scrollbar { display: none }` or `scrollbar-width: none`, ensuring a sleek, draggable scrollbar is always accessible.
- **Mouse Wheel Scroll Fallback**: Injected an automated wheel listener in embedded webviews that detects when wheel events occur over non-scrollable headers, sticky query bars, or backdrops, seamlessly routing the scroll delta to the active conversation container.
- **Scroll Chaining Prevention**: Added `overscroll-behavior: contain` to webview browser frames and hosts to prevent gestures from chaining into Obsidian's workspace leaves.
- **Chat Bottom Clearance**: Added bottom padding clearance for chat containers so the bottom of responses is never obscured behind floating prompt input bars.
- **Hover Focus Handling**: Automatically focuses the webview when hovering or scrolling over the embedded panel so wheel events are immediately captured by the guest page.

---

**How to Update:** Install from Obsidian Community Plugins.

No breaking changes.

## [1.7.4] - 2026-08-31

### v1.7.4 - Secure Google Login via Firefox User-Agent

Bypasses the "This browser may not be secure" block during Google OAuth sign-in by using a Firefox User-Agent specifically for Google accounts and authentication URLs.

### Fixes

- **Google OAuth Firefox Bypass**: Added an automatic Firefox User-Agent spoofing strategy specifically for Google authentication URLs (e.g. `accounts.google.com` and `myaccount.google.com`) and stripped Chrome Client Hints (`sec-ch-ua` headers) on these requests to bypass Google's embedded browser restrictions.

---

**How to Update:** Install from Obsidian Community Plugins.

No breaking changes.

## [1.7.3] - 2026-08-24

### v1.7.3 - Seamless Google Sign-In & Browser Emulation

Fixes authentication issues with Google Sign-In on Perplexity, ChatGPT, and other AI services by providing full desktop Chrome emulation and dedicated OAuth flow handling.

### Improvements & Fixes

- **Google Sign-In & OAuth Fix**: Added dedicated OAuth popup handling that keeps the active chat session intact while completing login in a shared-session modal.
- **Authentic Chrome Emulation**: Injected genuine Chrome Client Hints (`sec-ch-ua`, `sec-ch-ua-mobile`, `sec-ch-ua-platform`) and runtime environment properties to prevent `disallowed_useragent` (403) blocks.
- **Custom User-Agent & Session Tools**: Added advanced settings to customize the User-Agent string and easily clear browser cookies/cache.

---

**How to Update:** Install from Obsidian Community Plugins.

No breaking changes.

## [1.7.2] - 2026-08-20

### v1.7.2 - Review & Linter Compliance

Fixes and improvements to meet Obsidian community plugin review guidelines.

### Fixes

- Replaced element creation helper with `createSpan` in the welcome modal to adhere to Obsidian DOM conventions
- Removed rule disable comment and updated webview User-Agent detection to conform with Obsidian platform review checks

---

**How to Update:** Install from Obsidian Community Plugins.

No breaking changes.

## [1.7.1] - 2026-08-19

### v1.7.1 - Maintenance & Quality Improvements

Quality improvements and automated validation to ensure smooth community releases.

### Improvements

- Added automated Obsidian manifest, security, and release asset validation
- Enhanced continuous integration workflows across all branches

---

**How to Update:** Install from Obsidian Community Plugins.

No breaking changes.

## [1.7.0] - 2026-08-19

### v1.7.0 - Open Source License Update

OmniChat is now officially licensed under the MIT License.

### Improvements

- Updated the repository license from Apache 2.0 to MIT for simpler and broader open-source use

---

**How to Update:** Install from Obsidian Community Plugins.

No breaking changes.

## [1.6.0] - 2026-08-16

### v1.6.0 - Feedback, Onboarding, and Update Notes

A new way to tell us what's working (or not), a friendlier first run, and a heads-up on what changed after every update.

### Features

- Added a Feedback section in settings to send general feedback, request a feature, or share uninstall feedback anytime
- Added an optional survey when you uninstall OmniChat (not shown when you only disable it)
- Added a short welcome tour the first time you open OmniChat
- OmniChat now shows what's new after updating to a new version

### Improvements

- OmniChat now presents itself to AI sites using your actual operating system and browser version for more reliable sign-ins
- Added screen reader labels to the context toolbar buttons
- Context and template menus feel snappier

### Fixes

- Fixed the service selector occasionally losing your selection when settings changed

---

**How to Update:** Install from Obsidian Community Plugins.

No breaking changes.

## [1.5.1] - 2026-07-19

### v1.5.1 - Stability Fixes

Small fixes to keep the sidebar running smoothly.

### Fixes

- Fixed the AI panel and Ollama sometimes sharing the same view unexpectedly
- Improved overall stability and security

---

**How to Update:** Install from Obsidian Community Plugins.

No breaking changes.

## [1.5.0] - 2026-07-19

### v1.5.0 - Native Ollama Support

You can now chat with your local Ollama models right alongside the other AI services.

### Features

- Built-in support for Ollama, with its own dedicated view
- Added a setting to customize the Ollama API URL, for remote or custom-port setups

---

**How to Update:** Install from Obsidian Community Plugins.

No breaking changes.

## [1.4.2] - 2026-06-21

### v1.4.2 - Smarter Saving

Saving AI responses to your notes is now easier and cleaner.

### Features

- AI responses can automatically clean up into proper tables and code blocks when saved
- Insert an AI response directly at your cursor as a new save option
- Saved notes now record which AI service and date they came from
- Save the current AI response from the command palette

### Improvements

- Searching notes for context now loads faster

---

**How to Update:** Install from Obsidian Community Plugins.

No breaking changes.

## [1.4.0] - 2026-06-12

### v1.4.0 - New Template Options and Safer Clearing

Prompt templates got smarter, and clearing your context is now harder to do by accident.

### Features

- Two new template variables to auto-insert a note's path or its tags
- Clear all context straight from the command palette
- Choose which AI service opens by default in the split panel

### Improvements

- Clearing all context now asks for confirmation first, so you don't lose your list by accident

### Fixes

- Fixed duplicate custom services being added silently
- Fixed saved files overwriting each other when saved quickly in a row
- Fixed a confusing message when cycling services with none enabled
- Fixed the context size label showing the wrong units
- Fixed the plugin showing an incorrect browser identity to AI sites

---

**How to Update:** Install from Obsidian Community Plugins.

No breaking changes.

## [1.3.1] - 2026-06-06

### v1.3.1 - Under-the-Hood Fixes

Small reliability improvements to how AI services are handled.

### Fixes

- Improved reliability when switching between AI services

---

**How to Update:** Install from Obsidian Community Plugins.

No breaking changes.

## [1.3.0] - 2026-06-06

### v1.3.0 - Renamed to OmniChat

The plugin is now officially called OmniChat everywhere you see it.

### Improvements

- Renamed from "AI Portal" to "OmniChat" throughout the plugin

### Fixes

- Fixed leftover "AI Portal" text in the ribbon icon and notifications
- Fixed a naming mismatch that caused a warning in the Obsidian plugin store

### Security

- Resolved underlying security vulnerabilities in the plugin's build tools

---

**How to Update:** Install from Obsidian Community Plugins.

No breaking changes.

## [1.2.0] - 2026-05-27

### v1.2.0 - Templates, Split View, and Copilot Support

One of the biggest updates yet: one-click prompts, a side-by-side view, and finer control over what you send as context.

### Features

- One-click prompt templates you can trigger from settings
- Open two AI services at once with the new split panel
- Added support for Copilot, Manus, and Kimi
- Auto-add the current note to context when the panel opens
- Strip note formatting before sending it as context
- Auto-clear context after each send
- Add custom text before every context send
- Set a maximum size limit for context sends
- Cycle through your enabled AI services with a command (assignable to a hotkey)

### Improvements

- Smaller, faster plugin after trimming extra dependencies

### Security

- Fixed a security issue that could let unsafe web addresses load in the panel

---

**How to Update:** Install from Obsidian Community Plugins.

No breaking changes.

## [1.1.2] - 2026-05-22

### v1.1.2 - Fixed Sidebar Height

The AI panel now properly fills the sidebar again.

### Fixes

- Fixed the AI panel collapsing into a small box instead of filling the sidebar
- Removed extra empty space above the service selector

---

**How to Update:** Install from Obsidian Community Plugins.

No breaking changes.

## [1.1.1] - 2026-05-22

### v1.1.1 - Layout Polish

Continued layout cleanup for the sidebar.

### Fixes

- Fixed remaining spacing and alignment issues in the sidebar

---

**How to Update:** Install from Obsidian Community Plugins.

No breaking changes.

## [1.1.0] - 2026-05-21

### v1.1.0 - Fixed Display Issues

Cleaned up layout problems that appeared after the first release.

### Features

- Right-click context menu support
- A command to toggle the AI panel on and off

### Fixes

- Fixed the AI panel not filling the full sidebar height
- Fixed toolbar buttons stacking vertically instead of staying in a row

---

**How to Update:** Install from Obsidian Community Plugins.

No breaking changes.

## [1.0.0] - 2026-05-21

### v1.0.0 - OmniChat Launches

Bring your favorite AI chat sites into Obsidian's sidebar, and send your notes straight into them without leaving the app.

### Features

- Chat with ChatGPT, Claude, DeepSeek, Perplexity, Gemini, or Grok, each toggled on or off individually
- Send selected text to your AI with one command
- Add the current note, all open tabs, any note, or a whole folder as context
- Prepend a custom instruction to every context send
- Optionally clear context automatically after each send
- Choose which AI opens by default
- Context selections are remembered across restarts
- Keeps your AI session fresh with an optional idle refresh
- Sidebar can reopen automatically when Obsidian starts

---

**How to Update:** Install from Obsidian Community Plugins.

No breaking changes. This is an unofficial plugin, not affiliated with OpenAI, Anthropic, Google, xAI, DeepSeek, or Perplexity. No API keys, no backend, no data collection.
