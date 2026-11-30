/*---------------------------------------------------------------------------------------------
 *  UI glue — vs Event<T> → Vue reactivity.
 *
 *  useEvent is the bridge and the showcase of the Disposable discipline on the
 *  component side: subscriptions happen in onMounted, a DisposableStore
 *  collects them, onUnmounted disposes the whole store — unmounting can never
 *  leak a subscription.
 *--------------------------------------------------------------------------------------------*/

import { onMounted, onUnmounted, ref, shallowRef, watch, type Ref } from 'vue';
import type { Event } from 'vs/base/common/event.js';
import { DisposableStore } from 'vs/base/common/lifecycle.js';
import type { ICameraClient, ILogClient, LogEntry } from '../shared/ipc';

export function useEvent<T>(event: Event<T>): Ref<T | undefined> {
	// shallowRef: event payloads are replaced wholesale, deep unwrapping is
	// unnecessary (and would mangle the generic)
	const value = shallowRef<T | undefined>(undefined);
	const store = new DisposableStore();

	onMounted(() => {
		store.add(event((v) => { value.value = v; }));
	});

	onUnmounted(() => {
		store.dispose();
	});

	return value;
}

// ============================================================
// Camera connection state — EVENT-DRIVEN: one initial isConnected() call
// seeds the ref, every later change arrives via onDidChangeConnection.
// (The old 2-second polling loop is gone — the badge flips the instant the
// TCP stream opens or dies.)
// ============================================================

export function useCameraStatus(camera: ICameraClient): { connected: Ref<boolean | undefined> } {
	const connected = useEvent(camera.onDidChangeConnection);
	onMounted(async () => {
		if (connected.value === undefined) {
			connected.value = await camera.isConnected();
		}
	});
	return { connected };
}

// ============================================================
// Logs — server-side entries arrive via the log channel event; renderer-side
// validation errors are appended locally (they never reach the main process).
// Capped at 500 lines like the old renderer.
// ============================================================

const MAX_LOG_LINES = 500;

export function useLogs(log: ILogClient): {
	entries: Ref<LogEntry[]>;
	/** Append a renderer-local entry (not sent to the main process). */
	append(level: LogEntry['level'], message: string): void;
	clear(): void;
} {
	const entries = ref<LogEntry[]>([]);
	const incoming = useEvent(log.onDidLog);

	watch(incoming, (entry) => {
		if (entry) {
			push(entry);
		}
	});

	function push(entry: LogEntry): void {
		entries.value.push(entry);
		if (entries.value.length > MAX_LOG_LINES) {
			entries.value.splice(0, entries.value.length - MAX_LOG_LINES);
		}
	}

	return {
		entries,
		append: (level, message) => push({
			time: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
			level,
			message,
		}),
		clear: () => { entries.value = []; },
	};
}
