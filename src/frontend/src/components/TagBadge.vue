<script setup lang="ts">
const props = defineProps<{ tag: string }>();

// 固定映射（已知常用 tag）
const KNOWN: Record<string, { bg: string; color: string }> = {
  demo:      { bg: "#1f3a5f", color: "#388bfd" },
  tutorial:  { bg: "#1f3a5f", color: "#79c0ff" },
  "llm-only":{ bg: "#1f3a5f", color: "#79c0ff" },
  code:      { bg: "#1a3a2a", color: "#3fb950" },
  analysis:  { bg: "#2d1f5e", color: "#a371f7" },
  http:      { bg: "#3d2e0d", color: "#d29922" },
  api:       { bg: "#3d2e0d", color: "#d29922" },
  shell:     { bg: "#2d1a3d", color: "#e0a9ff" },
};

const PALETTE = [
  { bg: "#1f3a5f", color: "#79c0ff" },
  { bg: "#1a3a2a", color: "#56d364" },
  { bg: "#2d1f5e", color: "#bc8cff" },
  { bg: "#3d2e0d", color: "#e3b341" },
  { bg: "#2d1a3d", color: "#e0a9ff" },
  { bg: "#0d2a2a", color: "#39d353" },
];

function hashColor(s: string) {
  let h = 0;
  for (const c of s) h = ((h << 5) - h + c.charCodeAt(0)) | 0;
  return PALETTE[Math.abs(h) % PALETTE.length];
}

const style = KNOWN[props.tag] ?? hashColor(props.tag);
</script>

<template>
  <span class="tag-badge" :style="{ background: style.bg, color: style.color }">{{ tag }}</span>
</template>

<style scoped>
.tag-badge {
  padding: 2px 8px;
  border-radius: 20px;
  font-size: 11px;
  font-weight: 500;
  white-space: nowrap;
}
</style>
