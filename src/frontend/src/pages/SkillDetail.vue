<script setup lang="ts">
import { ref, onMounted, nextTick } from "vue";
import { useRoute, useRouter } from "vue-router";
import { marked } from "marked";
import TagBadge from "../components/TagBadge.vue";
import ModelSelector from "../components/ModelSelector.vue";
import FileAttachmentPicker from "../components/FileAttachmentPicker.vue";
import { useModels } from "../composables/useModels";

interface SkillDetail {
  name: string; title: string; description: string;
  tags: string[]; source: string; available: boolean;
  unavailableReasons: string[];
  requirements?: { env?: string[]; binaries?: string[] };
  examples?: { description?: string; input?: string }[];
  markdownBody: string; model?: string;
}

interface Message { role: "user" | "assistant"; content: string; files?: string[]; }
interface LogEntry { time: string; type: "LLM" | "FILE" | "ERROR"; text: string; }

const route = useRoute();
const router = useRouter();
const { selectedModel } = useModels();

const skill = ref<SkillDetail | null>(null);
const loading = ref(true);
const messages = ref<Message[]>([]);
const logs = ref<LogEntry[]>([]);
const inputText = ref("");
const streaming = ref(false);

// 文件上传
const attachedFiles = ref<File[]>([]);

const chatEl = ref<HTMLElement | null>(null);
const logEl  = ref<HTMLElement | null>(null);

onMounted(async () => {
  try {
    const res = await fetch(`/api/skills/${route.params.name}`);
    skill.value = await res.json();
  } finally {
    loading.value = false;
  }
});

function getFileIcon(name: string) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return ({ pdf:"PDF",txt:"TXT",md:"MD",js:"JS",ts:"TS",py:"PY",json:"JSON",csv:"CSV",html:"HTML",css:"CSS" }[ext]) ?? "FILE";
}

function now() {
  return new Date().toLocaleTimeString("zh-CN", { hour12: false });
}

function scrollChat() {
  nextTick(() => { if (chatEl.value) chatEl.value.scrollTop = chatEl.value.scrollHeight; });
}
function scrollLog() {
  nextTick(() => { if (logEl.value) logEl.value.scrollTop = logEl.value.scrollHeight; });
}

function tryExample(input?: string) {
  if (input) inputText.value = input;
  send();
}

