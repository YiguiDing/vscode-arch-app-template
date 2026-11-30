/*---------------------------------------------------------------------------------------------
 *  Preload — pure MessagePort forwarding, zero business logic.
 *
 *  The main process posts a MessagePort to 'g1:port'; contextBridge cannot
 *  transfer MessagePorts, so we hand it to the main world via window.postMessage
 *  (the Electron-documented MessagePorts pattern). The renderer then talks to
 *  the main process exclusively through the vs ChannelClient on that port.
 *--------------------------------------------------------------------------------------------*/

import { ipcRenderer } from 'electron';

ipcRenderer.on('g1:port', (event) => {
	window.postMessage('g1:port', '*', event.ports);
});
