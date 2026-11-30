/*---------------------------------------------------------------------------------------------
 *  Preload — pure MessagePort forwarding, zero business logic.
 *
 *  The main process posts a MessagePort to PORT_MESSAGE_CHANNEL; contextBridge
 *  cannot transfer MessagePorts, so we hand it to the main world via
 *  window.postMessage (the Electron-documented MessagePorts pattern). The
 *  renderer then talks to the main process exclusively through the vs
 *  ChannelClient on that port.
 *--------------------------------------------------------------------------------------------*/

import { ipcRenderer } from 'electron';
import { PORT_MESSAGE_CHANNEL } from '../shared/ipc';

ipcRenderer.on(PORT_MESSAGE_CHANNEL, (event) => {
	window.postMessage(PORT_MESSAGE_CHANNEL, '*', event.ports);
});
