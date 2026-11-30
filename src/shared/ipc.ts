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

export interface ICounterClient {
	/** Fires with the new value after every change (main-process Emitter, relayed by the channel). */
	readonly onDidChange: Event<number>;

	getCount(): Promise<number>;
	increment(): Promise<number>;
	decrement(): Promise<number>;
	reset(): Promise<number>;
}

export const ICounterClient = createDecorator<ICounterClient>('app.counterClient');

/** One channel per service, consumed by both ProxyChannel.fromService and toService. */
export const ChannelNames = {
	counter: 'counter',
} as const;
