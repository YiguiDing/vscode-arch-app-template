/*---------------------------------------------------------------------------------------------
 *  Main process — bootstrap (DI composition) + application object (window &
 *  channels). The minimal vs-architecture shape:
 *
 *    ServiceCollection  ->  createInstance(ElectronMain)  ->  ProxyChannel.fromService
 *    (组合根,唯一接线点)     (构造器注入,装饰器声明依赖)        (服务对象即协议)
 *
 *  On quit, disposing the container disposes the services (and their
 *  Emitters) — the whole dispose chain, with zero manual cleanup calls.
 *--------------------------------------------------------------------------------------------*/

import { app, BrowserWindow } from 'electron';
import * as path from 'node:path';
import { Disposable, DisposableStore, MutableDisposable, toDisposable } from 'vs/base/common/lifecycle.js';
import { ProxyChannel } from 'vs/base/parts/ipc/common/ipc.js';
import { SyncDescriptor } from 'vs/platform/instantiation/common/descriptors.js';
import { InstantiationService } from 'vs/platform/instantiation/common/instantiationService.js';
import { ServiceCollection } from 'vs/platform/instantiation/common/serviceCollection.js';
import { ChannelNames } from '../shared/ipc';
import { CounterService, ICounterService } from './counterService';
import { MessagePortServer } from './ipc';

export class ElectronMain extends Disposable {
	private readonly portServer: MessagePortServer;
	private readonly channelDisposables = this._register(new DisposableStore());
	private readonly windowPort = this._register(new MutableDisposable());
	private mainWindow: BrowserWindow | null = null;
	private readonly isSmoke = process.argv.includes('--smoke');

	constructor(@ICounterService private readonly counter: ICounterService) {
		super();

		// ProxyChannel mirrors the service: events (onXxx) become listen(),
		// everything else becomes call(). The renderer gets the same shape back
		// via ProxyChannel.toService<ICounterClient>().
		this.portServer = this._register(new MessagePortServer());
		this.portServer.registerChannel(ChannelNames.counter, ProxyChannel.fromService(this.counter, this.channelDisposables));

		this.registerAppLifecycle();
		this.createWindow();
	}

	private createWindow(): void {
		const win = new BrowserWindow({
			width: 480,
			height: 360,
			title: 'Counter (vs architecture)',
			autoHideMenuBar: true,
			show: !this.isSmoke,
			webPreferences: {
				preload: path.join(__dirname, '../preload/index.js'),
				contextIsolation: true,
				nodeIntegration: false,
				sandbox: true,
			},
		});
		this.mainWindow = win;

		this._register(toDisposable(() => {
			if (win && !win.isDestroyed()) {
				win.destroy();
			}
		}));

		if (this.isSmoke) {
			this.attachSmokeHooks(win);
		}

		// hand a MessagePort to the renderer on every document load
		win.webContents.on('did-finish-load', () => {
			if (!win.isDestroyed()) {
				this.windowPort.value = this.portServer.connectWindow(win.webContents);
			}
		});

		win.on('closed', () => {
			this.mainWindow = null;
		});

		const devUrl = process.env.VITE_DEV_SERVER_URL;
		if (devUrl) {
			void win.loadURL(devUrl);
		} else {
			void win.loadFile(path.join(app.getAppPath(), 'dist', 'renderer', 'index.html'));
		}
	}

	/** `electron . --smoke`: hidden window, print SMOKE_OK and exit once the page loads. */
	private attachSmokeHooks(win: BrowserWindow): void {
		(win.webContents as unknown as {
			on: (ev: string, cb: (...args: unknown[]) => void) => void;
		}).on('console-message', (...args: unknown[]) => {
			const ev = args[0] as { level?: string; message?: string } | undefined;
			const level = typeof ev?.level === 'string' ? ev.level : String(args[1] ?? '');
			const message = typeof ev?.message === 'string' ? ev.message : String(args[2] ?? '');
			console.log(`[renderer:${level}] ${message}`);
		});
		win.webContents.once('did-fail-load', (_e, code, desc) => {
			console.error(`SMOKE_FAIL: ${code} ${desc}`);
			app.exit(1);
		});
		win.webContents.once('did-finish-load', () => {
			console.log('SMOKE_OK');
			setTimeout(() => app.quit(), 300);
		});
	}

	private registerAppLifecycle(): void {
		const onActivate = () => {
			if (BrowserWindow.getAllWindows().length === 0) {
				this.createWindow();
			}
		};
		const onWindowAllClosed = () => {
			if (process.platform !== 'darwin') {
				app.quit();
			}
		};

		app.on('activate', onActivate);
		app.on('window-all-closed', onWindowAllClosed);
		this._register(toDisposable(() => app.off('activate', onActivate)));
		this._register(toDisposable(() => app.off('window-all-closed', onWindowAllClosed)));
	}
}

// ============================================================
// Bootstrap — the only place where the object graph is assembled
// ============================================================

const services = new ServiceCollection();
services.set(ICounterService, new SyncDescriptor(CounterService));

const instantiationService = new InstantiationService(services);

app.whenReady().then(() => {
	instantiationService.createInstance(ElectronMain);
});

app.on('before-quit', () => {
	instantiationService.dispose();
});
