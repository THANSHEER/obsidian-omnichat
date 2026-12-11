import type { App } from "obsidian";
import { FileSystemAdapter } from "obsidian";
import type { AgentEngineKey, AgentWorkflowMode, CliDetectionResult } from "../types/agent";
import type { DockSettings } from "../settings";
import { resolveMcpConfigPath } from "./McpConfigService";

interface NodeChildProcessModule {
	spawn: (
		command: string,
		args: string[],
		options: {
			cwd?: string;
			env?: Record<string, string | undefined>;
			shell?: boolean | string;
			stdio?: (string | number)[];
		},
	) => NodeChildProcess;
}

type StreamChunk = Uint8Array | string;

interface NodeProcessLike {
	env?: Record<string, string | undefined>;
	platform?: string;
	getBuiltinModule?: (id: string) => unknown;
}

declare const process: NodeProcessLike | undefined;

function getNodeProcess(): NodeProcessLike | undefined {
	if (typeof window !== "undefined") {
		const winProc = (window as unknown as { process?: NodeProcessLike }).process;
		if (winProc) return winProc;
	}
	return typeof process !== "undefined" ? process : undefined;
}

function decodeChunk(chunk: StreamChunk): string {
	if (typeof chunk === "string") return chunk;
	return new TextDecoder().decode(chunk);
}

interface NodeChildProcess {
	stdout?: {
		on: (event: string, listener: (chunk: StreamChunk) => void) => void;
	};
	stderr?: {
		on: (event: string, listener: (chunk: StreamChunk) => void) => void;
	};
	stdin?: {
		write: (data: string) => void;
		end: () => void;
	};
	on: (event: string, listener: (arg: unknown) => void) => void;
	kill: (signal?: string) => boolean;
	pid?: number;
}

interface NodeFsModule {
	existsSync: (path: string) => boolean;
	statSync: (path: string) => { isFile: () => boolean };
	writeFileSync?: (path: string, data: Uint8Array) => void;
	unlinkSync?: (path: string) => void;
}

interface NodePathModule {
	join: (...paths: string[]) => string;
	delimiter: string;
}

interface NodeOsModule {
	homedir: () => string;
	platform: () => string;
	tmpdir?: () => string;
}

function getNodeRequire<T>(moduleName: string): T | null {
	try {
		if (typeof window !== "undefined") {
			const win = window as unknown as { require?: (id: string) => unknown };
			if (typeof win.require === "function") {
				return win.require(moduleName) as T;
			}
		}
		const proc = getNodeProcess();
		if (typeof proc?.getBuiltinModule === "function") {
			const mod = proc.getBuiltinModule(moduleName);
			if (mod) return mod as T;
		}
	} catch {
		// Module not accessible
	}
	return null;
}

/** Check if running inside desktop Electron with Node available. */
export function isDesktopNodeAvailable(): boolean {
	return getNodeRequire<NodeChildProcessModule>("child_process") !== null;
}

const ANSI_ESC = String.fromCharCode(0x1b);
const ANSI_ESCAPE_REGEX = new RegExp(`${ANSI_ESC}(?:[@-Z\\\\-_]|\\[[0-?]*[ -/]*[@-~])`, "g");

/** Strip ANSI control and color codes from terminal output. */
export function stripAnsiCodes(input: string): string {
	return input.replace(ANSI_ESCAPE_REGEX, "");
}

/** Build an augmented PATH environment string including standard user bin directories. */
export function getAugmentedPath(): string {
	const os = getNodeRequire<NodeOsModule>("os");
	const path = getNodeRequire<NodePathModule>("path");
	const proc = getNodeProcess();
	const home = os?.homedir() || proc?.env?.HOME || "";
	const currentPath = proc?.env?.PATH || "";
	const isWindows = (os?.platform() ?? proc?.platform) === "win32";
	const delimiter = isWindows ? ";" : ":";

	const candidateDirs: string[] = [];
	if (home) {
		if (path) {
			candidateDirs.push(path.join(home, ".local", "bin"));
			candidateDirs.push(path.join(home, ".cargo", "bin"));
			candidateDirs.push(path.join(home, "bin"));
			candidateDirs.push(path.join(home, ".npm-global", "bin"));
		} else {
			candidateDirs.push(`${home}/.local/bin`);
			candidateDirs.push(`${home}/.cargo/bin`);
			candidateDirs.push(`${home}/bin`);
		}
	}

	if (!isWindows) {
		candidateDirs.push(
			"/opt/homebrew/bin",
			"/opt/homebrew/sbin",
			"/usr/local/bin",
			"/usr/local/sbin",
			"/usr/bin",
			"/bin",
			"/usr/sbin",
			"/sbin",
		);
	}

	const seen = new Set<string>();
	const parts: string[] = [];

	for (const p of currentPath.split(delimiter)) {
		if (p.trim() && !seen.has(p)) {
			seen.add(p);
			parts.push(p);
		}
	}

	for (const dir of candidateDirs) {
		if (dir && !seen.has(dir)) {
			seen.add(dir);
			parts.push(dir);
		}
	}

	return parts.join(delimiter);
}

