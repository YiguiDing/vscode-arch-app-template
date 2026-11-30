/*---------------------------------------------------------------------------------------------
 *  Main entry + application object (bootstrap is just DI composition).
 *
 *   1. initialize the registries from the protocol layer's static tables
 *   2. assemble the ServiceCollection
 *   3. createInstance(ElectronMain) — constructor injection resolves the rest
 *   4. on quit, dispose the container -> services -> camera (the whole
 *      dispose chain), instead of ad-hoc disconnect calls.
 *--------------------------------------------------------------------------------------------*/

import { app, BrowserWindow } from 'electron';
import * as path from 'node:path';
import { Disposable, DisposableStore, MutableDisposable, toDisposable } from 'vs/base/common/lifecycle.js';
import { ProxyChannel } from 'vs/base/parts/ipc/common/ipc.js';
import { SyncDescriptor } from 'vs/platform/instantiation/common/descriptors.js';
import { InstantiationService } from 'vs/platform/instantiation/common/instantiationService.js';
import { ServiceCollection } from 'vs/platform/instantiation/common/serviceCollection.js';
import { PARAM_DEFS } from '../../G1Camera';
import { ChannelNames } from '../shared/ipc';
import { MessagePortServer } from './ipc';
import { registerBuiltinActions, registerBuiltinParams } from './registries';
import { CameraService, ICameraService, ILogService, LogService } from './services';

export class ElectronMain extends Disposable {
	private readonly portServer: MessagePortServer;
	private readonly channelDisposables = this._register(new DisposableStore());
	private readonly windowPort = this._register(new MutableDisposable());
	private mainWindow: BrowserWindow | null = null;
	private readonly isSmoke = process.argv.includes('--smoke');

	constructor(
		@ICameraService private readonly camera: ICameraService,
		@ILogService private readonly logService: ILogService,
	) {
		super();

		// ---- channel server: one channel per service, zero forwarding code ----
		// ProxyChannel mirrors the service: events (onXxx) become listen(),
		// everything else becomes call(). The renderer gets the same shape back
		// via ProxyChannel.toService<ICameraClient>().
		this.portServer = this._register(new MessagePortServer());
		this.portServer.registerChannel(ChannelNames.camera, ProxyChannel.fromService(this.camera, this.channelDisposables));
		// event-only view of the log service — no callable methods exposed
		this.portServer.registerChannel(ChannelNames.log, ProxyChannel.fromService({ onDidLog: this.logService.onDidLog }, this.channelDisposables));

		this.registerAppLifecycle();
		this.createWindow();
	}

	// ============================================================
	// Window
	// ============================================================

	private createWindow(): void {
		const win = new BrowserWindow({
			width: 1024,
			height: 760,
			minWidth: 860,
			minHeight: 600,
			title: 'G1 相机控制',
			autoHideMenuBar: true,
			show: !this.isSmoke,
			webPreferences: {
				preload: path.join(__dirname, '../preload/index.js'),
				contextIsolation: true,
				nodeIntegration: false,
				// sandbox: true keeps the preload minimal (only require('electron'))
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
		(win.webContents as unknown as {
			on: (ev: string, cb: (...args: unknown[]) => void) => void;
		}).on('preload-error', (...args: unknown[]) => {
			console.error(`PRELOAD_ERROR: ${String(args[1] ?? '')} ${String(args[2] ?? '')}`);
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
			void this.camera.disconnect();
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
// Bootstrap
// ============================================================

registerBuiltinParams(Object.values(PARAM_DEFS));
registerBuiltinActions();

const services = new ServiceCollection();
services.set(ILogService, new SyncDescriptor(LogService));
services.set(ICameraService, new SyncDescriptor(CameraService));

const instantiationService = new InstantiationService(services);

app.whenReady().then(() => {
	instantiationService.createInstance(ElectronMain);
});

app.on('before-quit', () => {
	instantiationService.dispose();
});
