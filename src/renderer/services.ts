/*---------------------------------------------------------------------------------------------
 *  Renderer bootstrap services.
 *
 *  Waits for the MessagePort handed over by the main process, opens a vs
 *  ChannelClient on it, and assembles a small DI container mirroring the main
 *  process. The clients are ProxyChannel proxies typed as the shared contracts
 *  — the main process serves the SAME interfaces, so there is no per-method
 *  forwarding code on either side.
 *--------------------------------------------------------------------------------------------*/

import type { InjectionKey } from 'vue';
import { ProxyChannel } from 'vs/base/parts/ipc/common/ipc.js';
import { Client } from 'vs/base/parts/ipc/common/ipc.mp.js';
import { InstantiationService } from 'vs/platform/instantiation/common/instantiationService.js';
import { ServiceCollection } from 'vs/platform/instantiation/common/serviceCollection.js';
import { ChannelNames, ICameraClient, ILogClient } from '../shared/ipc';

/** Vue provide/inject keys for the channel clients. */
export const cameraKey: InjectionKey<ICameraClient> = Symbol('g1.camera');
export const logKey: InjectionKey<ILogClient> = Symbol('g1.log');

export interface RendererServices {
	instantiationService: InstantiationService;
	camera: ICameraClient;
	log: ILogClient;
}

/** Resolve with the MessagePort forwarded by the preload script. */
function waitForMessagePort(): Promise<MessagePort> {
	return new Promise((resolve) => {
		const onMessage = (e: MessageEvent) => {
			if (e.data === 'g1:port' && e.ports.length > 0) {
				window.removeEventListener('message', onMessage);
				resolve(e.ports[0]);
			}
		};
		window.addEventListener('message', onMessage);
	});
}

export async function createRendererServices(): Promise<RendererServices> {
	const port = await waitForMessagePort();
	const channelClient = new Client(port, 'g1-renderer');

	const camera = ProxyChannel.toService<ICameraClient>(channelClient.getChannel(ChannelNames.camera));
	const log = ProxyChannel.toService<ILogClient>(channelClient.getChannel(ChannelNames.log));

	const services = new ServiceCollection();
	services.set(ICameraClient, camera);
	services.set(ILogClient, log);
	const instantiationService = new InstantiationService(services);

	return { instantiationService, camera, log };
}
