export type UIMode = "browser" | "agent";

export type AgentWorkflowMode = "agent" | "plan" | "ask";

export type AgentEngineKey =
	| "claude-cli"
	| "antigravity-cli"
	| "codex-cli"
	| "opencode-cli"
	| "pi-cli"
	| "grok-cli"
	| "deepseek-cli"
	| "anthropic-api"
	| "openai-api"
	| "ollama"
	| "custom-cli";

export interface AgentEngineMeta {
	readonly key: AgentEngineKey;
	readonly label: string;
	readonly desc: string;
	readonly type: "cli" | "api";
	readonly icon: string;
	readonly defaultCommand?: string;
	readonly badge: string;
	readonly models?: readonly string[];
	readonly supportsMcp?: boolean;
}

export const AGENT_ENGINES: readonly AgentEngineMeta[] = [
	{
		key: "claude-cli",
		label: "Claude Code CLI",
		desc: "Autonomous coding agent CLI by Anthropic (uses Claude subscription)",
		type: "cli",
		icon: "terminal",
		defaultCommand: "claude",
		badge: "CLI Agent",
		models: ["sonnet", "opus", "haiku"],
		supportsMcp: true,
	},
	{
		key: "codex-cli",
		label: "OpenAI Codex CLI",
		desc: "Agentic coding and terminal assistant (uses ChatGPT subscription)",
		type: "cli",
		icon: "code",
		defaultCommand: "codex",
		badge: "CLI Agent",
		models: ["o3", "o4-mini", "gpt-4.1", "gpt-4o"],
		supportsMcp: true,
	},
	{
		key: "antigravity-cli",
		label: "Antigravity CLI",
		desc: "Google Deepmind agentic CLI coding assistant",
		type: "cli",
		icon: "sparkles",
		defaultCommand: "agy",
		badge: "CLI Agent",
		models: ["gemini-2.5-pro", "gemini-2.5-flash"],
		supportsMcp: true,
	},
	{
		key: "opencode-cli",
		label: "OpenCode CLI",
		desc: "Open-source terminal coding agent supporting multiple providers",
		type: "cli",
		icon: "box",
		defaultCommand: "opencode",
		badge: "CLI Agent",
		supportsMcp: true,
	},
	{
		key: "pi-cli",
		label: "Pi Agent CLI",
		desc: "Lightweight terminal coding harness by Inflection / Pi",
		type: "cli",
		icon: "cpu",
		defaultCommand: "pi",
		badge: "CLI Agent",
	},
	{
		key: "grok-cli",
		label: "Grok Build CLI",
		desc: "xAI Grok terminal coding and reasoning harness",
		type: "cli",
		icon: "zap",
		defaultCommand: "grok",
		badge: "CLI Agent",
		models: ["grok-3", "grok-3-mini"],
	},
	{
		key: "deepseek-cli",
		label: "DeepSeek Harness",
		desc: "DeepSeek terminal agentic coding harness",
		type: "cli",
		icon: "bot",
		defaultCommand: "deepseek",
		badge: "CLI Agent",
		models: ["deepseek-reasoner", "deepseek-chat"],
	},
	{
		key: "anthropic-api",
		label: "Anthropic Claude API",
		desc: "Direct API streaming with Claude models",
		type: "api",
		icon: "cpu",
		badge: "Direct API",
		models: ["claude-sonnet-4-20250514", "claude-3-7-sonnet-latest", "claude-3-5-haiku-latest"],
	},
	{
		key: "openai-api",
		label: "OpenAI / Codex API",
		desc: "Direct API streaming with GPT-4o, o3-mini or compatible endpoint",
		type: "api",
		icon: "zap",
		badge: "Direct API",
		models: ["gpt-4o", "o3-mini", "gpt-4.1"],
	},
	{
		key: "ollama",
		label: "Ollama Local API",
		desc: "Privacy-focused local LLMs running on your machine",
		type: "api",
		icon: "hard-drive",
		badge: "Local API",
	},
	{
		key: "custom-cli",
		label: "Custom Agent CLI",
		desc: "Run your own custom CLI tool, agent or script",
		type: "cli",
		icon: "play",
		defaultCommand: "",
		badge: "Custom CLI",
	},
] as const;

export interface AgentAttachment {
	id: string;
	kind: "file" | "folder" | "image" | "vault";
	name: string;
	path: string;
	content?: string;
	dataUrl?: string;
	mimeType?: string;
}

export interface AgentMessage {
	id: string;
	role: "user" | "assistant" | "system";
	content: string;
	thoughts?: string;
	tools?: {
		name: string;
		input?: string;
		output?: string;
		status: "running" | "done" | "error";
	}[];
	timestamp: number;
	engine: AgentEngineKey;
	contextFiles?: string[];
	attachments?: AgentAttachment[];
}

export interface CliDetectionResult {
	found: boolean;
	path: string;
	version?: string;
	error?: string;
}
