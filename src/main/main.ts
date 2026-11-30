/*---------------------------------------------------------------------------------------------
 *  Main entry — composition root only: assemble the object graph, register
 *  commands, and own the quit flow. The application object (window, channels)
 *  is ElectronMain; services live in counterService.ts.
 *
 *    ServiceCollection  ->  createInstance(ElectronMain)  ->  ProxyChannel.fromService
 *    (组合根,唯一接线点)     (构造器注入,装饰器声明依赖)        (服务对象即协议)
 *
 *  Quit flow (vs/platform/lifecycle handleVetos — the mechanism behind
 *  vscode's "are you sure you want to quit" prompts):
 *    before-quit -> veto checks -> (not vetoed) command dispose -> container
 *    dispose (services, window) -> log dispose -> quit
 *--------------------------------------------------------------------------------------------*/

import { app } from 'electron';
import { onUnexpectedError } from 'vs/base/common/errors.js';
import { SyncDescriptor } from 'vs/platform/instantiation/common/descriptors.js';
import { InstantiationService } from 'vs/platform/instantiation/common/instantiationService.js';
import { ServiceCollection } from 'vs/platform/instantiation/common/serviceCollection.js';
import { handleVetos } from 'vs/platform/lifecycle/common/lifecycle.js';
import { ConsoleLogger, ILogService, LogLevel } from 'vs/platform/log/common/log.js';
import { LogService } from 'vs/platform/log/common/logService.js';
import { CounterService, ICounterService, registerCounterCommands } from './counterService';
import { ElectronMain } from './electronMain';

// ============================================================
// Object graph
// ============================================================

// vs/platform/log: vscode's own logger instead of a hand-written one
const logService = new LogService(new ConsoleLogger(LogLevel.Info));

const services = new ServiceCollection();
services.set(ILogService, logService);
services.set(ICounterService, new SyncDescriptor(CounterService));

const instantiationService = new InstantiationService(services);

// action layer: command ids -> handlers (handlers resolve services lazily)
const commandDisposables = registerCounterCommands();

// ============================================================
// Startup
// ============================================================

app.whenReady().then(() => {
	instantiationService.createInstance(ElectronMain);
});

// ============================================================
// Quit flow — vetoable while work is in flight
// ============================================================

let quitConfirmed = false;

app.on('before-quit', (e) => {
	if (quitConfirmed) {
		return;
	}
	e.preventDefault();

	const counter = instantiationService.invokeFunction((accessor) => accessor.get(ICounterService));
	// each veto is a boolean or a Promise<boolean>; true = veto the quit
	void handleVetos([counter.isBusy()], onUnexpectedError).then((vetoed) => {
		if (vetoed) {
			logService.warn('quit vetoed: bulk increment still running');
			return;
		}
		quitConfirmed = true;
		// dispose chain: commands -> services (CounterService cancels bulk) -> log
		commandDisposables.forEach((d) => d.dispose());
		instantiationService.dispose();
		logService.dispose();
		app.quit();
	});
});
