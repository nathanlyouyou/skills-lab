## Skills Lab：Skills 插件学习工程

这个工程用于**学习和测试各类 LLM Skills / 插件**，整体思路参考 OpenClaw 的 `SKILL.md` 机制，提供：

- **统一的技能目录结构**：`skills/`、`builtin-skills/` 等；
- **Skill 元数据规范**：通过 `SKILL.md`（YAML frontmatter + Markdown 说明）描述技能；
- **Skills Registry**：启动时扫描并加载技能，检查依赖是否满足；
- **Tool 抽象层**：HTTP、本地脚本等基础工具；
- **LLM Client 抽象**：可配置模型、Base URL、API Key，支持流式输出；
- **CLI 交互**：列出 Skills、运行指定 Skill，记录对话日志；
- **Web UI**：Vue 3 + Vite 前端，Express 后端，SSE 流式对话。

### 快速开始

```bash
# 安装依赖（后端 + 前端）
npm install
npm --prefix src/frontend install

# 配置 LLM
cp skills-lab.config.json.example skills-lab.config.json   # 若有样例
# 或直接编辑 skills-lab.config.json，填入 apiKey / baseUrl / defaultModel
```

### Web UI 模式（推荐）

```bash
# 同时启动后端（:3000）与前端开发服务器（:5173）
npm run dev

# 仅启动后端 API
npm run serve

# 构建前端，嵌入后端一起提供
npm run build:frontend
npm run serve       # 访问 http://localhost:3000
```

### CLI 模式

```bash
# 列出所有技能
npm run skills:list

# 交互运行某个技能
npm run skills:run hello-world
```

### 项目结构

```
skills-lab/
├── builtin-skills/        内置示例技能
├── skills/                用户自定义技能目录
├── src/
│   ├── server.ts          Express 后端（REST + SSE）
│   ├── llmClient.ts       LLM 客户端（流式/非流式）
│   ├── skillRegistry.ts   Skill 扫描/加载
│   ├── skillRunner.ts     CLI 交互逻辑
│   ├── tools/             HTTP 等 Tool 实现
│   └── frontend/          Vue 3 + Vite 前端
│       └── src/
│           ├── pages/     SkillList.vue, SkillDetail.vue
│           └── components/
├── docs/
│   ├── tools.schema.json  tools.json 的 JSON Schema
│   └── tools.example.json 示例（如 PDF 转图片）
├── prototype/             HTML 静态原型（与页面同步更新）
└── skills-lab.config.json 本地配置（gitignored）
```

### 技能可执行工具（tools.json）

技能可在目录下放置 `tools.json`，声明可被对话触发的脚本（如「PDF 转成图片」）。格式见 `docs/tools.schema.json`，示例见 `docs/tools.example.json`。

- **启用执行**：需在配置中开启本地脚本，例如在 `skills-lab.config.json` 中设置 `"safety": { "allowLocalScripts": true }`，或环境变量 `SKILLS_LAB_ALLOW_SCRIPTS=1`。
- **意图匹配**：用户消息若包含某工具的 `intentKeywords`（如「转换成图片」），且已上传对应类型文件，则先执行该工具，再将结果注入 LLM 上下文并随 SSE 的 `tool_result` 事件返回前端。
- **产物**：脚本输出目录为 `logs/artifacts/<技能名>/<会话ID>/`，可通过 `GET /api/skills/artifacts/:skill/:sessionId` 列出、`GET .../:filename` 下载。

若使用 OpenClaw 的 PDF 技能并希望支持「转成图片」，可将 `docs/tools.example.json` 复制为 PDF 技能目录下的 `tools.json`（例如 `openclaw-master-skills/skills/pdf/tools.json`），并确保该目录下有 `scripts/convert_pdf_to_images.py` 及依赖（pdf2image、poppler）。

### Python 运行时（OpenClaw 脚本内调用 LLM）

执行技能目录下的 Python 脚本时，后端会注入：

- **PYTHONPATH**：包含本仓库的 `python/` 目录；
- **SKILLS_LAB_BASE_URL**：当前服务地址（如 `http://localhost:3000`）。

脚本中可 `from skills_runtime import llm`，用 `llm("...")` 或 `llm([{role, content}, ...])` 调用 Lab 配置的 LLM，与 OpenClaw SKILL.md 中的示例用法一致。实现见 `python/skills_runtime/`，无需额外依赖。详见 `python/README.md`。

> 在 `skills/` 目录中编写自己的 `SKILL.md` 可以扩展新技能。
