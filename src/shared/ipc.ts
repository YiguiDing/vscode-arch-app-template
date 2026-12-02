/*---------------------------------------------------------------------------------------------
 *  Shared contract — the single source of truth for the counter.
 *
 *  The SAME interface is implemented by the main-process CounterService and
 *  consumed by the renderer through ProxyChannel: ProxyChannel.fromService on
 *  the main side, ProxyChannel.toService<ICounterClient> on the renderer side.
 *  Events (onXxx) become channel listen(), methods become channel call().
 *--------------------------------------------------------------------------------------------*/

import type { Event } from 'vs/base/common/event.js';
import { createDecorator } from 'vs/platform/instantiation/common/instantiation.js';

/**
 * Command ids — the vs CommandsRegistry is the action layer of the main
 * process; the UI triggers actions by id, never by calling methods directly.
 * A typo is a compile error on both sides.
 */
export type CounterCommandId =
	| 'counter.increment'
	| 'counter.decrement'
	| 'counter.reset'
	| 'counter.bulk'
	| 'counter.cancel';

export interface ICounterClient {
	/** Fires with the new value after every change (main-process Emitter, relayed by the channel). */
	readonly onDidChange: Event<number>;

	// Cross-process calls are asynchronous by nature (request/response frames
	// over the channel), so every method is Promise-typed even though the
	// main-process implementation could be synchronous — a sync signature here
	// would type-lie on the renderer side (proxy returns a Promise).

	getCount(): Promise<number>;

	// ---- trigger style A: direct cross-process function calls ----
	// One typed method per operation; ProxyChannel.fromService/toService
	// forward them with zero glue code. (The original style — kept alongside
	// the command layer below; both share the same onDidChange event.)

	increment(): Promise<number>;
	decrement(): Promise<number>;
	reset(): Promise<number>;
	bulkIncrement(): Promise<void>;
	cancelBulk(): Promise<void>;

	// ---- trigger style B: command ids (vs/platform/commands action layer) ----
	// The UI can also trigger actions by id through the CommandsRegistry in
	// the main process — useful when actions need metadata (menus, shortcuts,
	// keybindings) or central interception. Same handlers underneath.

	runCommand(id: CounterCommandId): Promise<number>;
}

// NOTE: no `_serviceBrand` marker on this interface on purpose — it is only
// consumed as a registered INSTANCE (the renderer-side channel proxy), never
// passed through `createInstance()`, so the compile-time DI marker is not
// needed here (see the marker on ICounterService in src/main/counterService.ts).
export const ICounterClient = createDecorator<ICounterClient>('app.counterClient');

/** One channel per service, consumed by both ProxyChannel.fromService and toService. */
export const ChannelNames = {
	counter: 'counter',
} as const;

/** MessagePort handover channel name — main posts it, preload forwards it, renderer receives it. */
export const PORT_MESSAGE_CHANNEL = 'app:port';
