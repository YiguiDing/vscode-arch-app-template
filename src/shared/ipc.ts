/*---------------------------------------------------------------------------------------------
 *  Shared IPC contract — the single source of truth for everything that
 *  crosses the main / preload / renderer boundary.
 *
 *  The *same* interfaces are implemented by the main-process service and
 *  consumed by the renderer through ProxyChannel, so the two sides cannot
 *  drift apart without a compile error.
 *--------------------------------------------------------------------------------------------*/

import type { Event } from 'vs/base/common/event.js';
import { createDecorator } from 'vs/platform/instantiation/common/instantiation.js';

// ---- data types ----

export interface LogEntry {
	time: string;
	level: 'info' | 'success' | 'error';
	message: string;
}

export interface ParamInfo {
	id: number;
	name: string;
	/** Serialized param type — a plain union here (JSON-safe, template-friendly). */
	type: 'int' | 'string';
	values?: Record<number, string>;
	byteCount?: number;
	value: number | string | null;
	error?: string;
	/** true = 相机固件不支持该参数（并非故障） */
	unsupported?: boolean;
}

// ---- quick actions ----

export type QuickActionId =
	| 'capturePhoto'
	| 'toggleRecord'
	| 'zoomIn'
	| 'zoomOut'
	| 'setColorMode'
	| 'toggleWifi'
	| 'calibrateGyro'
	| 'reboot'
	| 'formatSDCard';

/** A preset argument shown as its own button (e.g. 彩色模式 / 黑白模式). */
export interface ActionArgument {
	label: string;
	arg: number;
}

/** Action metadata pushed to the UI (rendered from getActions(), no stringly-typed data-action). */
export interface ActionDescriptor {
	id: QuickActionId;
	label: string;
	/** Button styling for destructive actions. */
	style?: 'danger' | 'danger-outline';
	/** Confirm message shown before running the action (UI-side window.confirm). */
	confirm?: string;
	/** When present the UI renders one button per preset instead of a single button. */
	presets?: ActionArgument[];
}

// ---- service contracts ----

export interface ICameraClient {
	readonly onDidChangeConnection: Event<boolean>;

	connect(host: string, port: number): Promise<void>;
	disconnect(): Promise<void>;
	isConnected(): Promise<boolean>;

	runAction(id: QuickActionId, arg?: number): Promise<void>;
	getActions(): Promise<ActionDescriptor[]>;

	getParams(): Promise<ParamInfo[]>;
	setParam(id: number, value: number | string): Promise<void>;
}
export const ICameraClient = createDecorator<ICameraClient>('g1.cameraClient');

export interface ILogClient {
	readonly onDidLog: Event<LogEntry>;
}
export const ILogClient = createDecorator<ILogClient>('g1.logClient');

// ---- channel names ----

/** One channel per service, consumed by both ProxyChannel.fromService and toService. */
export const ChannelNames = {
	camera: 'camera',
	log: 'log',
} as const;
