# Skills Lab 与 OpenClaw 对齐改造清单

在**不落库、不改后端持久化**的前提下，按 OpenClaw 的「描述驱动触发」和「门控」思路做对齐，便于复用 OpenClaw 技能与生态。

---

## 一、触发（Description 驱动）

| 序号 | 项 | 当前状态 | 改造内容 | 优先级 |
|------|----|----------|----------|--------|
| 1 | 路由输入包含完整 description | ✅ 已有 | 路由时已传 `name, title, description, tags`，保持即可 | - |
| 2 | description 质量约定 | ✅ 已做 | 见 `docs/skill-format.md`：description 需写清「何时用、做什么」 | - |
| 3 | 路由 prompt 显式强调「按描述选」 | ✅ 已做 | router 的 system/user prompt 已强调由 description 驱动匹配 | - |
| 4 | 多技能链的 description 语义 | ✅ 已有 | 已支持 skillChain，LLM 可返回多技能顺序；可选：在 prompt 中举例「先 A 再 B」的 description 写法 | 低 |

---

## 二、门控（Gating / requires）

| 序号 | 项 | 当前状态 | 改造内容 | 优先级 |
|------|----|----------|----------|--------|
| 5 | env / binaries 检查 | ✅ 已有 | `requirements.env`、`requirements.binaries` 已在 load 时检查并写入 `unavailableReasons` | - |
| 6 | 解析 OpenClaw 风格 metadata | ✅ 已做 | `skillRegistry` 解析 `metadata`（单行 JSON 或对象），取出 `openclaw.requires` 与 `openclaw.os` | - |
| 7 | requires 与现有 requirements 合并 | ✅ 已做 | `requires.bins` / `env` 与 frontmatter 的 `requirements.binaries` / `env` 合并后统一检查 | - |
| 8 | requires.anyBins | ✅ 已做 | `requires.anyBins`：列表中至少一个 bin 在 PATH 即通过 | - |
| 9 | 按 os 过滤 | ✅ 已做 | `openclaw.requires.os` 或 `openclaw.os`：当前 `process.platform` 须在列表中 | - |
| 10 | 配置级禁用技能 | ⚪ 可选 | 在 `skills-lab.config.json` 中支持 `skills.entries.<name>.enabled: false`；当前已有 frontmatter 的 `enabled`，后续可从 config 读取覆盖 | 低 |

---

## 三、技能格式与加载顺序

| 序号 | 项 | 当前状态 | 改造内容 | 优先级 |
|------|----|----------|----------|--------|
| 11 | SKILL.md 必填 name + description | ✅ 已有 | 解析 frontmatter 时已有 name/description，与 OpenClaw 一致 | - |
| 12 | 加载优先级 | ✅ 已有 | 当前：builtin → workspace → user → extra（后加载覆盖先加载）。OpenClaw 为 workspace > managed > bundled；若需完全一致可把 workspace 放在最前覆盖 builtin | 低 |
| 13 | title 缺失时的回退 | ✅ 已有 | 部分 OpenClaw 技能无 `title`，当前可用 `name` 等回退，保持即可 | - |

---

## 四、实现顺序建议

1. **先做触发（约 30 分钟）**  
   - 在路由的 system/user prompt 中明确写：根据各技能的 **description** 与用户问题匹配选技能（及可选 skillChain）。  
   - 可选：在 README 或 `docs/writing-skills.md` 里写一句「description 建议写清何时用、做什么」。

2. **再做门控（约 1 小时）**  
   - 在 `skillRegistry` 的 `loadFromFile` 中解析 `metadata`（单行 JSON），取出 `openclaw.requires`。  
   - 将 `requires.bins`、`requires.env` 并入现有 `requirements.binaries` / `requirements.env` 检查逻辑。  
   - 若存在 `requires.config`，从 `config` 对象按路径查找（如 `config.llm.apiKey`），有一项为假则加入 unavailableReasons。  
   - 可选：`requires.anyBins`、`os` 在后续迭代里补上。

3. **最后（可选）**  
   - `skills.entries.<name>.enabled` 从配置文件读取；  
   - 加载顺序改为 workspace 优先覆盖 builtin（若你希望与 OpenClaw 完全一致）。

---

## 五、不改的部分（按当前约定）

- 历史对话仍只在前端内存，不落库。  
- 会话日志仍按「每次请求一个 sessionId」写 `logs/<skill>-<uuid>.json`，不改为「按全局对话会话聚合存储」。

完成上述清单后，Skills Lab 在「何时选哪个技能」和「哪些技能在当前环境可用」上与 OpenClaw 的触发与门控思路对齐，便于直接复用 OpenClaw Master Skills 等仓库中的技能。