/** Locate an executable binary on disk or in PATH. */
export function findExecutable(binName: string, customPath?: string): string | null {
	const fs = getNodeRequire<NodeFsModule>("fs");
	const path = getNodeRequire<NodePathModule>("path");
	if (!fs || !path) return null;

	if (customPath?.trim()) {
		const target = customPath.trim();
		try {
			if (fs.existsSync(target) && fs.statSync(target).isFile()) {
				return target;
			}
		} catch {
			// Ignore access errors
		}
	}

	// If binName has path separators, check directly
	if (binName.includes("/") || binName.includes("\\")) {
		try {
			if (fs.existsSync(binName) && fs.statSync(binName).isFile()) {
				return binName;
			}
		} catch {
			return null;
		}
		return null;
	}

	const isWindows = getNodeProcess()?.platform === "win32";
	const extensions = isWindows ? [".exe", ".cmd", ".bat", ""] : [""];
	const searchPath = getAugmentedPath();
	const delimiter = isWindows ? ";" : ":";
	const dirs = searchPath.split(delimiter);

	for (const dir of dirs) {
		if (!dir.trim()) continue;
		for (const ext of extensions) {
			const candidate = path.join(dir, binName + ext);
			try {
				if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
					return candidate;
				}
			} catch {
				// Continue search
			}
		}
	}

	return null;
}

/** Detect CLI executable and test version. */
export async function detectCli(binName: string, customPath?: string): Promise<CliDetectionResult> {
	if (!isDesktopNodeAvailable()) {
		return { found: false, path: "", error: "CLI requires Obsidian desktop (Node.js environment)" };
	}

	const resolved = findExecutable(binName, customPath);
	if (!resolved) {
		return {
			found: false,
			path: customPath || binName,
			error: `Executable "${binName}" not found in PATH or standard directories.`,
		};
	}

	const cp = getNodeRequire<NodeChildProcessModule>("child_process");
	if (!cp) {
		return { found: false, path: resolved, error: "child_process module unavailable" };
	}

	return new Promise<CliDetectionResult>((resolve) => {
		try {
			const env: Record<string, string | undefined> = { ...getNodeProcess()?.env, PATH: getAugmentedPath() };
			const isWindows = getNodeProcess()?.platform === "win32";
			const proc = cp.spawn(resolved, ["--version"], {
				stdio: ["ignore", "pipe", "pipe"],
				env,
				shell: isWindows,
			});

			let stdout = "";
			let stderr = "";

			proc.stdout?.on("data", (chunk: StreamChunk) => {
				stdout += decodeChunk(chunk);
			});

			proc.stderr?.on("data", (chunk: StreamChunk) => {
				stderr += decodeChunk(chunk);
			});

			const timeout = window.setTimeout(() => {
				try {
					proc.kill();
				} catch {
					// Ignore
				}
				resolve({
					found: true,
					path: resolved,
					version: stdout.trim() || undefined,
					error: "Version check timed out",
				});
			}, 4000);

			proc.on("close", (code: unknown) => {
				window.clearTimeout(timeout);
				if (code === 0 || stdout.trim()) {
					resolve({
						found: true,
						path: resolved,
						version: stripAnsiCodes(stdout.trim()),
					});
				} else {
					resolve({
						found: true,
						path: resolved,
						error: stripAnsiCodes(stderr.trim()) || `Exited with code ${String(code)}`,
					});
				}
			});

			proc.on("error", (err: unknown) => {
				window.clearTimeout(timeout);
				resolve({
					found: false,
					path: resolved,
					error: err instanceof Error ? err.message : String(err),
				});
			});
		} catch (e) {
			resolve({
				found: false,
				path: resolved,
				error: e instanceof Error ? e.message : String(e),
			});
		}
	});
}

