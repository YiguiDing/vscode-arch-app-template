/*---------------------------------------------------------------------------------------------
 *  CounterService — the "server" of this example, now exercising four vs
 *  mechanisms beyond the base event/lifecycle pair:
 *
 *   commands    CommandsRegistry is the action layer (see registerCounterCommands);
 *               the channel only forwards `runCommand(id)`.
 *   logging     vs/platform/log ILogService + ConsoleLogger (no hand-written logger).
 *   cancellation CancellationTokenSource + `timeout(ms, token)` from async.ts;
 *               a canceled bulk run surfaces as CancellationError and is
 *               classified with `isCancellationError` from errors.ts.
 *   lifecycle   `isBusy()` feeds the quit-veto check in main.ts (handleVetos).
 *--------------------------------------------------------------------------------------------*/

import { CancellationTokenSource } from 'vs/base/common/cancellation.js';
import { timeout } from 'vs/base/common/async.js';
import { isCancellationError } from 'vs/base/common/errors.js';
import { Emitter, Event } from 'vs/base/common/event.js';
import { Disposable, toDisposable, type IDisposable } from 'vs/base/common/lifecycle.js';
import { CommandsRegistry } from 'vs/platform/commands/common/commands.js';
import { IInstantiationService, createDecorator } from 'vs/platform/instantiation/common/instantiation.js';
import { ILogService } from 'vs/platform/log/common/log.js';
import type { CounterCommandId, ICounterClient } from '../shared/ipc';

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

	// command handlers (main-process only — not part of the channel contract)
	increment(): number;
	decrement(): number;
	reset(): number;
	bulkIncrement(): Promise<void>;
	cancelBulk(): void;
	/** true while a bulk run is in flight — drives the quit-veto in main.ts */
	isBusy(): boolean;
}

export class CounterService extends Disposable implements ICounterService {
	// zero-cost placeholder — emits nothing, satisfies the interface marker
	declare readonly _serviceBrand: undefined;

	private _count = 0;
	private _bulkCts: CancellationTokenSource | undefined;

	private readonly _onDidChange = this._register(new Emitter<number>());
	readonly onDidChange: Event<number> = this._onDidChange.event;

	constructor(
		@ILogService private readonly log: ILogService,
		@IInstantiationService private readonly instantiationService: IInstantiationService,
	) {
		super();
		// cancel any in-flight bulk work when the service goes away
		this._register(toDisposable(() => this._bulkCts?.cancel()));
		this.log.info('CounterService created');
	}

	// ---- channel surface ----

	async getCount(): Promise<number> {
		return this._count;
	}

	async runCommand(id: CounterCommandId): Promise<number> {
		const command = CommandsRegistry.getCommand(id);
		if (!command) {
			throw new Error(`Unknown command: ${id}`);
		}
		await this.instantiationService.invokeFunction((accessor) => Promise.resolve(command.handler(accessor)));
		return this._count;
	}

	// ---- command handlers ----

	increment(): number {
		this._set(this._count + 1);
		return this._count;
	}

	decrement(): number {
		this._set(this._count - 1);
		return this._count;
	}

	reset(): number {
		this._set(0);
		return this._count;
	}

	/** Ten slow increments; cancellable at any step via counter.cancel. */
	async bulkIncrement(): Promise<void> {
		this._bulkCts?.cancel();

		const cts = new CancellationTokenSource();
		this._bulkCts = cts;
		this.log.info(`bulk: starting from ${this._count}`);

		try {
			for (let i = 0; i < 10; i++) {
				await timeout(200, cts.token); // rejects with CancellationError on cancel
				this._set(this._count + 1);
			}
			this.log.info(`bulk: finished at ${this._count}`);
		} catch (err) {
			if (isCancellationError(err)) {
				this.log.warn(`bulk: cancelled at ${this._count}`);
			} else {
				throw err;
			}
		} finally {
			if (this._bulkCts === cts) {
				this._bulkCts = undefined;
			}
			cts.dispose();
		}
	}

	cancelBulk(): void {
		this._bulkCts?.cancel();
	}

	isBusy(): boolean {
		return this._bulkCts !== undefined;
	}

	private _set(value: number): void {
		this._count = value;
		this._onDidChange.fire(this._count);
	}
}

// ============================================================
// Command registration — vscode's action layer.
// Handlers receive a ServicesAccessor; the service is resolved lazily so the
// registration itself needs nothing at module load.
// ============================================================

export function registerCounterCommands(): IDisposable[] {
	const register = (id: CounterCommandId, run: (service: ICounterService) => unknown): IDisposable =>
		CommandsRegistry.registerCommand(id, (accessor) => run(accessor.get(ICounterService)));

	return [
		register('counter.increment', (s) => s.increment()),
		register('counter.decrement', (s) => s.decrement()),
		register('counter.reset', (s) => s.reset()),
		register('counter.bulk', (s) => s.bulkIncrement()),
		register('counter.cancel', (s) => s.cancelBulk()),
	];
}
