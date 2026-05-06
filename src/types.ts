export interface SkillRequirements {
  /**
   * Required environment variables, e.g. OPENAI_API_KEY, WEATHER_API_KEY
   */
  env?: string[];
  /**
   * Required CLI binaries, e.g. git, curl
   */
  binaries?: string[];
}

export interface SkillExample {
  /** Free-form example description or prompt */
  description?: string;
  /** Optional example user input */
  input?: string;
}

export interface SkillMetadata {
  /**
   * Unique skill identifier (English, kebab-case recommended).
   */
  name: string;
  /**
   * Display title, can be Chinese.
   */
  title: string;
  /**
   * Short description of what this skill does.
   */
  description: string;
  /**
   * Tags for filtering, e.g. code, http, shell, analysis.
   */
  tags?: string[];
  /**
   * Requirements like env vars or binaries.
   */
  requirements?: SkillRequirements;
  /**
   * Entry string describing how to run this skill, e.g.:
   * - builtin:helloWorld
   * - script:./scripts/run-weather.ts
   */
  entry: string;
  /**
   * Optional default model for this skill, e.g. gpt-4.1, claude-3.5, etc.
   */
  model?: string;
  /**
   * Whether this skill is enabled; default true if omitted.
   */
  enabled?: boolean;
  /**
   * Example usages to display in UI / CLI.
   */
  examples?: SkillExample[];
  /**
   * Arbitrary extra metadata; kept flexible for experimentation.
   */
  [key: string]: unknown;
}

/**
 * 技能声明的可执行工具（tools.json 中的一条）。
 * 占位符：{uploaded_file} 首个上传文件路径，{output_dir} 会话输出目录，{session_id}
 */
export interface SkillTool {
  id: string;
  name: string;
  description: string;
  /** 相对技能根目录的脚本路径，如 "scripts/convert_pdf_to_images.py" */
  script: string;
  /** 参数列表，支持占位符 {uploaded_file} {output_dir} {session_id} */
  args: string[];
  /** 用于意图匹配的关键词（如 "转成图片" "转换成图片"），命中则考虑调用此工具 */
  intentKeywords?: string[];
  /** 超时毫秒数，默认 60000 */
  timeout?: number;
  /** 接受的上传文件类型，如 ["application/pdf"]，不填则任意 */
  inputFileTypes?: string[];
}

export interface LoadedSkill {
  /** Parsed metadata from SKILL.md frontmatter. */
  meta: SkillMetadata;
  /** Raw markdown body of SKILL.md for documentation / prompts. */
  markdownBody: string;
  /** Absolute path to SKILL.md file. */
  filePath: string;
  /** Folder where this skill lives. */
  dirPath: string;
  /** Where this skill comes from: workspace, builtin, user-home, etc. */
  source: "workspace" | "builtin" | "user" | "extra";
  /** Whether all requirements are satisfied. */
  available: boolean;
  /** Reasons why the skill is not available (missing env, binaries, etc.). */
  unavailableReasons: string[];
  /** 该技能声明的可执行工具列表（来自 tools.json），无则空数组 */
  tools: SkillTool[];
}

export interface ToolInvokeContext {
  skill: LoadedSkill;
  /**
   * A unique session id for this run, used for logging.
   */
  sessionId: string;
}

export interface ToolInvokeInput {
  /**
   * Free-form payload, depends on tool type.
   */
  [key: string]: unknown;
}

export interface ToolInvokeResult {
  success: boolean;
  /**
   * Primary payload, if any.
   */
  data?: unknown;
  /**
   * Optional machine-readable error.
   */
  error?: string;
  /**
   * Optional human-friendly summary for logs.
   */
  summary?: string;
}

export interface Tool {
  name: string;
  description: string;
  invoke(input: ToolInvokeInput, context: ToolInvokeContext): Promise<ToolInvokeResult>;
}

export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LlmCompletionOptions {
  model?: string;
  temperature?: number;
  maxTokens?: number;
  /** 请求超时毫秒数，未设时 complete 默认 60s、completeStream 默认 120s */
  timeout?: number;
}

export interface LlmCompletionResult {
  content: string;
  raw?: unknown;
}

