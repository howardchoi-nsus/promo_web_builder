<script setup>
import {ref, onMounted} from 'vue';

const url = ref('');
const capture = ref(null);
const selected = ref([]);
const saved = ref([]);
const savedIds = ref(new Set());
const busy = ref(false);
const error = ref('');
const notice = ref('');
const types = {page:'페이지', section:'섹션', layout:'레이아웃', component:'컴포넌트', style:'스타일'};

async function request(body) {
  const response = await fetch('/api/admin-v4-site-references', {
    credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(40000),
    ...(body && {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '요청에 실패했습니다.');
  return result;
}

async function run(action) {
  busy.value = true;
  error.value = '';
  notice.value = '';
  try { await action(); }
  catch (failure) { error.value = failure.message; }
  finally { busy.value = false; }
}

async function load() { saved.value = (await request()).elements; }
function collect() {
  return run(async () => {
    capture.value = await request({action:'collect',url:url.value});
    selected.value = [];
    savedIds.value = new Set();
  });
}
function save() {
  return run(async () => {
    const result = await request({action:'save',captureId:capture.value.captureId,ids:selected.value});
    savedIds.value = new Set([...savedIds.value,...result.ids]);
    selected.value = [];
    await load();
    notice.value = '선택한 요소를 저장했습니다.';
  });
}
onMounted(() => run(load));
</script>

<template>
  <div class="v4-references">
    <h2>V4 Playwright</h2>
    <form @submit.prevent="collect">
      <label for="v4-source-url">수집할 페이지 URL</label>
      <input id="v4-source-url" v-model.trim="url" type="url" placeholder="https://example.com/promotion" required maxlength="2048" :disabled="busy">
      <button type="submit" :disabled="busy">검색</button>
    </form>
    <p v-if="busy" role="status">처리 중입니다…</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>

    <template v-if="capture">
      <h3>{{ capture.report.title }}</h3>
      <p>{{ capture.report.url }}</p>
      <p>수집한 요소 {{ capture.report.candidates.length }}개</p>
      <button type="button" :disabled="busy || !selected.length" @click="save">선택 항목 저장 ({{ selected.length }})</button>
      <ul>
        <li v-for="item in capture.report.candidates" :key="item.id">
          <label><input v-model="selected" type="checkbox" :value="item.id" :disabled="busy || savedIds.has(item.id)"> {{ types[item.kind] }} · {{ item.name }}</label>
          <span v-if="savedIds.has(item.id)"> · 저장됨</span>
          <details><summary>수집 상세</summary><pre>{{ JSON.stringify(item.data,null,2) }}</pre></details>
        </li>
      </ul>
    </template>

    <h3>저장된 디자인 요소</h3>
    <p v-if="!saved.length && !busy">저장된 요소가 없습니다.</p>
    <ul>
      <li v-for="row in saved" :key="row.element.id">
        <details>
          <summary>{{ types[row.element.kind] }} · {{ row.element.name }}</summary>
          <p>{{ row.url }}</p>
          <pre>{{ JSON.stringify(row.element.data,null,2) }}</pre>
        </details>
      </li>
    </ul>
  </div>
</template>

<style scoped>
form { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem; }
input[type="url"] { flex: 1 1 20rem; min-width: 0; }
li { margin-block: .75rem; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; }
p { overflow-wrap: anywhere; }
</style>
