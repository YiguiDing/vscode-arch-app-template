<script setup lang="ts">
/*---------------------------------------------------------------------------------------------
 *  Counter UI — state lives in the main process. Actions are triggered by
 *  COMMAND ID (vs CommandsRegistry in the main process), never by calling
 *  service methods directly; the display is driven purely by the onDidChange
 *  event, so any mutation (bulk run, command, future features) updates the UI.
 *  The DisposableStore + onUnmounted pair keeps the subscription leak-free.
 *--------------------------------------------------------------------------------------------*/

import { onMounted, onUnmounted, ref } from 'vue';
import { DisposableStore } from 'vs/base/common/lifecycle.js';
import type { CounterCommandId, ICounterClient } from '../shared/ipc';

const props = defineProps<{ counter: ICounterClient }>();

const count = ref(0);
const store = new DisposableStore();

onMounted(async () => {
	// seed with the current server value, then let events drive it
	count.value = await props.counter.getCount();
	store.add(props.counter.onDidChange((v) => { count.value = v; }));
});

onUnmounted(() => {
	store.dispose();
});

// The display is event-driven (onDidChange): the call return value is only
// used for confirmation/errors — in vs idiom the event is the single source
// of state truth, so any mutation (from anywhere) updates the UI.

// trigger style A: direct cross-process function call (typed method)
async function call(op: () => Promise<unknown>): Promise<void> {
	await op();
}

// trigger style B: command id through the vs CommandsRegistry action layer
async function exec(id: CounterCommandId): Promise<void> {
	await props.counter.runCommand(id);
}
</script>

<template>
	<div class="counter">
		<h1>Counter</h1>
		<p class="value">{{ count }}</p>
		<div class="buttons primary-row">
			<button @click="call(props.counter.decrement)">−1</button>
			<button @click="call(props.counter.reset)">Reset</button>
			<button @click="call(props.counter.increment)">+1</button>
		</div>
		<div class="buttons">
			<button class="secondary" @click="exec('counter.bulk')">慢速 +10(命令)</button>
			<button class="secondary" @click="exec('counter.cancel')">取消(命令)</button>
		</div>
		<p class="hint">
			状态 = 主进程 CounterService,变化经 MessagePort 通道推回。两种触发风格:
			±1/Reset 走直接函数调用,bulk/取消走 CommandsRegistry 命令 id。
			慢速批量运行中退出会被否决。
		</p>
	</div>
</template>
