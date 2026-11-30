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
	/**
	 * Compile-time DI marker (vscode idiom, required on every service
	 * interface consumed through `createInstance` + parameter decorators).
	 *
	 * Runtime injection is performed by the `@ICounterService` decorator
	 * (it records the parameter index on the class) — this field does nothing
	 * at runtime and `declare` emits no code. Its job is purely in the
	 * overload resolution of `InstantiationService.createInstance`, whose
	 * `GetLeadingNonServiceArgs` type strips trailing `BrandedService`
	 * parameters (`{ _serviceBrand: undefined }`) from the constructor
	 * signature; without it, `createInstance(ElectronMain)` would fail to
	 * type-check with "expected 1 argument".
	 *
	 * See vs/platform/instantiation/common/instantiation.ts
	 * (BrandedService / GetLeadingNonServiceArgs).
	 */
	readonly _serviceBrand: undefined;
}

export class CounterService extends Disposable implements ICounterService {
	// zero-cost placeholder — emits nothing, satisfies the interface marker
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
