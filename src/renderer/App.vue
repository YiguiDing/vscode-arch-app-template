<script setup lang="ts">
import { computed, provide, ref } from 'vue';
import type { ICameraClient, ILogClient } from '../shared/ipc';
import { useCameraStatus, useLogs } from './composables';
import { cameraKey, logKey } from './services';
import LogPanel from './components/LogPanel.vue';
import ParamsTable from './components/ParamsTable.vue';
import QuickActions from './components/QuickActions.vue';

const props = defineProps<{
	camera: ICameraClient;
	log: ILogClient;
}>();

provide(cameraKey, props.camera);
provide(logKey, props.log);

// ---- toolbar: connection panel ----

const { connected } = useCameraStatus(props.camera);
const { append } = useLogs(props.log);

const host = ref('192.168.1.1');
const port = ref(8888);
const busy = ref(false);
const statusText = computed(() => (connected.value ? '已连接' : '未连接'));

function errorMessage(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

async function onConnect(): Promise<void> {
	const h = host.value.trim();
	if (!h) {
		append('error', '请输入相机 IP 地址');
		return;
	}
	busy.value = true;
	try {
		await props.camera.connect(h, Number(port.value));
	} catch (err) {
		append('error', errorMessage(err));
	} finally {
		busy.value = false;
	}
}

async function onDisconnect(): Promise<void> {
	busy.value = true;
	try {
		await props.camera.disconnect();
	} catch (err) {
		append('error', errorMessage(err));
	} finally {
		busy.value = false;
	}
}
</script>

<template>
	<header class="toolbar">
		<div class="brand">
			<h1>G1 相机控制</h1>
			<span class="badge" :class="connected ? 'on' : 'off'">{{ statusText }}</span>
		</div>
		<div class="connect-panel">
			<input v-model="host" type="text" spellcheck="false" />
			<input v-model.number="port" type="number" min="1" max="65535" />
			<button class="btn primary" :disabled="busy" @click="onConnect">连接</button>
			<button class="btn" :disabled="busy" @click="onDisconnect">断开</button>
		</div>
	</header>

	<main class="content">
		<section class="panel quick-panel">
			<h2>快捷指令</h2>
			<QuickActions />
		</section>

		<section class="panel params-panel">
			<ParamsTable />
		</section>

		<section class="panel log-panel">
			<LogPanel />
		</section>
	</main>
</template>
