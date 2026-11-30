/*---------------------------------------------------------------------------------------------
 *  Registries — the vs Registry mechanism applied to the two extension points:
 *
 *  ParamRegistry  — the 57 parameter definitions (was a static PARAM_DEFS map)
 *  ActionRegistry — the quick actions (was a QUICK_ACTIONS string map); ids are
 *                   typed (QuickActionId) and labels/confirm texts ship to the UI,
 *                   so the renderer has no stringly-typed action knowledge.
 *
 *  Both register() methods return IDisposable — registration is reversible.
 *--------------------------------------------------------------------------------------------*/

import { toDisposable, type IDisposable } from 'vs/base/common/lifecycle.js';
import { Registry } from 'vs/platform/registry/common/platform.js';
import { ColorMode, ZoomDirection, type G1Camera, type ParamDef } from '../../G1Camera';
import type { ActionDescriptor, QuickActionId } from '../shared/ipc';

// ============================================================
// ParamRegistry
// ============================================================

export const paramRegistryId = 'g1.paramRegistry';

export interface IParamRegistry {
	/** Register a parameter definition. Throws on duplicate id; returns a handle to un-register. */
	register(def: ParamDef): IDisposable;
	get(id: number): ParamDef | undefined;
	all(): IterableIterator<ParamDef>;
}

class ParamRegistryImpl implements IParamRegistry {
	private readonly _defs = new Map<number, ParamDef>();

	register(def: ParamDef): IDisposable {
		if (this._defs.has(def.id)) {
			throw new Error(`Param ID already registered: 0x${def.id.toString(16)} (${def.name})`);
		}
		this._defs.set(def.id, def);
		return toDisposable(() => this._defs.delete(def.id));
	}

	get(id: number): ParamDef | undefined {
		return this._defs.get(id);
	}

	all(): IterableIterator<ParamDef> {
		return this._defs.values();
	}
}

Registry.add(paramRegistryId, new ParamRegistryImpl());

export function getParamRegistry(): IParamRegistry {
	return Registry.as<IParamRegistry>(paramRegistryId);
}

/** Bootstrap the registry from the protocol layer's static table (idempotent). */
export function registerBuiltinParams(defs: Iterable<ParamDef>): void {
	const registry = getParamRegistry();
	for (const def of defs) {
		try {
			registry.register(def);
		} catch {
			// already registered — bootstrap is idempotent
		}
	}
}

// ============================================================
// ActionRegistry
// ============================================================

export const actionRegistryId = 'g1.actionRegistry';

export interface QuickActionDescriptor extends ActionDescriptor {
	/** The action body — the camera instance is handed in by the caller (service). */
	run(camera: G1Camera, arg?: number): Promise<void>;
}

export interface IActionRegistry {
	registerAction(desc: QuickActionDescriptor): IDisposable;
	get(id: QuickActionId): QuickActionDescriptor | undefined;
	getActions(): ActionDescriptor[];
}

class ActionRegistryImpl implements IActionRegistry {
	private readonly _actions = new Map<QuickActionId, QuickActionDescriptor>();

	registerAction(desc: QuickActionDescriptor): IDisposable {
		if (this._actions.has(desc.id)) {
			throw new Error(`Action already registered: ${desc.id}`);
		}
		this._actions.set(desc.id, desc);
		return toDisposable(() => this._actions.delete(desc.id));
	}

	get(id: QuickActionId): QuickActionDescriptor | undefined {
		return this._actions.get(id);
	}

	getActions(): ActionDescriptor[] {
		// strip the run() body — the renderer only needs the descriptor metadata
		return Array.from(this._actions.values()).map(({ id, label, style, confirm, presets }) => ({ id, label, style, confirm, presets }));
	}
}

Registry.add(actionRegistryId, new ActionRegistryImpl());

export function getActionRegistry(): IActionRegistry {
	return Registry.as<IActionRegistry>(actionRegistryId);
}

/** Bootstrap the 9 built-in quick actions (idempotent). */
export function registerBuiltinActions(): void {
	const registry = getActionRegistry();
	const actions: QuickActionDescriptor[] = [
		{ id: 'capturePhoto', label: '📷 拍照', run: (camera) => camera.capturePhoto() },
		{ id: 'toggleRecord', label: '🎥 录像', run: (camera) => camera.toggleRecord() },
		{
			id: 'reboot', label: '🔄 设备重启', style: 'danger',
			confirm: '确定要重启相机吗？重启后需要重新连接。',
			run: (camera) => camera.reboot(),
		},
		{
			id: 'formatSDCard', label: '💾 格式化卡', style: 'danger-outline',
			confirm: '确定要格式化存储卡吗？\n此操作会删除卡内所有文件，且不可恢复！',
			run: (camera) => camera.formatSDCard(),
		},
		{ id: 'toggleWifi', label: '📶 开/关 WiFi', run: (camera) => camera.toggleWifi() },
		{ id: 'calibrateGyro', label: '🧭 陀螺仪校准', run: (camera) => camera.calibrateGyro() },
		{ id: 'zoomIn', label: '🔍 放大', run: (camera) => camera.zoom(ZoomDirection.In) },
		{ id: 'zoomOut', label: '🔍 缩小', run: (camera) => camera.zoom(ZoomDirection.Out) },
		{
			id: 'setColorMode', label: '🎨 彩色模式',
			presets: [
				{ label: '🎨 彩色模式', arg: ColorMode.Color },
				{ label: '🎨 黑白模式', arg: ColorMode.Bw },
			],
			run: (camera, arg) => camera.setColorMode(arg ?? ColorMode.Color),
		},
	];
	for (const action of actions) {
		try {
			registry.registerAction(action);
		} catch {
			// already registered — bootstrap is idempotent
		}
	}
}
