<script setup lang="ts">
import { inject, onMounted, ref } from 'vue';
import type { ActionDescriptor } from '../../shared/ipc';
import { useLogs } from '../composables';
import { cameraKey, logKey } from '../services';

const camera = inject(cameraKey)!;
const log = inject(logKey)!;

const actions = ref<ActionDescriptor[]>([]);
const busy = ref(false);

const { append } = useLogs(log);

onMounted(async () => {
	try {
		actions.value = await camera.getActions();
	} catch (err) {
		append('error', err instanceof Error ? err.message : String(err));
	}
});

async function run(desc: ActionDescriptor, arg?: number): Promise<void> {
	if (desc.confirm && !window.confirm(desc.confirm)) {
		return;
	}
	busy.value = true;
	try {
		await camera.runAction(desc.id, arg);
	} catch (err) {
		append('error', err instanceof Error ? err.message : String(err));
	} finally {
		busy.value = false;
	}
}
</script>

<template>
	<div class="quick-grid">
		<template v-for="desc in actions" :key="desc.id">
			<button
				v-if="!desc.presets"
				class="btn quick"
				:class="desc.style"
				:disabled="busy"
				@click="run(desc)"
			>
				{{ desc.label }}
			</button>
			<button
				v-for="preset in desc.presets"
				v-else
				:key="`${desc.id}:${preset.arg}`"
				class="btn quick"
				:disabled="busy"
				@click="run(desc, preset.arg)"
			>
				{{ preset.label }}
			</button>
		</template>
	</div>
	<p class="hint">提示：重启后相机约 10 秒恢复，请手动重新连接。</p>
</template>
