/*---------------------------------------------------------------------------------------------
 *  Main-process services (DI-constructed singletons).
 *
 *  LogService     — structured log entries: console + Emitter (the log channel
 *                   forwards the Emitter to the renderer; no webContents.send here)
 *  CameraService  — owns the single G1Camera instance; disposing the service
 *                   detaches the TCP stream and fires the connection event.
 *--------------------------------------------------------------------------------------------*/

import { Emitter, Event } from 'vs/base/common/event.js';
import { Disposable } from 'vs/base/common/lifecycle.js';
import { createDecorator } from 'vs/platform/instantiation/common/instantiation.js';
import { G1Camera, G1ProtocolError } from '../../G1Camera';
import type { ActionDescriptor, ICameraClient, LogEntry, ParamInfo, QuickActionId } from '../shared/ipc';
import { getActionRegistry, getParamRegistry } from './registries';

// ============================================================
// LogService
// ============================================================

export const ILogService = createDecorator<ILogService>('g1.logService');

export interface ILogService {
	readonly _serviceBrand: undefined;
	readonly onDidLog: Event<LogEntry>;
	info(message: string): void;
	success(message: string): void;
	error(message: string): void;
}

export class LogService extends Disposable implements ILogService {
	declare readonly _serviceBrand: undefined;

	private readonly _onDidLog = this._register(new Emitter<LogEntry>());
	readonly onDidLog: Event<LogEntry> = this._onDidLog.event;

	info(message: string): void { this._log('info', message); }
	success(message: string): void { this._log('success', message); }
	error(message: string): void { this._log('error', message); }

	private _log(level: LogEntry['level'], message: string): void {
		const entry: LogEntry = {
			time: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
			level,
			message,
		};
		console.log(`[${entry.level}] ${entry.message}`);
		this._onDidLog.fire(entry);
	}
}

// ============================================================
// CameraService
// ============================================================

export const ICameraService = createDecorator<ICameraService>('g1.cameraService');

/** Main-process camera service — implements the contract the renderer consumes via ProxyChannel. */
export interface ICameraService extends ICameraClient {
	readonly _serviceBrand: undefined;
}

export class CameraService extends Disposable implements ICameraService {
	declare readonly _serviceBrand: undefined;

	private readonly camera = this._register(new G1Camera());

	readonly onDidChangeConnection: Event<boolean> = this.camera.onDidChangeConnection;

	constructor(@ILogService private readonly logService: ILogService) {
		super();
		this._register(this.camera.onDidChangeConnection((connected) => {
			this.logService.info(connected ? '相机连接已建立' : '相机连接已断开');
		}));
	}

	async connect(host: string, port: number): Promise<void> {
		this.logService.info(`正在连接 ${host}:${port} …`);
		try {
			await this.camera.connect(host, port);
			this.logService.success(`已连接相机 ${host}:${port}`);
		} catch (err) {
			this.logService.error(`连接失败: ${err instanceof Error ? err.message : String(err)}`);
			throw err;
		}
	}

	async disconnect(): Promise<void> {
		this.camera.disconnect();
		this.logService.info('已断开连接');
	}

	async isConnected(): Promise<boolean> {
		return this.camera.isConnected();
	}

	async runAction(id: QuickActionId, arg?: number): Promise<void> {
		const descriptor = getActionRegistry().get(id);
		if (!descriptor) {
			this.logService.error(`未知快捷指令: ${id}`);
			throw new Error(`未知快捷指令: ${id}`);
		}
		this.logService.info(`执行快捷指令: ${descriptor.label}`);
		try {
			await descriptor.run(this.camera, arg);
			this.logService.success(`快捷指令完成: ${descriptor.label}`);
			if (id === 'reboot') {
				this.logService.info('相机正在重启，稍后可重新连接');
			}
		} catch (err) {
			this.logService.error(`快捷指令失败 (${descriptor.label}): ${err instanceof Error ? err.message : String(err)}`);
			throw err;
		}
	}

	async getActions(): Promise<ActionDescriptor[]> {
		return getActionRegistry().getActions();
	}

	async getParams(): Promise<ParamInfo[]> {
		this.logService.info('读取全部参数 …');
		const params: ParamInfo[] = [];
		for (const def of getParamRegistry().all()) {
			const base = { ...def, type: def.type as ParamInfo['type'] };
			try {
				params.push({ ...base, value: await this.camera.getParam(def.id) });
			} catch (err) {
				if (err instanceof G1ProtocolError && err.unsupported) {
					params.push({ ...base, value: null, error: err.errorText, unsupported: true });
				} else {
					params.push({ ...base, value: null, error: err instanceof Error ? err.message : String(err) });
				}
			}
		}
		const unsupported = params.filter((p) => p.unsupported).length;
		const failed = params.filter((p) => p.error !== undefined && !p.unsupported).length;
		if (failed > 0) {
			this.logService.error(`参数读取完成：${failed} 个失败，${unsupported} 个固件不支持（共 ${params.length} 个）`);
		} else if (unsupported > 0) {
			this.logService.info(`参数读取完成，共 ${params.length} 个（${unsupported} 个固件不支持）`);
		} else {
			this.logService.success(`参数读取完成，共 ${params.length} 个参数`);
		}
		return params;
	}

	async setParam(id: number, value: number | string): Promise<void> {
		const def = getParamRegistry().get(id);
		if (!def) {
			throw new Error(`未知参数 ID: 0x${id.toString(16)}`);
		}
		this.logService.info(`设置参数 ${def.name} = ${value}`);
		try {
			await this.camera.setParam(id, value);
			this.logService.success(`设置成功: ${def.name} = ${value}`);
		} catch (err) {
			this.logService.error(`设置失败 (${def.name}): ${err instanceof Error ? err.message : String(err)}`);
			throw err;
		}
	}
}
