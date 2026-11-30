<script setup lang="ts">
import { inject, nextTick, ref, watch } from 'vue';
import { useLogs } from '../composables';
import { logKey } from '../services';

const log = inject(logKey)!;
const { entries, clear } = useLogs(log);

const box = ref<HTMLElement | null>(null);

watch(
	() => entries.value.length,
	async () => {
		await nextTick();
		if (box.value) {
			box.value.scrollTop = box.value.scrollHeight;
		}
	},
);
</script>

<template>
	<div class="panel-head">
		<h2>日志</h2>
		<button class="btn small" @click="clear">清空</button>
	</div>
	<div ref="box" class="log-box">
		<div v-for="(e, i) in entries" :key="i" class="log-line" :class="e.level">
			<span class="t">[{{ e.time }}]</span>
			<span class="m">{{ e.message }}</span>
		</div>
	</div>
</template>
