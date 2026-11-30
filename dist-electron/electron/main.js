"use strict";
// ============================================================
// Electron 主进程 — 持有 G1Camera 实例，通过 IPC 向渲染进程提供服务
// ============================================================
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const path = __importStar(require("path"));
const G1Camera_1 = require("../G1Camera");
const camera = new G1Camera_1.G1Camera();
let mainWindow = null;
function log(level, message) {
    const entry = {
        time: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
        level,
        message,
    };
    console.log(`[${entry.level}] ${entry.message}`);
    mainWindow?.webContents.send('camera:log', entry);
}
function wrap(fn) {
    return fn()
        .then((data) => ({ ok: true, data }))
        .catch((err) => ({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
    }));
}
// ============================================================
// IPC 处理器
// ============================================================
/** 快捷指令白名单 — action 名称 → 相机方法 */
const QUICK_ACTIONS = {
    reboot: () => camera.reboot(),
    toggleWifi: () => camera.toggleWifi(),
    capturePhoto: () => camera.capturePhoto(),
    toggleRecord: () => camera.toggleRecord(),
    formatSDCard: () => camera.formatSDCard(),
    calibrateGyro: () => camera.calibrateGyro(),
    setColorMode: (arg) => camera.setColorMode(arg ?? G1Camera_1.ColorMode.Color),
    zoomIn: () => camera.zoom(G1Camera_1.ZoomDirection.In),
    zoomOut: () => camera.zoom(G1Camera_1.ZoomDirection.Out),
};
function registerIpcHandlers() {
    electron_1.ipcMain.handle('camera:connect', async (_e, host, port) => {
        log('info', `正在连接 ${host}:${port} …`);
        const result = await wrap(async () => {
            await camera.connect(host, port);
            log('success', `已连接相机 ${host}:${port}`);
        });
        if (!result.ok)
            log('error', `连接失败: ${result.error}`);
        return result;
    });
    electron_1.ipcMain.handle('camera:disconnect', async () => {
        camera.disconnect();
        log('info', '已断开连接');
        return { ok: true };
    });
    electron_1.ipcMain.handle('camera:isConnected', () => camera.isConnected());
    electron_1.ipcMain.handle('camera:quick', async (_e, action, arg) => {
        const fn = QUICK_ACTIONS[action];
        if (!fn) {
            log('error', `未知快捷指令: ${action}`);
            return { ok: false, error: `未知快捷指令: ${action}` };
        }
        log('info', `执行快捷指令: ${action}`);
        const result = await wrap(() => fn(arg));
        if (result.ok) {
            log('success', `快捷指令完成: ${action}`);
            if (action === 'reboot') {
                log('info', '相机正在重启，稍后可重新连接');
            }
        }
        else {
            log('error', `快捷指令失败 (${action}): ${result.error}`);
        }
        return result;
    });
    electron_1.ipcMain.handle('camera:getParams', async () => {
        log('info', '读取全部参数 …');
        const params = [];
        for (const def of Object.values(G1Camera_1.PARAM_DEFS)) {
            try {
                const value = await camera.getParam(def.id);
                params.push({ ...def, value });
            }
            catch (err) {
                if (err instanceof G1Camera_1.G1ProtocolError && err.unsupported) {
                    params.push({ ...def, value: null, error: err.errorText, unsupported: true });
                }
                else {
                    const msg = err instanceof Error ? err.message : String(err);
                    params.push({ ...def, value: null, error: msg });
                }
            }
        }
        const unsupported = params.filter((p) => p.unsupported).length;
        const failed = params.filter((p) => p.error !== undefined && !p.unsupported).length;
        if (failed > 0) {
            log('error', `参数读取完成：${failed} 个失败，${unsupported} 个固件不支持（共 ${params.length} 个）`);
        }
        else if (unsupported > 0) {
            log('info', `参数读取完成，共 ${params.length} 个（${unsupported} 个固件不支持）`);
        }
        else {
            log('success', `参数读取完成，共 ${params.length} 个参数`);
        }
        return { ok: true, data: params };
    });
    electron_1.ipcMain.handle('camera:setParam', async (_e, id, value) => {
        const def = G1Camera_1.PARAM_DEFS[id];
        if (!def) {
            return { ok: false, error: `未知参数 ID: 0x${id.toString(16)}` };
        }
        log('info', `设置参数 ${def.name} = ${value}`);
        const result = await wrap(() => camera.setParam(id, value));
        if (result.ok) {
            log('success', `设置成功: ${def.name} = ${value}`);
        }
        else {
            log('error', `设置失败 (${def.name}): ${result.error}`);
        }
        return result;
    });
}
// ============================================================
// 窗口
// ============================================================
/** `electron . --smoke` 冒烟测试：隐藏窗口，加载完成后输出 SMOKE_OK 并退出 */
const isSmoke = process.argv.includes('--smoke');
function createWindow() {
    mainWindow = new electron_1.BrowserWindow({
        width: 1024,
        height: 760,
        minWidth: 860,
        minHeight: 600,
        title: 'G1 相机控制',
        autoHideMenuBar: true,
        show: !isSmoke,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
        },
    });
    mainWindow.loadFile(path.join(electron_1.app.getAppPath(), 'ui', 'index.html'));
    if (isSmoke) {
        // 转发渲染进程 console 输出，验证渲染脚本执行
        mainWindow.webContents.on('console-message', (...args) => {
            const ev = args[0];
            const level = typeof ev?.level === 'string' ? ev.level : String(args[1] ?? '');
            const message = typeof ev?.message === 'string' ? ev.message : String(args[2] ?? '');
            console.log(`[renderer:${level}] ${message}`);
        });
        mainWindow.webContents.on('preload-error', (...args) => {
            console.error(`PRELOAD_ERROR: ${String(args[1] ?? '')} ${String(args[2] ?? '')}`);
        });
        mainWindow.webContents.once('did-fail-load', (_e, code, desc) => {
            console.error(`SMOKE_FAIL: ${code} ${desc}`);
            electron_1.app.exit(1);
        });
        mainWindow.webContents.once('did-finish-load', () => {
            console.log('SMOKE_OK');
            setTimeout(() => electron_1.app.quit(), 200);
        });
    }
    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}
// ============================================================
// 应用生命周期
// ============================================================
electron_1.app.whenReady().then(() => {
    registerIpcHandlers();
    createWindow();
    electron_1.app.on('activate', () => {
        if (electron_1.BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});
electron_1.app.on('window-all-closed', () => {
    camera.disconnect();
    if (process.platform !== 'darwin') {
        electron_1.app.quit();
    }
});
electron_1.app.on('before-quit', () => {
    camera.disconnect();
});
