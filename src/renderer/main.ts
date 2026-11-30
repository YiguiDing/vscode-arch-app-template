/*---------------------------------------------------------------------------------------------
 *  Renderer entry — wait for the MessagePort, open a vs ChannelClient, and get
 *  the counter as a ProxyChannel proxy typed with the shared contract.
 *--------------------------------------------------------------------------------------------*/

import { createApp } from 'vue';
import { ProxyChannel } from 'vs/base/parts/ipc/common/ipc.js';
import { Client } from 'vs/base/parts/ipc/common/ipc.mp.js';
import { ChannelNames, ICounterClient, PORT_MESSAGE_CHANNEL } from '../shared/ipc';
import App from './App.vue';
import './styles.css';

/** Resolve with the MessagePort forwarded by the preload script. */
function waitForMessagePort(): Promise<MessagePort> {
	return new Promise((resolve) => {
		const onMessage = (e: MessageEvent) => {
			if (e.data === PORT_MESSAGE_CHANNEL && e.ports.length > 0) {
				window.removeEventListener('message', onMessage);
				resolve(e.ports[0]);
			}
		};
		window.addEventListener('message', onMessage);
	});
}

async function main(): Promise<void> {
	const port = await waitForMessagePort();
	const channelClient = new Client(port, 'counter-renderer');
	const counter = ProxyChannel.toService<ICounterClient>(channelClient.getChannel(ChannelNames.counter));

	// evidence that the channel is live (forwarded to the terminal in smoke mode)
	const initial = await counter.getCount();
	console.log(`renderer: channel ready, counter = ${initial}`);

	createApp(App, { counter }).mount('#app');
}

void main();
