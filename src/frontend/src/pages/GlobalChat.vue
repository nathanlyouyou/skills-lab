<script setup lang="ts">
import { ref, nextTick } from "vue";
import { useRouter } from "vue-router";
import { marked } from "marked";
import FileAttachmentPicker from "../components/FileAttachmentPicker.vue";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  skillName?: string;
  files?: string[];
  html?: string;
}

interface RouterCandidate {
  name: string;
  score: number;
  reason: string;
}

const router = useRouter();

const inputText = ref("");
const messages = ref<ChatMessage[]>([]);
const loading = ref(false);
const chatEl = ref<HTMLElement | null>(null);

const routedSkill = ref<string | null>(null);
const routedSkillTitle = ref<string | null>(null);
const routedReason = ref<string | null>(null);
const candidates = ref<RouterCandidate[]>([]);
const skillChain = ref<string[]>([]);

// 附件仅在全局对话层面展示；真正处理文件的逻辑在具体 Skill 页中完成
const attachedFiles = ref<File[]>([]);

function scrollChat() {
  nextTick(() => {
    if (chatEl.value) {
      chatEl.value.scrollTop = chatEl.value.scrollHeight;
    }
  });
}

async function send() {
  const text = inputText.value.trim();
  if (!text || loading.value) return;
  inputText.value = "";
  loading.value = true;

  // 复制当前附件，供路由和后续 Skill 执行复用
  const filesForThisSend = [...attachedFiles.value];

  // 先追加一个“附件气泡”，再追加文本气泡，视觉上与单 Skill 测试页保持一致
  if (attachedFiles.value.length) {
    messages.value.push({
      role: "user",
      content: "",
      files: attachedFiles.value.map((f) => f.name),
    });
  }
  messages.value.push({ role: "user", content: text });
  scrollChat();

  // 立即给出反馈：路由中占位消息，后面再更新为实际路由结果
  messages.value.push({
    role: "assistant",
    content: "正在为你选择合适的 Skill...",
  });
  const routerMsgIdx = messages.value.length - 1;
  scrollChat();

  try {
    const form = new FormData();
    form.append("message", text);
    form.append("history", JSON.stringify(messages.value.slice(0, -1)));
    filesForThisSend.forEach((f) => form.append("files", f));

    const res = await fetch("/api/chat/router", {
      method: "POST",
      body: form,
    });
    if (!res.ok) {
      const errText = await res.text();
      messages.value.push({
        role: "assistant",
        content: `路由失败：${res.status} ${res.statusText} - ${errText.slice(0, 200)}`,
      });
      return;
    }
    const data = await res.json();
    const primary = data.primarySkill as { name: string; title: string; reason: string; score: number };
    const chain = (data.skillChain as string[] | undefined)?.filter(Boolean) ?? [];
    skillChain.value = chain;
    routedSkill.value = primary.name;
    routedSkillTitle.value = primary.title;
    routedReason.value = primary.reason;
    candidates.value = (data.candidates || []) as RouterCandidate[];

    const chainDesc =
      chain.length > 1
        ? `将依次使用 ${chain.length} 个技能: ${chain.join(" → ")}`
        : "";
    messages.value[routerMsgIdx].content = [
      `已为你选择技能: ${primary.name}`,
      primary.title ? `标题: ${primary.title}` : "",
      chainDesc,
      primary.reason ? `理由: ${primary.reason}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    // 多技能链：依次执行并累积历史；否则单技能一次调用
    if (chain.length > 1) {
      await runSkillChain(chain, text, filesForThisSend);
    } else {
      await runSkillChat(primary.name, text, filesForThisSend);
    }

    // 执行完毕后再清空附件列表（避免下次重复发送）
    attachedFiles.value = [];
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    messages.value.push({
      role: "assistant",
      content: `路由异常：${msg}`,
    });
  } finally {
    loading.value = false;
  }
}

/** 调用单个 Skill 的 chat 接口，流式读取 SSE 并可选地通过 onChunk 实时更新 UI，返回最终文本与可选的 tool_result 摘要 */
async function callSkillChat(
  skillName: string,
  message: string,
  history: { role: string; content: string }[],
  files: File[],
  onChunk?: (text: string) => void,
): Promise<{ content: string; toolSummary?: string }> {
  const form = new FormData();
  form.append("message", message);
  form.append("history", JSON.stringify(history));
  files.forEach((f) => form.append("files", f));

  const res = await fetch(`/api/skills/${skillName}/chat`, { method: "POST", body: form });
  if (!res.body) {
    return { content: "调用 Skill 失败：无响应 body。" };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";
  let toolSummary = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n\n");
    buffer = parts.pop() ?? "";
    for (const part of parts) {
      const lines = part.split("\n");
      const eventLine = lines.find((l) => l.startsWith("event:"));
      const dataLine = lines.find((l) => l.startsWith("data:"));
      if (!dataLine) continue;
      const event = eventLine ? eventLine.slice(6).trim() : "message";
      const dataStr = dataLine.slice(5).trim();
      try {
        const payload = JSON.parse(dataStr);
        if (event === "chunk") {
          const t = payload.text || "";
          if (t) {
            content += t;
            onChunk?.(t);
            scrollChat();
          }
        } else if (event === "tool_result" && payload.summary) {
          toolSummary = payload.summary;
        } else if (event === "error") {
          content = (content || "") + `\n调用失败：${payload.message || "未知错误"}`;
          onChunk?.(`\n调用失败：${payload.message || "未知错误"}`);
        }
      } catch {
        /* ignore */
      }
    }
  }
  return { content, toolSummary: toolSummary || undefined };
}

const PLACEHOLDER_STEP = "正在用";

/** 按 skillChain 顺序依次调用各 Skill，每步结果流式显示并累积到 history 传给下一步 */
async function runSkillChain(skillNames: string[], text: string, files: File[]) {
  let accumulatedHistory: { role: string; content: string }[] = getPreviousConversation();
  const total = skillNames.length;
  let lastStepOutput = "";

  for (let i = 0; i < skillNames.length; i++) {
    const name = skillNames[i];
    const stepLabel = `【步骤 ${i + 1}/${total} - ${name}】`;
    messages.value.push({
      role: "assistant",
      content: `正在用 ${name} 处理（步骤 ${i + 1}/${total}）...`,
    });
    const msgIdx = messages.value.length - 1;
    scrollChat();

    const isFirstStep = i === 0;
    const prevName = i > 0 ? skillNames[i - 1] : "";
    const messageForStep = isFirstStep
      ? text
      : [
          `下面是上一步技能「${prevName}」的输出结果，请在此基础上继续处理当前步骤：`,
          "",
          lastStepOutput || "(上一步没有产生可用的文本输出)",
          "",
          `用户原始需求：${text}`,
        ].join("\n");

    // 在当前步骤内做“打字机”式流式显示：把所有 chunk 先累积到局部 buffer，再按固定节奏吐到 UI
    let buffer = "";
    let typing = false;
    const TYPING_INTERVAL = 25;
    const TYPING_BATCH = 6;
    const pump = () => {
      if (!buffer.length) {
        typing = false;
        return;
      }
      typing = true;
      const take = buffer.slice(0, TYPING_BATCH);
      buffer = buffer.slice(TYPING_BATCH);
      const cur = messages.value[msgIdx].content;
      if (cur.startsWith(PLACEHOLDER_STEP)) {
        messages.value[msgIdx].content = `${stepLabel}\n\n`;
      }
      messages.value[msgIdx].content += take;
      scrollChat();
      window.setTimeout(pump, TYPING_INTERVAL);
    };

    const filesForStep = i === 0 ? files : [];
    const { content, toolSummary } = await callSkillChat(
      name,
      messageForStep,
      accumulatedHistory,
      filesForStep,
      (chunk) => {
        if (!chunk) return;
        buffer += chunk;
        if (!typing) pump();
      },
    );

    const combined = toolSummary ? `${toolSummary}\n\n${content}` : content;
    messages.value[msgIdx].content = `${stepLabel}\n\n${combined}`.trim();
    if (combined) {
      messages.value[msgIdx].html = marked.parse(`${stepLabel}\n\n${combined}`.trim()) as string;
    }
    lastStepOutput = combined;
    accumulatedHistory = [
      ...accumulatedHistory,
      { role: "user", content: messageForStep },
      { role: "assistant", content: combined },
    ];
  }
}

/** 当前列表末尾是「当前用户消息」+「路由结果」两条，之前均为历史对话 */
function getPreviousConversation(): { role: string; content: string }[] {
  return messages.value
    .slice(0, -2)
    .filter((m) => m.content)
    .map((m) => ({ role: m.role, content: m.content }));
}

const PLACEHOLDER_LOADING = "正在处理你的请求...";

async function runSkillChat(skillName: string, text: string, files: File[]) {
  const historyPayload = getPreviousConversation();

  messages.value.push({ role: "assistant", content: PLACEHOLDER_LOADING });
  const assistantIdx = messages.value.length - 1;
  scrollChat();

  // 单技能对话也用“打字机”式流式显示
  let buffer = "";
  let typing = false;
  const TYPING_INTERVAL = 25;
  const TYPING_BATCH = 6;
  const pump = () => {
    if (!buffer.length) {
      typing = false;
      return;
    }
    typing = true;
    const take = buffer.slice(0, TYPING_BATCH);
    buffer = buffer.slice(TYPING_BATCH);
    const cur = messages.value[assistantIdx].content;
    if (cur === PLACEHOLDER_LOADING) {
      messages.value[assistantIdx].content = "";
    }
    messages.value[assistantIdx].content += take;
    scrollChat();
    window.setTimeout(pump, TYPING_INTERVAL);
  };

  const { content, toolSummary } = await callSkillChat(
    skillName,
    text,
    historyPayload,
    files,
    (chunk) => {
      if (!chunk) return;
      buffer += chunk;
      if (!typing) pump();
    },
  );
  const display = toolSummary ? `${toolSummary}\n\n${content}` : content;
  messages.value[assistantIdx].content = display || "（无回复内容）";
  if (display) {
    messages.value[assistantIdx].html = marked.parse(display) as string;
  }
}

function handleKey(e: KeyboardEvent) {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    send();
  }
}

function goToSkill(name: string | null) {
  if (!name) return;
  router.push(`/skill/${name}`);
}
</script>

<template>
  <div class="global-chat-page">
    <div class="chat-main">
      <div class="chat-header">
        <div class="title">全局对话</div>
        <div class="subtitle">输入问题，系统会自动推荐合适的 Skill</div>
      </div>

      <div class="chat-messages" ref="chatEl">
        <div v-if="!messages.length" class="empty">
          <div class="icon">💬</div>
          <p>开始输入你的问题，例如「帮我总结这个 PDF」或「帮我检查这个 PPT 的设计」。</p>
        </div>
        <template v-for="(m, i) in messages" :key="i">
          <!-- 附件气泡 -->
          <div
            v-if="m.files?.length"
            class="msg user"
          >
            <div class="avatar">你</div>
            <div class="bubble bubble-file">
              <div class="file-label">📎 附件</div>
              <div class="file-chips">
                <span
                  v-for="f in m.files"
                  :key="f"
                  class="file-chip"
                >
                  {{ f }}
                </span>
              </div>
            </div>
          </div>
          <!-- 普通文本气泡 -->
          <div
            v-if="m.content"
            class="msg"
            :class="m.role"
          >
            <div class="avatar">{{ m.role === "user" ? "你" : "AI" }}</div>
            <div class="bubble text-bubble">
              <span v-if="!m.html">{{ m.content }}</span>
              <span v-else v-html="m.html"></span>
            </div>
          </div>
        </template>
      </div>

      <div class="input-area">
        <div class="input-top-row">
          <FileAttachmentPicker v-model="attachedFiles" dense />
        </div>
        <textarea
          v-model="inputText"
          placeholder="输入你的问题，Enter 发送..."
          @keydown="handleKey"
        ></textarea>
        <button class="send-btn" :disabled="loading" @click="send">
          {{ loading ? "路由中..." : "发送" }}
        </button>
      </div>
    </div>

    <div class="side-panel">
      <div class="panel-header">路由选择结果</div>

      <div v-if="!routedSkill" class="side-empty">
        发送消息后将在此展示路由选择结果。
      </div>

      <div v-else class="router-info">
        <div class="current-skill">
          <div class="label">选中技能</div>
          <div class="name">{{ routedSkill }}</div>
          <div v-if="skillChain.length > 1" class="chain">
            依次执行：<span class="chain-list">{{ skillChain.join(" → ") }}</span>
          </div>
          <div v-if="routedSkillTitle" class="title">{{ routedSkillTitle }}</div>
          <div v-if="routedReason" class="reason">理由：{{ routedReason }}</div>
          <button class="jump-btn" @click="goToSkill(routedSkill)">跳转到该 Skill 测试页 →</button>
        </div>

        <div class="candidate-list" v-if="candidates.length">
          <div class="label">候选 Skills</div>
          <div
            v-for="c in candidates"
            :key="c.name"
            class="candidate"
            :class="{ active: c.name === routedSkill }"
          >
            <div class="candidate-top">
              <span class="c-name">{{ c.name }}</span>
              <span class="c-score">score: {{ c.score.toFixed(2) }}</span>
            </div>
            <div v-if="c.reason" class="c-reason">{{ c.reason }}</div>
            <button class="mini-btn" @click="goToSkill(c.name)">用这个 Skill</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.global-chat-page {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(260px, 1fr);
  height: calc(100vh - 56px);
}

.chat-main {
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.chat-header {
  padding: 12px 20px;
  border-bottom: 1px solid var(--border);
}
.chat-header .title {
  font-size: 16px;
  font-weight: 700;
}
.chat-header .subtitle {
  font-size: 12px;
  color: var(--text-muted);
  margin-top: 4px;
}

.chat-messages {
  flex: 1;
  overflow-y: auto;
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.empty {
  text-align: center;
  color: var(--text-muted);
  padding: 40px 20px;
}
.empty .icon {
  font-size: 32px;
  margin-bottom: 8px;
}

.msg {
  display: flex;
  gap: 8px;
  max-width: 80%;
}
.msg.user {
  align-self: flex-end;
  flex-direction: row-reverse;
}
.msg.assistant {
  align-self: flex-start;
}
.avatar {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: var(--surface2);
  border: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  flex-shrink: 0;
}
.msg.user .avatar {
  background: var(--blue);
  color: white;
}
.bubble {
  background: var(--surface2);
  border-radius: 10px;
  padding: 8px 12px;
  font-size: 13px;
  line-height: 1.6;
}
.text-bubble {
  white-space: pre-wrap;
  word-break: break-word;
}
.msg.user .bubble {
  background: var(--blue);
  color: white;
}

.bubble-file {
  background: var(--blue-dim);
  border: 1px solid var(--blue);
  border-radius: 12px 2px 12px 12px;
}
.file-label {
  font-size: 11px;
  opacity: 0.7;
  margin-bottom: 4px;
}
.file-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.file-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: rgba(255, 255, 255, 0.12);
  padding: 2px 8px;
  border-radius: 12px;
  font-size: 11px;
}

.input-area {
  border-top: 1px solid var(--border);
  padding: 10px 20px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.input-top-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.input-area textarea {
  flex: 1;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--text);
  padding: 8px 10px;
  resize: none;
  min-height: 72px; /* 约 3-5 行 */
  max-height: 160px;
  font-size: 13px;
}
.input-area textarea::placeholder {
  color: var(--text-muted);
}
.send-btn {
  background: var(--blue);
  color: white;
  border: none;
  border-radius: var(--radius);
  align-self: flex-end;
  padding: 6px 16px;
  font-size: 13px;
}
.send-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.side-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.panel-header {
  padding: 10px 16px;
  border-bottom: 1px solid var(--border);
  font-size: 12px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--text-muted);
}
.side-empty {
  padding: 16px;
  font-size: 13px;
  color: var(--text-muted);
}

.router-info {
  padding: 12px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow-y: auto;
}
.current-skill {
  padding: 10px;
  border-radius: var(--radius);
  background: var(--surface2);
  border: 1px solid var(--border);
}
.current-skill .label {
  font-size: 11px;
  color: var(--text-muted);
  margin-bottom: 4px;
}
.current-skill .name {
  font-size: 14px;
  font-weight: 600;
}
.current-skill .title {
  font-size: 12px;
  color: var(--text-muted);
  margin-top: 2px;
}
.current-skill .reason {
  font-size: 12px;
  margin-top: 6px;
}
.current-skill .chain {
  font-size: 12px;
  margin-top: 4px;
  color: var(--text-muted);
}
.chain-list {
  font-weight: 500;
  color: var(--text);
}
.jump-btn {
  margin-top: 8px;
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--blue);
  background: var(--blue-dim);
  color: var(--blue);
}

.candidate-list {
  padding: 8px;
  border-radius: var(--radius);
  background: var(--surface);
  border: 1px solid var(--border);
}
.candidate-list .label {
  font-size: 11px;
  color: var(--text-muted);
  margin-bottom: 4px;
}
.candidate {
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid transparent;
  margin-bottom: 4px;
  font-size: 12px;
}
.candidate.active {
  border-color: var(--blue);
  background: var(--blue-dim);
}
.candidate-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.c-name {
  font-weight: 600;
}
.c-score {
  font-size: 11px;
  color: var(--text-muted);
}
.c-reason {
  margin-top: 2px;
}
.mini-btn {
  margin-top: 4px;
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text-muted);
}
.mini-btn:hover {
  border-color: var(--blue);
  color: var(--blue);
}
</style>
