/*---------------------------------------------------------------------------------------------
 *  ElectronMain — the main-process application object, DI-constructed.
 *
 *  Owns the window, hosts the channel server (ProxyChannel over a MessagePort
 *  handed to the renderer), and registers app lifecycle listeners as
 *  disposables. Bootstrap / composition order lives in main.ts.
 *--------------------------------------------------------------------------------------------*/

import { app, BrowserWindow } from 'electron';
import * as path from 'node:path';
import { Disposable, DisposableStore, MutableDisposable, toDisposable } from 'vs/base/common/lifecycle.js';
import { ProxyChannel } from 'vs/base/parts/ipc/common/ipc.js';
import { ILogService } from 'vs/platform/log/common/log.js';
import { ChannelNames } from '../shared/ipc';
import { ICounterService } from './counterService';
import { MessagePortServer } from './ipc';

export class ElectronMain extends Disposable {
	private readonly portServer: MessagePortServer;
	private readonly channelDisposables = this._register(new DisposableStore());
	private readonly windowPort = this._register(new MutableDisposable());
	private mainWindow: BrowserWindow | null = null;
	private readonly isSmoke = process.argv.includes('--smoke');

	constructor(
		@ICounterService private readonly counter: ICounterService,
		@ILogService private readonly log: ILogService,
	) {
		super();

		// ProxyChannel mirrors the service: events (onXxx) become listen(),
		// everything else becomes call(). The renderer gets the same shape back
		// via ProxyChannel.toService<ICounterClient>().
		this.portServer = this._register(new MessagePortServer());
		this.portServer.registerChannel(ChannelNames.counter, ProxyChannel.fromService(this.counter, this.channelDisposables));

		this.registerAppLifecycle();
		this.createWindow();
	}

	// ============================================================
	// Window
	// ============================================================

	private createWindow(): void {
		const win = new BrowserWindow({
			width: 520,
			height: 400,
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

	// ============================================================
	// App lifecycle — every listener registered for disposal
	// ============================================================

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
