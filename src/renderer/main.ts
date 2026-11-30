/*---------------------------------------------------------------------------------------------
 *  Renderer entry — wait for the MessagePort, build the channel clients,
 *  then mount the Vue app with the services injected.
 *--------------------------------------------------------------------------------------------*/

import { createApp } from 'vue';
import App from './App.vue';
import { createRendererServices } from './services';
import './styles.css';

async function main(): Promise<void> {
	console.log('renderer: waiting for message port …');
	const { camera, log } = await createRendererServices();
	console.log('renderer: channel ready');

	createApp(App, { camera, log }).mount('#app');
}

void main();
