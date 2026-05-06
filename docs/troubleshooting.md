# 常见问题与排查

## 路由/对话经常超时、没有技能链

### 报错表现

- 日志里出现 `[llm] complete timeout after 25000ms`、`[router] LLM failed, using heuristic`
- 随后 `[chat] LLM stream start`，约 60s 后 `The operation was aborted`、`[llm] completeStream body timeout`
- 前端一直转圈或提示超时，且**没有多技能链**（只有单个 primary）

### 原因简述

1. **为什么没有 skill 链**
   - 只有**路由 LLM 成功返回 JSON** 时，才会解析出 `skillChain`（如 `["pdf","agentic-eval"]`）。
   - 一旦路由 LLM **超时或抛错**，会走**关键词兜底**（heuristic）：只选一个主技能 + 候选列表，**不会**设置 `skillChain`，所以前端永远看不到多步链。
   - 因此「没有 skill 链」和「路由超时」是同一件事的两面：路由一超时就用兜底，兜底不产出链。

2. **为什么经常超时**
   - **路由**：prompt 很大（80 个技能的 name+description，约 2.5 万字符），部分 API/模型在 25s 内算不完，就会触发超时。
   - **流式对话**：整段流式响应若在 60s 内没结束（网络慢、模型慢、回复长），会触发 `Promise.race` 超时，body 被中止，报 `The operation was aborted`。

### 已做修改

- **路由超时**：由 25s 调整为 **45s**，给路由 LLM 更多时间返回（从而有机会返回 skillChain）。
- **流式超时**：默认由 60s 调整为 **90s**，减少「正在回复但被中途掐掉」的情况。
- **兜底也出链**：在 heuristic 兜底时，若用户消息里包含「再」「然后」「接着」等词且有多技能得分，会取得分最高的两个技能组成 `skillChain`，这样即使路由 LLM 超时，多步意图仍可能得到链。

### 若仍超时

- 检查当前使用的 **LLM API 与模型**（`skills-lab.config.json` 或环境变量）：延迟大、限流或模型过慢都会导致超时。
- 可考虑**减少参与路由的技能数量**（例如在配置中只保留常用技能目录），以缩短路由 prompt、加快响应。
- 路由 prompt 已限制为前 80 个技能且每条 description 截断 500 字，若技能更多或描述更长，可再调小 `ROUTER_SKILLS_CAP` 或截断长度（见 `server.ts`）。
