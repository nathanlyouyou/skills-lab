<script setup lang="ts">
import { ref } from "vue";

const props = withDefaults(defineProps<{
  modelValue: File[];
  accept?: string;
  buttonTitle?: string;
  dense?: boolean;
}>(), {
  accept: "",
  buttonTitle: "上传附件",
  dense: false,
});

const emit = defineEmits<{
  (e: "update:modelValue", value: File[]): void;
}>();

const fileInputRef = ref<HTMLInputElement | null>(null);

function fileKey(file: File) {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

function handleFileSelect(e: Event) {
  const input = e.target as HTMLInputElement;
  const next = [...props.modelValue];
  const seen = new Set(next.map(fileKey));
  for (const file of Array.from(input.files ?? [])) {
    const key = fileKey(file);
    if (!seen.has(key)) {
      seen.add(key);
      next.push(file);
    }
  }
  emit("update:modelValue", next);
  input.value = "";
}

function removeFile(index: number) {
  emit("update:modelValue", props.modelValue.filter((_, i) => i !== index));
}

function getFileIcon(name: string) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return ({
    pdf: "PDF",
    txt: "TXT",
    md: "MD",
    js: "JS",
    ts: "TS",
    py: "PY",
    json: "JSON",
    csv: "CSV",
    html: "HTML",
    css: "CSS",
  }[ext]) ?? "FILE";
}

function fmtSize(bytes: number) {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}
</script>

<template>
  <div class="attachment-picker" :class="{ dense }">
    <input
      ref="fileInputRef"
      type="file"
      multiple
      :accept="accept"
      class="file-input"
      @change="handleFileSelect"
    />
    <button class="upload-btn" :title="buttonTitle" @click="fileInputRef?.click()">
      <span aria-hidden="true">+</span>
    </button>
    <div v-if="modelValue.length" class="attached">
      <div
        v-for="(file, i) in modelValue"
        :key="fileKey(file)"
        class="attachment-chip"
      >
        <span class="file-type">{{ getFileIcon(file.name) }}</span>
        <span class="file-name">{{ file.name }}</span>
        <span class="file-size">{{ fmtSize(file.size) }}</span>
        <button class="remove-btn" title="移除附件" @click="removeFile(i)">×</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.attachment-picker {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.attachment-picker.dense {
  align-items: flex-start;
  flex-direction: column;
  gap: 6px;
}

.file-input {
  display: none;
}

.upload-btn {
  background: transparent;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--text-muted);
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  flex-shrink: 0;
  transition: all .15s;
}

.upload-btn:hover {
  border-color: var(--blue);
  color: var(--blue);
  background: var(--blue-dim);
}

.dense .upload-btn {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--surface2);
}

.attached {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}

.attachment-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: var(--surface2);
  border: 1px solid var(--border);
  border-radius: 999px;
  padding: 3px 10px;
  color: var(--text-muted);
  font-size: 11px;
  max-width: 260px;
}

.file-type {
  color: var(--blue);
  font-size: 10px;
  font-weight: 700;
}

.file-name {
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text);
}

.file-size {
  color: var(--text-muted);
}

.remove-btn {
  background: none;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  font-size: 15px;
  line-height: 1;
  padding: 0 2px;
  transition: color .15s;
}

.remove-btn:hover {
  color: var(--red);
}
</style>
