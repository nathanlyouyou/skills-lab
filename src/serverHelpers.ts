import fs from "node:fs";
import path from "node:path";
import { SkillsLabConfig } from "./config";

export interface ChatHistoryItem {
  role: string;
  content: string;
}

/** 统一打点日志，便于排查；输出到 stdout，可重定向到 logs/server.log */
export function log(tag: string, msg: string, data?: Record<string, unknown>): void {
  const ts = new Date().toISOString();
  const extra = data != null ? ` ${JSON.stringify(data)}` : "";
  console.log(`[${ts}] [${tag}] ${msg}${extra}`);
}

export function getArtifactsDir(config: SkillsLabConfig, skillName: string, sessionId: string): string {
  const root = path.join(config.logsDir, "artifacts", skillName, sessionId);
  if (!fs.existsSync(root)) fs.mkdirSync(root, { recursive: true });
  return root;
}

export function safeSegment(name: string): boolean {
  return /^[a-zA-Z0-9._-]+$/.test(name) && !name.includes("..");
}

export function buildSystemPrompt(markdownBody: string): string {
  return [
    "你是一个根据 Skill 文档工作的助手。",
    "下面是该 Skill 的说明文档（来自 SKILL.md）：",
    "----- SKILL DOCUMENT START -----",
    markdownBody,
    "----- SKILL DOCUMENT END -----",
    "根据文档描述的职责来回答用户问题。",
  ].join("\n");
}

export function parseChatHistory(raw: unknown): ChatHistoryItem[] {
  if (Array.isArray(raw)) return raw.filter(isHistoryItem);
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isHistoryItem) : [];
  } catch {
    return [];
  }
}

function isHistoryItem(value: unknown): value is ChatHistoryItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<ChatHistoryItem>;
  return typeof item.role === "string" && typeof item.content === "string";
}
