/*---------------------------------------------------------------------------------------------
 *  MessagePortServer — hosts a vs IPCServer over Electron MessagePortMain.
 *
 *  Wiring (main side):
 *    new MessageChannelMain()  --port1-->  renderer  via webContents.postMessage
 *                              --port2-->  Protocol (ipc.mp) -> IPCServer
 *
 *  The port adapter mirrors the one in vs/base/parts/ipc/electron-main/ipc.mp.ts
 *  (vscode only ships the Client direction) so the generic vs MessagePort
 *  Protocol can drive a MessagePortMain.
 *--------------------------------------------------------------------------------------------*/

import { MessageChannelMain, type MessagePortMain, type WebContents } from 'electron';
import { Emitter, Event } from 'vs/base/common/event.js';
import { Disposable, type IDisposable } from 'vs/base/common/lifecycle.js';
import { IPCServer, type ClientConnectionEvent, type IServerChannel } from 'vs/base/parts/ipc/common/ipc.js';
import { Protocol } from 'vs/base/parts/ipc/common/ipc.mp.js';

/** Port name used to hand the MessagePort to the renderer (forwarded by preload). */
export const PORT_MESSAGE_CHANNEL = 'g1:port';

function protocolFromMainPort(port: MessagePortMain): Protocol {
	// MessagePortMain -> the MessagePort shape vs's Protocol expects
	const adapter = {
		addEventListener: (type: 'message', listener: (e: { data: Uint8Array }) => unknown) =>
			port.addListener(type, listener as unknown as (e: Electron.MessageEvent) => void),
		removeEventListener: (type: 'message', listener: (e: { data: Uint8Array }) => unknown) =>
			port.removeListener(type, listener as unknown as (e: Electron.MessageEvent) => void),
		postMessage: (message: Uint8Array) => port.postMessage(message),
		start: () => port.start(),
		close: () => port.close(),
	};
	return new Protocol(adapter);
}

export class MessagePortServer extends Disposable {
	private readonly _onDidClientConnect = this._register(new Emitter<ClientConnectionEvent>());
	private readonly server = this._register(new IPCServer(this._onDidClientConnect.event));

	registerChannel(name: string, channel: IServerChannel): void {
		this.server.registerChannel(name, channel);
	}

	/** Create a message channel, hand port1 to the window, connect port2 to the server. */
	connectWindow(webContents: WebContents): IDisposable {
		const { port1, port2 } = new MessageChannelMain();

		const onDidClientDisconnect = Event.fromNodeEventEmitter<void>(port2, 'close', () => undefined);
		const protocol = protocolFromMainPort(port2);
		this._onDidClientConnect.fire({ protocol, onDidClientDisconnect });

		webContents.postMessage(PORT_MESSAGE_CHANNEL, null, [port1]);

		return { dispose: () => port2.close() };
	}
}