async function send() {
  if (streaming.value || !inputText.value.trim()) return;
  const text = inputText.value.trim();
  inputText.value = "";
  streaming.value = true;

  const files = [...attachedFiles.value];
  attachedFiles.value = [];

  // 文件气泡
  if (files.length) {
    messages.value.push({ role: "user", content: "", files: files.map((f) => f.name) });
    files.forEach((f) => {
      logs.value.push({ time: now(), type: "FILE", text: `上传文件 ${f.name} → 注入对话上下文` });
    });
    scrollLog();
  }

  // 用户气泡
  messages.value.push({ role: "user", content: text });
  scrollChat();

  // 助手气泡（占位），先给出“正在处理”提示，后续用流式内容覆盖
  messages.value.push({ role: "assistant", content: "正在处理你的请求..." });
  const assistantIdx = messages.value.length - 1;
  scrollChat();

  const t0 = now();
  logs.value.push({ time: t0, type: "LLM", text: `POST /api/skills/${skill.value?.name}/chat · model: ${selectedModel.value}${files.length ? " · 含附件" : ""}` });
  scrollLog();

  // 构建 FormData（支持文件）
  const form = new FormData();
  form.append("message", text);
  form.append("model", selectedModel.value);
  const history = messages.value
    .slice(0, -2)
    .filter((m) => m.content)
    .map((m) => ({ role: m.role, content: m.content }));
  form.append("history", JSON.stringify(history));
  files.forEach((f) => form.append("files", f));

  try {
    const res = await fetch(`/api/skills/${skill.value?.name}/chat`, { method: "POST", body: form });
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buf = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const parts = buf.split("\n\n");
      buf = parts.pop() ?? "";
      for (const part of parts) {
        const lines = part.split("\n");
        const event = lines.find((l) => l.startsWith("event:"))?.slice(6).trim();
        const dataLine = lines.find((l) => l.startsWith("data:"))?.slice(5).trim();
        if (!dataLine) continue;
        try {
          const payload = JSON.parse(dataLine);
          if (event === "chunk") {
            messages.value[assistantIdx].content += payload.text;
            scrollChat();
          } else if (event === "done") {
            const chars = payload.totalChars ?? messages.value[assistantIdx].content.length;
            logs.value.push({ time: now(), type: "LLM", text: `回复完成 · ${chars} 字符 · model: ${selectedModel.value}` });
            scrollLog();
          } else if (event === "error") {
            messages.value[assistantIdx].content = `⚠ 调用失败：${payload.message}`;
            logs.value.push({ time: now(), type: "ERROR", text: payload.message });
            scrollLog();
          }
        } catch { /* ignore */ }
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "网络错误";
    messages.value[assistantIdx].content = `⚠ ${msg}`;
    logs.value.push({ time: now(), type: "ERROR", text: msg });
    scrollLog();
  }

  streaming.value = false;
}

function renderMd(src: string) {
  return marked.parse(src) as string;
}

function handleKey(e: KeyboardEvent) {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
}
</script>

<template>
  <div v-if="loading" class="loading">加载中...</div>

  <template v-else-if="skill">
    <!-- 顶部栏 -->
    <div class="topbar">
      <button class="back-btn" @click="router.push('/')">← 返回列表</button>
      <span class="skill-name">{{ skill.name }}</span>
      <div class="tags">
        <TagBadge v-for="t in skill.tags" :key="t" :tag="t" />
      </div>
      <div class="status" :class="skill.available ? 'ok' : 'err'">
        <span class="dot"></span>{{ skill.available ? "可用" : "不可用" }}
      </div>
    </div>

    <!-- 主体双栏 -->
    <div class="columns">
      <!-- 左栏：文档 -->
      <div class="doc-panel">
        <section>
          <div class="section-title">技能文档</div>
          <div class="doc-body" v-html="renderMd(skill.markdownBody || '暂无文档')"></div>
        </section>

        <section>
          <div class="section-title">需求环境</div>
          <div v-if="(skill.requirements?.env?.length ?? 0) === 0 && (skill.requirements?.binaries?.length ?? 0) === 0" class="muted">
            无需额外环境变量或命令行工具
          </div>
          <div v-for="e in (skill.requirements?.env ?? [])" :key="e" class="req-row">
            <code class="req-key">{{ e }}</code>
            <span :class="skill.available ? 'ok-text' : 'err-text'">
              {{ skill.available ? "✓ 已配置" : "✗ 未配置" }}
            </span>
          </div>
          <div v-for="b in (skill.requirements?.binaries ?? [])" :key="b" class="req-row">
            <code class="req-key">{{ b }}</code>
            <span class="muted">binary</span>
          </div>
        </section>

        <section v-if="skill.examples?.length">
          <div class="section-title">使用示例</div>
          <div v-for="(ex, i) in skill.examples" :key="i" class="example">
            <div class="ex-desc">{{ ex.description }}</div>
            <div class="ex-input">{{ ex.input }}</div>
            <button class="try-btn" @click="tryExample(ex.input)">试一试 ↗</button>
          </div>
        </section>
      </div>

      <!-- 右栏 -->
      <div class="right-panel">
        <!-- 对话 -->
        <div class="chat-panel">
          <div class="panel-header">
            <span class="dot-green"></span> 对话测试
            <div class="header-right">
              <ModelSelector />
            </div>
          </div>

          <div class="chat-messages" ref="chatEl">
            <div v-if="!messages.length" class="chat-empty">
              <div>💬</div><p>输入问题开始测试这个技能</p>
            </div>
            <template v-for="(m, i) in messages" :key="i">
              <!-- 文件气泡 -->
              <div v-if="m.files?.length" class="msg user">
                <div class="avatar">你</div>
                <div class="bubble bubble-file">
                  <div class="file-label">📎 附件</div>
                  <div class="file-chips">
                    <span v-for="f in m.files" :key="f" class="file-chip">
                      {{ getFileIcon(f) }} {{ f }}
                    </span>
                  </div>
                </div>
              </div>
              <!-- 普通气泡 -->
              <div v-if="m.content" class="msg" :class="m.role">
                <div class="avatar">{{ m.role === "user" ? "你" : "AI" }}</div>
                <div
                  class="bubble"
                  :class="m.role === 'user' ? 'bubble-user' : 'bubble-ai'"
                  v-html="m.role === 'assistant' ? renderMd(m.content) : m.content"
                ></div>
              </div>
              <!-- 流式光标 -->
              <div v-if="streaming && i === messages.length - 1 && m.role === 'assistant' && !m.content" class="msg assistant">
                <div class="avatar">AI</div>
                <div class="bubble bubble-ai"><span class="cursor"></span></div>
              </div>
            </template>
          </div>

          <!-- 输入区 -->
          <div class="input-area">
            <div class="input-row">
              <FileAttachmentPicker
                v-model="attachedFiles"
                accept=".pdf,.txt,.md,.js,.ts,.py,.json,.csv,.html,.css"
                button-title="上传文件"
              />
              <textarea
                v-model="inputText"
                placeholder="输入你的问题，Enter 发送..."
                @keydown="handleKey"
              ></textarea>
              <button class="send-btn" :disabled="streaming" @click="send">发送</button>
            </div>
          </div>
        </div>

        <!-- 日志 -->
        <div class="log-panel">
          <div class="panel-header">调用日志</div>
          <div class="log-entries" ref="logEl">
            <div v-if="!logs.length" class="log-empty">暂无日志，发送消息后将在此显示调用记录</div>
            <div v-for="(l, i) in logs" :key="i" class="log-entry" :class="l.type.toLowerCase()">
              <span class="l-time">{{ l.time }}</span>
              <span class="l-type">{{ l.type }}</span>
              <span class="l-msg" v-html="l.text.replace(/(\S+)/g, (m: string) => /\bmodel:|POST|→|·/.test(m) ? `<strong>${m}</strong>` : m)"></span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </template>

  <div v-else class="loading">技能未找到</div>
</template>

<style scoped>
.loading { padding: 60px; text-align: center; color: var(--text-muted); }

.topbar {
  padding: 10px 24px;
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  gap: 12px;
  background: var(--surface);
  flex-shrink: 0;
}
.back-btn {
  background: transparent;
  border: 1px solid var(--border);
  color: var(--text-muted);
  padding: 5px 12px;
  border-radius: var(--radius);
  font-size: 13px;
  transition: all .15s;
}
.back-btn:hover { border-color: var(--blue); color: var(--blue); }
.skill-name { font-size: 16px; font-weight: 700; font-family: monospace; }
.tags { display: flex; gap: 5px; flex-wrap: wrap; }
.status { display: flex; align-items: center; gap: 5px; font-size: 12px; margin-left: auto; }
.status .dot { width: 7px; height: 7px; border-radius: 50%; }
.status.ok { color: var(--green); }
.status.ok .dot { background: var(--green); box-shadow: 0 0 5px var(--green); }
.status.err { color: var(--red); }
.status.err .dot { background: var(--red); }

.columns {
  display: grid;
  grid-template-columns: 400px 1fr;
  height: calc(100vh - 56px - 49px);
  overflow: hidden;
}

/* Doc panel */
.doc-panel {
  border-right: 1px solid var(--border);
  overflow-y: auto;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}
section { }
.section-title {
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: .08em;
  color: var(--text-muted);
  margin-bottom: 8px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--border);
}
.doc-body { color: #cdd9e5; font-size: 13px; line-height: 1.7; }
.doc-body :deep(h1) { font-size: 16px; margin-bottom: 10px; color: var(--text); }
.doc-body :deep(h2) { font-size: 14px; margin: 12px 0 6px; color: var(--text); }
.doc-body :deep(p)  { margin-bottom: 8px; }
.doc-body :deep(ul) { padding-left: 18px; margin-bottom: 8px; }
.doc-body :deep(li) { margin-bottom: 4px; }
.doc-body :deep(code) { background: var(--surface2); padding: 1px 5px; border-radius: 4px; font-size: 12px; }

.muted { color: var(--text-muted); font-size: 13px; }
.req-row { display: flex; align-items: center; gap: 8px; padding: 5px 0; font-size: 13px; }
.req-key { background: var(--surface2); padding: 2px 8px; border-radius: 4px; font-size: 12px; }
.ok-text  { color: var(--green); font-size: 11px; }
.err-text { color: var(--red); font-size: 11px; }

.example {
  background: var(--surface2);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 10px 12px;
  margin-bottom: 8px;
}
.ex-desc  { color: var(--text-muted); font-size: 12px; margin-bottom: 4px; }
.ex-input { font-size: 13px; margin-bottom: 8px; white-space: pre-wrap; }
.try-btn  {
  background: var(--blue-dim); color: var(--blue);
  border: 1px solid var(--blue); border-radius: 6px;
  padding: 4px 12px; font-size: 12px; transition: all .15s;
}
.try-btn:hover { background: var(--blue); color: white; }

/* Right panel */
.right-panel { display: flex; flex-direction: column; overflow: hidden; }

.chat-panel {
  flex: 1; display: flex; flex-direction: column;
  border-bottom: 1px solid var(--border); min-height: 0;
}

.panel-header {
  padding: 8px 12px;
  border-bottom: 1px solid var(--border);
  font-size: 12px; font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase; letter-spacing: .08em;
  display: flex; align-items: center; gap: 8px;
  flex-shrink: 0; background: var(--surface);
}
.dot-green { width: 6px; height: 6px; border-radius: 50%; background: var(--green); }
.header-right { margin-left: auto; }

.chat-messages {
  flex: 1; overflow-y: auto; padding: 16px;
  display: flex; flex-direction: column; gap: 12px;
}
.chat-empty { text-align: center; padding: 40px 20px; color: var(--text-muted); }

.msg { display: flex; gap: 10px; max-width: 85%; }
.msg.user      { align-self: flex-end; flex-direction: row-reverse; }
.msg.assistant { align-self: flex-start; }
.avatar {
  width: 28px; height: 28px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  font-size: 12px; flex-shrink: 0;
}
.msg.user .avatar      { background: var(--blue); color: white; }
.msg.assistant .avatar { background: var(--surface2); color: var(--text-muted); border: 1px solid var(--border); }

.bubble { padding: 10px 14px; border-radius: 12px; font-size: 13px; line-height: 1.6; }
.bubble-user { background: var(--blue); color: white; border-radius: 12px 2px 12px 12px; }
.bubble-ai   { background: var(--surface2); border: 1px solid var(--border); color: var(--text); border-radius: 2px 12px 12px 12px; }
.bubble-ai :deep(p)  { margin-bottom: 6px; }
.bubble-ai :deep(pre){ background: var(--bg); padding: 8px; border-radius: 6px; overflow-x: auto; font-size: 12px; }
.bubble-ai :deep(code){ font-family: monospace; font-size: 12px; }

.bubble-file { background: var(--blue-dim); border: 1px solid var(--blue); border-radius: 12px 2px 12px 12px; }
.file-label { font-size: 11px; opacity: .7; margin-bottom: 4px; }
.file-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.file-chip { display: inline-flex; align-items: center; gap: 4px; background: rgba(255,255,255,.12); padding: 2px 8px; border-radius: 12px; font-size: 11px; }

@keyframes blink { 0%,100%{opacity:1} 50%{opacity:0} }
.cursor { display: inline-block; width: 2px; height: 14px; background: var(--green); animation: blink 1s step-end infinite; vertical-align: text-bottom; }

/* Input area */
.input-area {
  border-top: 1px solid var(--border);
  background: var(--surface);
  flex-shrink: 0;
}
.input-row { display: flex; gap: 8px; align-items: flex-end; padding: 10px 12px; }
.input-row textarea {
  flex: 1; background: var(--bg); border: 1px solid var(--border);
  border-radius: var(--radius); color: var(--text);
  padding: 8px 12px; font-size: 13px; resize: none;
  outline: none; height: 36px; line-height: 1.5; transition: border-color .15s;
}
.input-row textarea:focus { border-color: var(--blue); }
.input-row textarea::placeholder { color: var(--text-muted); }
.send-btn {
  background: var(--blue); color: white; border: none;
  border-radius: var(--radius); padding: 0 16px; height: 36px;
  font-size: 13px; flex-shrink: 0; transition: opacity .15s;
}
.send-btn:hover:not(:disabled) { opacity: .85; }
.send-btn:disabled { opacity: .4; cursor: not-allowed; }

/* Log panel */
.log-panel { height: 200px; display: flex; flex-direction: column; flex-shrink: 0; }
.log-entries { flex: 1; overflow-y: auto; padding: 8px; display: flex; flex-direction: column; gap: 4px; }
.log-empty { padding: 20px; color: var(--text-muted); font-size: 12px; text-align: center; }
.log-entry {
  background: var(--surface2); border-left: 3px solid;
  border-radius: 0 6px 6px 0; padding: 5px 10px;
  font-family: monospace; font-size: 11px; color: var(--text-muted);
  display: grid; grid-template-columns: 70px 40px 1fr; gap: 8px; align-items: start;
}
.log-entry.llm   { border-color: var(--blue); }
.log-entry.file  { border-color: var(--orange); }
.log-entry.error { border-color: var(--red); }
.l-time { color: #6e7681; }
.l-type { font-weight: 700; }
.log-entry.llm   .l-type { color: var(--blue); }
.log-entry.file  .l-type { color: var(--orange); }
.log-entry.error .l-type { color: var(--red); }
</style>
