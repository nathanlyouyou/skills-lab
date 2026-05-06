<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from "vue";
import { useModels, PROVIDER_COLORS, BADGE_CLASS } from "../composables/useModels";

const { models, selectedModel, fetchModels } = useModels();
const open = ref(false);
const wrapRef = ref<HTMLElement | null>(null);

onMounted(fetchModels);

function select(id: string) {
  selectedModel.value = id;
  open.value = false;
}

function onClickOutside(e: MouseEvent) {
  if (wrapRef.value && !wrapRef.value.contains(e.target as Node)) {
    open.value = false;
  }
}
onMounted(() => document.addEventListener("click", onClickOutside));
onBeforeUnmount(() => document.removeEventListener("click", onClickOutside));

const GROUPS = [
  { id: "gemini",   label: "Gemini" },
  { id: "openai",   label: "OpenAI" },
  { id: "deepseek", label: "DeepSeek" },
];

function groupModels(provider: string) {
  return models.value.filter((m) => m.provider === provider);
}

const shortName = (id: string) =>
  id.replace("-preview-04-17", "-preview").replace("-preview-03-25", "-preview");
</script>

<template>
  <div class="model-selector" ref="wrapRef">
    <button class="selector-trigger" @click.stop="open = !open">
      <span class="model-dot"></span>
      <span class="model-name">{{ shortName(selectedModel) }}</span>
      <span class="caret">▾</span>
    </button>

    <div class="dropdown" :class="{ open }">
      <template v-for="g in GROUPS" :key="g.id">
        <template v-if="groupModels(g.id).length">
          <div class="group-label">{{ g.label }}</div>
          <button
            v-for="m in groupModels(g.id)"
            :key="m.id"
            class="model-option"
            :class="{ active: selectedModel === m.id }"
            @click="select(m.id)"
          >
            <span class="opt-dot" :style="{ background: PROVIDER_COLORS[m.provider] }"></span>
            <span class="opt-info">
              <span class="opt-name">{{ m.name }}</span>
            </span>
            <span class="opt-badge" :class="BADGE_CLASS[m.badge]">{{ m.badge }}</span>
          </button>
        </template>
      </template>
    </div>
  </div>
</template>

<style scoped>
.model-selector { position: relative; }

.selector-trigger {
  display: flex;
  align-items: center;
  gap: 5px;
  background: var(--surface2);
  border: 1px solid var(--border);
  border-radius: 20px;
  padding: 3px 10px 3px 8px;
  color: var(--text);
  font-size: 11px;
  transition: border-color .15s;
}
.selector-trigger:hover { border-color: var(--blue); }
.model-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--purple); flex-shrink: 0; }
.model-name { max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.caret { color: var(--text-muted); font-size: 9px; }

.dropdown {
  display: none;
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  min-width: 260px;
  box-shadow: 0 8px 24px rgba(0,0,0,.4);
  z-index: 200;
  overflow: hidden;
}
.dropdown.open { display: block; }

.group-label {
  padding: 8px 12px 4px;
  font-size: 10px;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: .08em;
  border-top: 1px solid var(--border);
}
.group-label:first-child { border-top: none; }

.model-option {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 12px;
  background: transparent;
  border: none;
  color: var(--text);
  text-align: left;
  transition: background .1s;
}
.model-option:hover { background: var(--surface2); }
.model-option.active { background: var(--blue-dim); }

.opt-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.opt-info { flex: 1; min-width: 0; }
.opt-name { font-size: 12px; font-weight: 500; font-family: monospace; display: block; }

.opt-badge { font-size: 10px; padding: 1px 6px; border-radius: 10px; white-space: nowrap; flex-shrink: 0; }
.badge-free { background: var(--green-dim); color: var(--green); }
.badge-new  { background: var(--blue-dim);  color: var(--blue); }
.badge-pro  { background: var(--purple-dim); color: var(--purple); }
.badge-fast { background: var(--blue-dim);  color: var(--blue); }
</style>
