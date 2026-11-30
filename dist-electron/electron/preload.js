"use strict";
// ============================================================
// Preload — 通过 contextBridge 暴露安全的渲染进程 API
// ============================================================
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const api = {
    connect: (host, port) => electron_1.ipcRenderer.invoke('camera:connect', host, port),
    disconnect: () => electron_1.ipcRenderer.invoke('camera:disconnect'),
    isConnected: () => electron_1.ipcRenderer.invoke('camera:isConnected'),
    /** 执行快捷指令 (reboot / capturePhoto / …)，见主进程 QUICK_ACTIONS */
    quick: (action, arg) => electron_1.ipcRenderer.invoke('camera:quick', action, arg),
    getParams: () => electron_1.ipcRenderer.invoke('camera:getParams'),
    setParam: (id, value) => electron_1.ipcRenderer.invoke('camera:setParam', id, value),
    /** 订阅主进程日志，返回取消订阅函数 */
    onLog: (cb) => {
        const listener = (_e, entry) => cb(entry);
        electron_1.ipcRenderer.on('camera:log', listener);
        return () => {
            electron_1.ipcRenderer.removeListener('camera:log', listener);
        };
    },
};
electron_1.contextBridge.exposeInMainWorld('api', api);
