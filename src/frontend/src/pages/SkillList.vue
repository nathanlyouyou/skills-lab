<script setup lang="ts">
import { ref, computed, onMounted } from "vue";
import { useRouter } from "vue-router";
import TagBadge from "../components/TagBadge.vue";

interface Skill {
  name: string;
  title: string;
  description: string;
  tags: string[];
  source: string;
  available: boolean;
  unavailableReasons: string[];
}

const router = useRouter();
const skills = ref<Skill[]>([]);
const loading = ref(true);
const search = ref("");
const activeTag = ref<string | null>(null);

const allTags = computed(() => {
  const set = new Set(skills.value.flatMap((s) => s.tags));
  return [...set].sort();
});

const filtered = computed(() => {
  const q = search.value.toLowerCase();
  return skills.value.filter((s) => {
    const matchQ =
      !q ||
      s.name.toLowerCase().includes(q) ||
      s.title.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q);
    const matchTag = !activeTag.value || s.tags.includes(activeTag.value);
    return matchQ && matchTag;
  });
});

onMounted(async () => {
  try {
    const res = await fetch("/api/skills");
    const data = await res.json();
    skills.value = data.skills;
  } catch (e) {
    console.error(e);
  } finally {
    loading.value = false;
  }
});

const SOURCE_STYLE: Record<string, { bg: string; color: string }> = {
  builtin:   { bg: "#2d1f5e", color: "#a371f7" },
  extra:     { bg: "#0d2a2a", color: "#39d353" },
  workspace: { bg: "#3d2e0d", color: "#d29922" },
  user:      { bg: "#1f3a5f", color: "#388bfd" },
};
function sourceStyle(src: string) {
  return SOURCE_STYLE[src] ?? { bg: "#21262d", color: "#8b949e" };
}
</script>

<template>
  <div class="list-page">
    <!-- 搜索 + 过滤栏 -->
    <div class="toolbar">
      <input
        v-model="search"
        class="search-input"
        placeholder="搜索技能名称或描述..."
      />
      <div class="tag-filters">
        <button
          v-for="t in allTags"
          :key="t"
          class="filter-btn"
          :class="{ active: activeTag === t }"
          @click="activeTag = activeTag === t ? null : t"
        >
          {{ t }}
        </button>
      </div>
    </div>

    <!-- 加载中 -->
    <div v-if="loading" class="empty">加载中...</div>

    <!-- 空状态 -->
    <div v-else-if="!filtered.length" class="empty">
      <div class="icon">🔍</div>
      <p>没有找到匹配的技能</p>
    </div>

    <!-- 卡片网格 -->
    <div v-else class="grid">
      <div
        v-for="s in filtered"
        :key="s.name"
        class="card"
        @click="router.push(`/skill/${s.name}`)"
      >
        <div class="card-top">
          <div>
            <div class="card-name">{{ s.name }}</div>
            <div class="card-title">{{ s.title }}</div>
          </div>
          <div class="status" :class="s.available ? 'ok' : 'err'">
            <span class="dot"></span>{{ s.available ? "可用" : "不可用" }}
          </div>
        </div>

        <div class="card-desc">{{ s.description }}</div>

        <div
          v-if="!s.available && s.unavailableReasons.length"
          class="unavail"
        >
          ⚠ {{ s.unavailableReasons.join("；") }}
        </div>

        <div class="card-footer">
          <div class="tags">
            <TagBadge v-for="t in s.tags" :key="t" :tag="t" />
          </div>
          <span
            class="source"
            :style="{ background: sourceStyle(s.source).bg, color: sourceStyle(s.source).color }"
          >{{ s.source }}</span>
        </div>

        <span class="card-link">查看详情 →</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.list-page { padding: 24px; }

.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 20px;
  flex-wrap: wrap;
}
.search-input {
  width: 300px;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--text);
  padding: 7px 12px;
  font-size: 13px;
  outline: none;
  transition: border-color .15s;
}
.search-input:focus { border-color: var(--blue); }
.search-input::placeholder { color: var(--text-muted); }

.tag-filters { display: flex; gap: 6px; flex-wrap: wrap; }
.filter-btn {
  padding: 3px 10px;
  border-radius: 20px;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text-muted);
  font-size: 12px;
  transition: all .15s;
}
.filter-btn:hover, .filter-btn.active {
  background: var(--blue-dim);
  border-color: var(--blue);
  color: var(--blue);
}

.empty { text-align: center; padding: 80px 20px; color: var(--text-muted); }
.empty .icon { font-size: 40px; margin-bottom: 12px; opacity: .4; }

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 16px;
}

.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 18px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 10px;
  transition: border-color .15s, box-shadow .15s;
}
.card:hover {
  border-color: var(--blue);
  box-shadow: 0 0 0 3px var(--blue-dim);
}

.card-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.card-name { font-size: 15px; font-weight: 600; font-family: monospace; }
.card-title { color: var(--text-muted); font-size: 12px; margin-top: 2px; }
.card-desc { color: var(--text-muted); font-size: 13px; flex: 1; }
.card-footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.tags { display: flex; gap: 5px; flex-wrap: wrap; }
.card-link { color: var(--blue); font-size: 12px; }

.status { display: flex; align-items: center; gap: 5px; font-size: 12px; white-space: nowrap; }
.status .dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.status.ok  { color: var(--green); }
.status.ok  .dot { background: var(--green); box-shadow: 0 0 5px var(--green); }
.status.err { color: var(--red); }
.status.err .dot { background: var(--red); }

.unavail {
  background: var(--red-dim);
  border: 1px solid #5a1e1e;
  border-radius: 6px;
  padding: 6px 10px;
  font-size: 11px;
  color: #ff9090;
}

.source {
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 500;
}
</style>
