import type { AgentEngineKey, AgentMessage, AgentWorkflowMode } from "./agent";

export interface ChatSession {
	id: string;
	title: string;
	createdAt: number;
	updatedAt: number;
	engine: AgentEngineKey;
	mode?: AgentWorkflowMode;
	model?: string;
	cliSessionId?: string;
	messages: AgentMessage[];
	askVaultEnabled?: boolean;
}

export interface ChatHistoryStore {
	version: number;
	activeSessionId: string | null;
	sessions: ChatSession[];
}