/** Get the working directory for CLI execution based on settings and vault. */
export function getCliWorkingDirectory(app: App, settings: DockSettings): string {
	if (settings.useVaultAsCliCwd && app.vault.adapter instanceof FileSystemAdapter) {
		return app.vault.adapter.getBasePath();
	}
	if (settings.cliWorkingDirectory?.trim()) {
		return settings.cliWorkingDirectory.trim();
	}
	if (app.vault.adapter instanceof FileSystemAdapter) {
		return app.vault.adapter.getBasePath();
	}
	return "";
}

export interface CliToolEvent {
	id: string;
	name: string;
	input?: string;
	output?: string;
	status: "running" | "done" | "error";
}

export interface CliExecutionOptions {
	app: App;
	settings: DockSettings;
	engine: AgentEngineKey;
	prompt: string;
	model?: string;
	workflowMode?: AgentWorkflowMode;
	cliSessionId?: string;
	imageAttachments?: { name: string; dataUrl: string }[];
	onChunk: (text: string) => void;
	onThoughtChunk?: (text: string) => void;
	onToolEvent?: (event: CliToolEvent) => void;
	onSessionId?: (sessionId: string) => void;
	onStderr?: (text: string) => void;
	onDone: (fullText: string) => void;
	onError: (err: string) => void;
}

export interface CliExecutionHandle {
	kill: () => void;
	write: (data: string) => void;
}

export interface ParsedCliStreamResult {
	textDeltas: string[];
	thoughtDeltas: string[];
	toolEvents: CliToolEvent[];
	finalResult?: string;
	sessionId?: string;
}

/**
 * Parse a single NDJSON line emitted by `claude --output-format stream-json --verbose`.
 * Falls back gracefully to plain text if the line is not JSON.
 */
export function parseClaudeStreamJsonLine(line: string): ParsedCliStreamResult {
	const result: ParsedCliStreamResult = {
		textDeltas: [],
		thoughtDeltas: [],
		toolEvents: [],
	};
	const trimmed = line.trim();
	if (!trimmed) return result;
	if (!trimmed.startsWith("{")) {
		result.textDeltas.push(line);
		return result;
	}

	try {
		const obj = JSON.parse(trimmed) as Record<string, unknown>;
		const type = obj.type;
		if (typeof obj.session_id === "string" && obj.session_id) {
			result.sessionId = obj.session_id;
		}

		if (type === "assistant" && obj.message && typeof obj.message === "object") {
			const msg = obj.message as { content?: unknown[] };
			if (Array.isArray(msg.content)) {
				for (const block of msg.content) {
					if (!block || typeof block !== "object") continue;
					const b = block as Record<string, unknown>;
					if (b.type === "text" && typeof b.text === "string" && b.text) {
						result.textDeltas.push(b.text);
					} else if (b.type === "thinking" && typeof b.thinking === "string" && b.thinking) {
						result.thoughtDeltas.push(b.thinking);
					} else if (b.type === "tool_use" && typeof b.name === "string") {
						const inputStr = b.input !== undefined ? JSON.stringify(b.input, null, 2) : undefined;
						result.toolEvents.push({
							id: typeof b.id === "string" ? b.id : `${b.name}-${Date.now()}`,
							name: b.name,
							input: inputStr,
							status: "running",
						});
					}
				}
			}
		} else if (type === "user" && obj.message && typeof obj.message === "object") {
			const msg = obj.message as { content?: unknown[] };
			if (Array.isArray(msg.content)) {
				for (const block of msg.content) {
					if (!block || typeof block !== "object") continue;
					const b = block as Record<string, unknown>;
					if (b.type === "tool_result" && typeof b.tool_use_id === "string") {
						let out = "";
						if (typeof b.content === "string") {
							out = b.content;
						} else if (Array.isArray(b.content)) {
							out = b.content
								.map((c) => (c && typeof c === "object" && "text" in c ? String((c as { text: unknown }).text) : ""))
								.filter(Boolean)
								.join("\n");
						}
						result.toolEvents.push({
							id: b.tool_use_id,
							name: "tool",
							output: out.slice(0, 1200),
							status: b.is_error === true ? "error" : "done",
						});
					}
				}
			}
		} else if (type === "content_block_delta" && obj.delta && typeof obj.delta === "object") {
			const delta = obj.delta as Record<string, unknown>;
			if (delta.type === "text_delta" && typeof delta.text === "string") {
				result.textDeltas.push(delta.text);
			} else if (delta.type === "thinking_delta" && typeof delta.thinking === "string") {
				result.thoughtDeltas.push(delta.thinking);
			}
		} else if (type === "result" && typeof obj.result === "string" && obj.result) {
			result.finalResult = obj.result;
		}
	} catch {
		result.textDeltas.push(line);
	}

	return result;
}

