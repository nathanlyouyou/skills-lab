import fs from "node:fs";
import path from "node:path";
import { SkillsLabConfig } from "./config";

export interface SessionLogEntry {
  /**
   * 由 SessionLogger 在 add() 时自动填充；
   * 调用方无需传入，因此在类型上设为可选。
   */
  timestamp?: string;
  type: "user" | "assistant" | "tool";
  role?: string;
  message?: string;
  toolName?: string;
  toolInput?: unknown;
  toolResult?: unknown;
}

export interface SessionLog {
  id: string;
  skillName: string;
  startedAt: string;
  entries: SessionLogEntry[];
}

export class SessionLogger {
  private log: SessionLog;

  constructor(
    private readonly config: SkillsLabConfig,
    skillName: string,
    sessionId: string,
  ) {
    this.log = {
      id: sessionId,
      skillName,
      startedAt: new Date().toISOString(),
      entries: [],
    };
  }

  add(entry: SessionLogEntry): void {
    this.log.entries.push({
      ...entry,
      timestamp: new Date().toISOString(),
    });
  }

  flush(): void {
    const fileName = `${this.log.skillName}-${this.log.id}.json`;
    const filePath = path.join(this.config.logsDir, fileName);
    fs.writeFileSync(filePath, JSON.stringify(this.log, null, 2), "utf8");
  }
}

