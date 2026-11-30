/*---------------------------------------------------------------------------------------------
 *  CounterService — the whole "server" of this example.
 *
 *  State lives here, in the main process. Every mutation fires the Emitter;
 *  the channel forwards it to the renderer (via ProxyChannel), where the UI
 *  subscribes with useEvent-style glue. Disposing the service disposes the
 *  Emitter — nothing to clean up by hand.
 *--------------------------------------------------------------------------------------------*/

import { Emitter, Event } from 'vs/base/common/event.js';
import { Disposable } from 'vs/base/common/lifecycle.js';
import { createDecorator } from 'vs/platform/instantiation/common/instantiation.js';
import type { ICounterClient } from '../shared/ipc';

export const ICounterService = createDecorator<ICounterService>('app.counterService');

export interface ICounterService extends ICounterClient {
	readonly _serviceBrand: undefined;
}

export class CounterService extends Disposable implements ICounterService {
	declare readonly _serviceBrand: undefined;

	private _count = 0;

	private readonly _onDidChange = this._register(new Emitter<number>());
	readonly onDidChange: Event<number> = this._onDidChange.event;

	async getCount(): Promise<number> {
		return this._count;
	}

	async increment(): Promise<number> {
		this._count++;
		this._onDidChange.fire(this._count);
		return this._count;
	}

	async decrement(): Promise<number> {
		this._count--;
		this._onDidChange.fire(this._count);
		return this._count;
	}

	async reset(): Promise<number> {
		this._count = 0;
		this._onDidChange.fire(this._count);
		return this._count;
	}
}