const CLI_ENGINE_BINARIES: Partial<Record<AgentEngineKey, { bin: string; pathKey: keyof DockSettings }>> = {
	"claude-cli": { bin: "claude", pathKey: "claudeCliPath" },
	"antigravity-cli": { bin: "agy", pathKey: "antigravityCliPath" },
	"codex-cli": { bin: "codex", pathKey: "codexCliPath" },
	"opencode-cli": { bin: "opencode", pathKey: "opencodeCliPath" },
	"pi-cli": { bin: "pi", pathKey: "piCliPath" },
	"grok-cli": { bin: "grok", pathKey: "grokCliPath" },
	"deepseek-cli": { bin: "deepseek", pathKey: "deepseekCliPath" },
};

/** Resolve binary name and configured custom path for a CLI engine. */
export function resolveCliEngineBinary(
	engine: AgentEngineKey,
	settings: DockSettings,
): { binName: string; customPath: string } {
	const mapped = CLI_ENGINE_BINARIES[engine];
	if (mapped) {
		const val = settings[mapped.pathKey];
		return {
			binName: mapped.bin,
			customPath: typeof val === "string" ? val : "",
		};
	}
	return { binName: "claude", customPath: settings.claudeCliPath };
}

/**
 * Construct CLI process arguments for a given engine and user prompt.
 * Ensures flags like `--output-format` appear before `-p`, and `-p` is immediately followed by the prompt.
 */
export function buildCliArgs(
	engine: AgentEngineKey,
	prompt: string,
	options: {
		dangerouslySkipPermissions?: boolean;
		cliCustomArgs?: string;
		outputFormat?: "text" | "stream-json";
		model?: string;
		workflowMode?: AgentWorkflowMode;
		mcpConfigPath?: string;
		cliSessionId?: string;
		imagePaths?: string[];
	} = {},
): string[] {
	const args: string[] = [];

	if (engine === "claude-cli" || engine === "antigravity-cli") {
		const fmt = options.outputFormat ?? "text";
		args.push("--output-format", fmt);
		if (fmt === "stream-json") {
			args.push("--verbose");
		}
		if (options.cliSessionId?.trim() && engine === "claude-cli") {
			args.push("--resume", options.cliSessionId.trim());
		}
		if (options.model?.trim()) {
			args.push("--model", options.model.trim());
		}
		if (options.workflowMode === "plan" && engine === "claude-cli") {
			args.push("--permission-mode", "plan");
		} else if (options.dangerouslySkipPermissions && options.workflowMode !== "ask") {
			args.push("--dangerously-skip-permissions");
		}
		if (options.mcpConfigPath && engine === "claude-cli") {
			args.push("--mcp-config", options.mcpConfigPath);
		}
		if (options.cliCustomArgs?.trim()) {
			const extra = options.cliCustomArgs.trim().split(/\s+/);
			args.push(...extra);
		}
		// Pass prompt attached to -p so -p does not consume other flags
		args.push("-p", prompt);
	} else if (engine === "codex-cli") {
		args.push("exec");
		if (options.cliSessionId?.trim()) {
			args.push("resume", options.cliSessionId.trim());
		}
		if (options.model?.trim()) {
			args.push("--model", options.model.trim());
		}
		if (options.workflowMode === "ask" || options.workflowMode === "plan") {
			args.push("--sandbox", "read-only");
		} else if (options.dangerouslySkipPermissions) {
			args.push("--full-auto");
		}
		if (options.imagePaths && options.imagePaths.length > 0) {
			for (const imgPath of options.imagePaths) {
				args.push("--image", imgPath);
			}
		}
		if (options.cliCustomArgs?.trim()) {
			const extra = options.cliCustomArgs.trim().split(/\s+/);
			args.push(...extra);
		}
		args.push(prompt);
	} else if (engine === "opencode-cli") {
		args.push("run");
		if (options.model?.trim()) {
			args.push("--model", options.model.trim());
		}
		if (options.cliCustomArgs?.trim()) {
			const extra = options.cliCustomArgs.trim().split(/\s+/);
			args.push(...extra);
		}
		args.push(prompt);
	} else {
		if (options.model?.trim() && (engine === "grok-cli" || engine === "deepseek-cli")) {
			args.push("--model", options.model.trim());
		}
		if (options.cliCustomArgs?.trim()) {
			const extra = options.cliCustomArgs.trim().split(/\s+/);
			args.push(...extra);
		}
		args.push(prompt);
	}

	return args;
}

