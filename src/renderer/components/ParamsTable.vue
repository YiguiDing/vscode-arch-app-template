<script setup lang="ts">
import { inject, reactive, ref, watch } from 'vue';
import type { ParamInfo } from '../../shared/ipc';
import { useCameraStatus, useLogs } from '../composables';
import { cameraKey, logKey } from '../services';

const camera = inject(cameraKey)!;
const log = inject(logKey)!;

const { connected } = useCameraStatus(camera);
const { append } = useLogs(log);

const params = ref<ParamInfo[]>([]);
const loading = ref(false);
/** Per-row pending input values (initialized on load). */
const setValues = reactive<Record<number, string>>({});

// auto-load when the connection comes up (old renderer did this after connect)
watch(connected, (c) => {
	if (c) {
		void loadParams();
	}
});

async function loadParams(): Promise<void> {
	loading.value = true;
	try {
		const list = await camera.getParams();
		params.value = list;
		for (const p of list) {
			setValues[p.id] = p.value === null ? '' : String(p.value);
		}
	} catch (err) {
		append('error', err instanceof Error ? err.message : String(err));
	} finally {
		loading.value = false;
	}
}

function valueText(p: ParamInfo): string {
	if (p.unsupported) {
		return `固件不支持 (${p.error})`;
	}
	if (p.error !== undefined) {
		return `读取失败: ${p.error}`;
	}
	if (p.value === null) {
		return '-';
	}
	if (p.type === 'int' && p.values) {
		const label = p.values[p.value as number];
		return label !== undefined ? `${label} (${p.value})` : String(p.value);
	}
	return String(p.value);
}

function valueClass(p: ParamInfo): string {
	if (p.unsupported) {
		return 'param-value unsupported';
	}
	if (p.error !== undefined) {
		return 'param-value error';
	}
	return 'param-value';
}

function maxFor(p: ParamInfo): number {
	return p.byteCount === 2 ? 65535 : 255;
}

async function applyParam(p: ParamInfo): Promise<void> {
	const raw = setValues[p.id];
	let value: number | string;
	if (p.type === 'int') {
		value = Number(raw);
		if (Number.isNaN(value)) {
			return;
		}
	} else {
		value = raw;
	}
	try {
		await camera.setParam(p.id, value);
		void loadParams();
	} catch (err) {
		append('error', err instanceof Error ? err.message : String(err));
	}
}
</script>

<template>
	<div class="panel-head">
		<h2>参数</h2>
		<button class="btn" :disabled="loading" @click="loadParams">读取全部参数</button>
	</div>
	<div class="params-table-wrap">
		<table class="params-table">
			<thead>
				<tr>
					<th>参数</th>
					<th>ID</th>
					<th>当前值</th>
					<th>设置</th>
				</tr>
			</thead>
			<tbody>
				<tr v-if="params.length === 0">
					<td colspan="4" class="placeholder">点击「读取全部参数」加载</td>
				</tr>
				<tr v-for="p in params" :key="p.id" :class="{ 'row-unsupported': p.unsupported }">
					<td>{{ p.name }}</td>
					<td class="param-id">0x{{ p.id.toString(16).toUpperCase().padStart(2, '0') }}</td>
					<td :class="valueClass(p)">{{ valueText(p) }}</td>
					<td>
						<div v-if="p.error === undefined" class="set-cell">
							<select v-if="p.type === 'int' && p.values" v-model="setValues[p.id]">
								<option v-for="(label, v) in p.values" :key="v" :value="v">
									{{ label }} ({{ v }})
								</option>
							</select>
							<input
								v-else-if="p.type === 'int'"
								v-model="setValues[p.id]"
								type="number"
								:min="0"
								:max="maxFor(p)"
							/>
							<input v-else v-model="setValues[p.id]" type="text" />
							<button class="btn small set-btn" @click="applyParam(p)">设置</button>
						</div>
					</td>
				</tr>
			</tbody>
		</table>
	</div>
</template>
