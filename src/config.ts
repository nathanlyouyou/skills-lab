import path from "node:path";
import fs from "node:fs";
import dotenv from "dotenv";

dotenv.config();

export interface SkillsLabConfig {
  /**
   * Directories to scan for skills, in priority order.
   */
  skillDirs: {
    workspace: string;
    builtin: string;
    user: string;
    extra: string[];
  };
  /**
   * LLM configuration (API key, base URL, default model).
   */
  llm: {
    provider: "openai-compatible";
    apiKey: string | null;
    baseUrl: string;
    defaultModel: string;
  };
  /**
   * Safety toggles, e.g. whether shell tools are allowed.
   */
  safety: {
    allowShellTools: boolean;
    allowLocalScripts: boolean;
  };
  /**
   * Directory to store session logs (JSON).
   */
  logsDir: string;
}

const DEFAULT_CONFIG_FILE = "skills-lab.config.json";

export function loadConfig(projectRoot: string): SkillsLabConfig {
  const configPath = path.join(projectRoot, DEFAULT_CONFIG_FILE);
  let fileConfig: Partial<SkillsLabConfig> = {};

  if (fs.existsSync(configPath)) {
    try {
      const raw = fs.readFileSync(configPath, "utf8");
      fileConfig = JSON.parse(raw);
    } catch {
      // If config is broken, fall back to defaults; user can fix later.
      // We intentionally keep this silent for CLI friendliness.
      fileConfig = {};
    }
  }

  const logsDir = path.join(projectRoot, "logs");

  const base: SkillsLabConfig = {
    skillDirs: {
      workspace: path.join(projectRoot, "skills"),
      builtin: path.join(projectRoot, "builtin-skills"),
      user: path.join(process.env.HOME || projectRoot, ".skills-lab", "skills"),
      extra: [],
    },
    llm: {
      provider: "openai-compatible",
      apiKey: process.env.OPENAI_API_KEY || null,
      baseUrl: process.env.LLM_BASE_URL || "https://api.openai.com/v1",
      defaultModel: process.env.LLM_MODEL || "gpt-4.1-mini",
    },
    safety: {
      allowShellTools: process.env.SKILLS_LAB_ALLOW_SHELL === "1",
      allowLocalScripts: process.env.SKILLS_LAB_ALLOW_SCRIPTS === "1",
    },
    logsDir,
  };

  // Shallow merge; for this sample project it's enough.
  const merged: SkillsLabConfig = {
    ...base,
    ...fileConfig,
    skillDirs: {
      ...base.skillDirs,
      ...(fileConfig.skillDirs ?? {}),
      extra: [
        ...(base.skillDirs.extra || []),
        ...((fileConfig.skillDirs && fileConfig.skillDirs.extra) || []),
      ],
    },
    llm: {
      ...base.llm,
      ...(fileConfig.llm ?? {}),
    },
    safety: {
      ...base.safety,
      ...(fileConfig.safety ?? {}),
    },
  };

  if (!fs.existsSync(logsDir)) {
    fs.mkdirSync(logsDir, { recursive: true });
  }

  return merged;
}