/** Write attached image data URLs to temporary files so CLI agents can read them. */
function persistTempImages(images?: { name: string; dataUrl: string }[]): string[] {
	if (!images || images.length === 0) return [];
	const fs = getNodeRequire<NodeFsModule>("fs");
	const path = getNodeRequire<NodePathModule>("path");
	const os = getNodeRequire<NodeOsModule>("os");
	if (!fs?.writeFileSync || !path || !os?.tmpdir) return [];

	const savedPaths: string[] = [];
	const tmpDir = os.tmpdir();
	for (let i = 0; i < images.length; i++) {
		const img = images[i];
		if (!img?.dataUrl) continue;
		const match = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/.exec(img.dataUrl);
		if (!match) continue;
		const ext = (match[1] ?? "png").replace(/[^a-zA-Z0-9]/g, "") || "png";
		const b64 = match[2] ?? "";
		try {
			const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
			const safeBase = img.name.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/\.[^.]+$/, "") || "image";
			const outPath = path.join(tmpDir, `omnichat-${Date.now()}-${i}-${safeBase}.${ext}`);
			fs.writeFileSync(outPath, bin);
			savedPaths.push(outPath);
		} catch {
			// Skip invalid image
		}
	}
	return savedPaths;
}

/** Remove temporary image files created for a CLI invocation. */
function cleanupTempImages(paths: string[]): void {
	if (paths.length === 0) return;
	const fs = getNodeRequire<NodeFsModule>("fs");
	if (!fs?.unlinkSync) return;
	for (const p of paths) {
		try {
			if (fs.existsSync(p)) fs.unlinkSync(p);
		} catch {
			// Best-effort cleanup
		}
	}
}

