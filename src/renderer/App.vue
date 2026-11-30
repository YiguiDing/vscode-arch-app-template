<script setup lang="ts">
/*---------------------------------------------------------------------------------------------
 *  Counter UI — state lives in the main process; every button calls through
 *  the channel and the result arrives back both as the method return value
 *  AND as the onDidChange event. The DisposableStore + onUnmounted pair keeps
 *  the subscription leak-free.
 *--------------------------------------------------------------------------------------------*/

import { onMounted, onUnmounted, ref } from 'vue';
import { DisposableStore } from 'vs/base/common/lifecycle.js';
import type { ICounterClient } from '../shared/ipc';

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
async function run(op: () => Promise<number>): Promise<void> {
	await op();
}
</script>

<template>
	<div class="counter">
		<h1>Counter</h1>
		<p class="value">{{ count }}</p>
		<div class="buttons">
			<button @click="run(props.counter.decrement)">−1</button>
			<button @click="run(props.counter.reset)">Reset</button>
			<button @click="run(props.counter.increment)">+1</button>
		</div>
		<p class="hint">状态存于主进程 CounterService，改动经 MessagePort 通道推回。</p>
	</div>
</template>