/** Execute an agent CLI command with streaming output. */
export function executeCliPrompt(options: CliExecutionOptions): CliExecutionHandle {
	const {
		app,
		settings,
		engine,
		prompt,
		model,
		workflowMode,
		cliSessionId,
		imageAttachments,
		onChunk,
		onThoughtChunk,
		onToolEvent,
		onSessionId,
		onStderr,
		onDone,
		onError,
	} = options;

	if (!isDesktopNodeAvailable()) {
		onError("CLI engines are only supported on Obsidian desktop.");
		return { kill: () => {}, write: () => {} };
	}

	const cp = getNodeRequire<NodeChildProcessModule>("child_process");
	if (!cp) {
		onError("Failed to load Node child_process module.");
		return { kill: () => {}, write: () => {} };
	}

	let binName = "claude";
	let customPath = "";
	let leadingCustomArgs: string[] = [];

	if (engine === "custom-cli") {
		const parts = settings.customCliCommand.trim().split(/\s+/).filter(Boolean);
		if (parts.length === 0) {
			onError("Custom CLI command is empty. Please configure it in OmniChat settings under Agent CLI & API.");
			return { kill: () => {}, write: () => {} };
		}
		binName = parts[0] ?? "";
		leadingCustomArgs = parts.slice(1);
		customPath = "";
	} else {
		const resolved = resolveCliEngineBinary(engine, settings);
		binName = resolved.binName;
		customPath = resolved.customPath;
	}

	const resolvedBin = findExecutable(binName, customPath);
	if (!resolvedBin) {
		onError(
			`Could not find executable for "${binName}". Please install it or set its full path in OmniChat Agent Settings.`,
		);
		return { kill: () => {}, write: () => {} };
	}

	const tempImagePaths = persistTempImages(imageAttachments);
	let effectivePrompt = prompt;
	if (tempImagePaths.length > 0) {
		const imgRefs = tempImagePaths.map((p) => `- ${p}`).join("\n");
		effectivePrompt = `Attached images (saved locally for inspection):\n${imgRefs}\n\n${effectivePrompt}`;
	}
	if (workflowMode === "ask") {
		effectivePrompt = `[Mode: Ask — Answer the user's question and explain clearly without modifying vault files.]\n\n${effectivePrompt}`;
	} else if (workflowMode === "plan" && engine !== "claude-cli") {
		effectivePrompt = `[Mode: Plan — Propose a step-by-step plan first without modifying vault files.]\n\n${effectivePrompt}`;
	}

	const mcpConfigPath = resolveMcpConfigPath(app, settings) ?? undefined;
	const useStreamJson =
		engine === "claude-cli" && !settings.cliCustomArgs?.includes("--output-format");
	const args = [
		...leadingCustomArgs,
		...buildCliArgs(engine, effectivePrompt, {
			...settings,
			outputFormat: useStreamJson ? "stream-json" : "text",
			model: model ?? settings.agentModelOverrides?.[engine],
			workflowMode,
			mcpConfigPath,
			cliSessionId,
			imagePaths: tempImagePaths,
		}),
	];

	const cwd = getCliWorkingDirectory(app, settings);
	const isWindows = getNodeProcess()?.platform === "win32";

	// Environment variable injection
	const env: Record<string, string | undefined> = {
		...getNodeProcess()?.env,
		PATH: getAugmentedPath(),
	};

	if (settings.cliEnvironmentVariables?.trim()) {
		for (const line of settings.cliEnvironmentVariables.split("\n")) {
			const trimmed = line.trim();
			if (!trimmed || trimmed.startsWith("#")) continue;
			const idx = trimmed.indexOf("=");
			if (idx > 0) {
				const k = trimmed.substring(0, idx).trim();
				const v = trimmed.substring(idx + 1).trim();
				env[k] = v;
			}
		}
	}

	let accumulated = "";
	let stderrAccumulated = "";
	let stdoutBuffer = "";

	const handleStreamJsonLine = (line: string) => {
		const parsed = parseClaudeStreamJsonLine(line);
		if (parsed.sessionId) {
			onSessionId?.(parsed.sessionId);
		}
		for (const thought of parsed.thoughtDeltas) {
			onThoughtChunk?.(thought);
		}
		for (const tool of parsed.toolEvents) {
			onToolEvent?.(tool);
		}
		for (const txt of parsed.textDeltas) {
			accumulated += txt;
			onChunk(txt);
		}
		if (parsed.finalResult && accumulated.length === 0) {
			accumulated = parsed.finalResult;
			onChunk(parsed.finalResult);
		}
	};

	try {
		const proc = cp.spawn(resolvedBin, args, {
			cwd: cwd || undefined,
			env,
			shell: isWindows,
			stdio: ["pipe", "pipe", "pipe"],
		});

		proc.stdout?.on("data", (chunk: StreamChunk) => {
			const clean = stripAnsiCodes(decodeChunk(chunk));
			if (useStreamJson) {
				stdoutBuffer += clean;
				const lines = stdoutBuffer.split("\n");
				stdoutBuffer = lines.pop() ?? "";
				for (const line of lines) {
					handleStreamJsonLine(line);
				}
			} else {
				accumulated += clean;
				onChunk(clean);
			}
		});

		proc.stderr?.on("data", (chunk: StreamChunk) => {
			const clean = stripAnsiCodes(decodeChunk(chunk));
			stderrAccumulated += clean;
			if (clean.trim()) onStderr?.(clean);
		});

		proc.on("close", (code: unknown) => {
			cleanupTempImages(tempImagePaths);
			if (useStreamJson && stdoutBuffer.trim()) {
				handleStreamJsonLine(stdoutBuffer);
				stdoutBuffer = "";
			}
			if (code === 0 || accumulated.length > 0) {
				onDone(accumulated);
			} else {
				onError(stderrAccumulated.trim() || `Process exited with error code ${String(code)}`);
			}
		});

		proc.on("error", (err: unknown) => {
			cleanupTempImages(tempImagePaths);
			const msg = err instanceof Error ? err.message : String(err);
			onError(`Failed to execute "${binName}": ${msg}`);
		});

		// Close stdin so non-interactive CLI does not wait
		try {
			proc.stdin?.end();
		} catch {
			// Ignore
		}

		return {
			kill: () => {
				try {
					proc.kill("SIGINT");
				} catch {
					try {
						proc.kill();
					} catch {
						// Process already dead
					}
				}
			},
			write: (data: string) => {
				try {
					proc.stdin?.write(data);
				} catch {
					// Ignore
				}
			},
		};
	} catch (e) {
		cleanupTempImages(tempImagePaths);
		const msg = e instanceof Error ? e.message : String(e);
		onError(`Failed to launch process: ${msg}`);
		return { kill: () => {}, write: () => {} };
	}
}
