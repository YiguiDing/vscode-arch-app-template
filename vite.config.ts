import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';
import electron from 'vite-plugin-electron/simple';
import ts from 'typescript';

const rootDir = import.meta.dirname;

/**
 * esbuild (Vite's default TS transform) silently DROPS TypeScript parameter
 * decorators, and vs's createDecorator-based DI is built entirely on them —
 * `constructor(@ICameraService camera)` would receive `undefined`. Transpile
 * with the real TypeScript compiler (legacy experimentalDecorators) before
 * esbuild sees the code.
 */
function tsLegacyDecorators(): Plugin {
	return {
		name: 'g1-ts-legacy-decorators',
		enforce: 'pre',
		transform(code, id) {
			const file = id.split('?')[0];
			if (!file.endsWith('.ts') || file.endsWith('.d.ts') || id.includes('/node_modules/')) {
				return null;
			}
			const result = ts.transpileModule(code, {
				fileName: file,
				compilerOptions: {
					target: ts.ScriptTarget.ES2022,
					module: ts.ModuleKind.ESNext,
					experimentalDecorators: true,
					useDefineForClassFields: false,
					sourceMap: true,
				},
			});
			return { code: result.outputText, map: result.sourceMapText ?? null };
		},
	};
}

/**
 * Resolver for the vendored vs sources. Implemented as a plugin (not
 * `resolve.alias`) because vite-plugin-electron creates separate builds for
 * main/preload and alias maps do not survive that config merge on Vite 7.
 *
 *   - `vs/nls` / `vs/css` -> our minimal shims (the real nls needs the loader)
 *   - `vs/foo/bar.js`     -> `vendor/vscode/src/vs/foo/bar.ts`
 */
function vsResolver(): Plugin {
	const shims = path.resolve(rootDir, 'src/shims').replace(/\\/g, '/');
	const vsRoot = path.resolve(rootDir, 'vendor/vscode/src/vs').replace(/\\/g, '/');
	return {
		name: 'g1-vs-resolver',
		enforce: 'pre',
		resolveId(source) {
			if (/^vs\/(?:nls|css)(?:\.js)?$/.test(source)) {
				return `${shims}/vs.ts`;
			}
			const match = /^vs\/(.+)\.js$/.exec(source);
			if (match) {
				// IMPORTANT: forward slashes only — Vite/Rollup use normalized ids
				// internally; returning `C:\...` here would make the same file load
				// twice (duplicate module state => broken DI service identifiers).
				return `${vsRoot}/${match[1]}.ts`;
			}
			return null;
		},
	};
}

/**
 * Dev-only CSP relaxation: the prod index.html keeps a strict CSP, but the
 * Vite dev server needs `'unsafe-inline'` styles (Vue style injection) and
 * a WebSocket connect-src for HMR. This plugin only runs on `vite` (serve).
 */
function devCsp(): Plugin {
	return {
		name: 'g1-dev-csp',
		apply: 'serve',
		transformIndexHtml(html) {
			return html.replace(
				/<meta http-equiv="Content-Security-Policy" content="[^"]*"\s*\/?>/,
				`<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' ws://localhost:* http://localhost:*">`
			);
		},
	};
}

const externalizeNode = (id: string) =>
	id === 'electron' || id.startsWith('electron/') || id.startsWith('node:');

export default defineConfig({
	// the renderer is the Vite "app": dev serves src/renderer/index.html and
	// the production build lands index.html directly in dist/renderer
	root: path.resolve(rootDir, 'src/renderer'),
	plugins: [
		tsLegacyDecorators(),
		vsResolver(),
		vue(),
		electron({
			// NOTE: vite-plugin-electron builds main/preload with
			// `configFile: false` — the root config (plugins included) does NOT
			// apply to those builds, so the vs resolver must be passed inline.
			main: {
				entry: path.resolve(rootDir, 'src/main/main.ts'),
				// Vite root is src/renderer, but Electron's app directory must be the
				// repo root (package.json "main" -> dist/main/main.js). Without this
				// the plugin spawns `electron .` with cwd=src/renderer and Electron
				// reports "Unable to find Electron app".
				onstart({ startup }) {
					startup(['.', '--no-sandbox'], { cwd: rootDir });
				},
				vite: {
					plugins: [tsLegacyDecorators(), vsResolver()],
					build: {
						outDir: path.resolve(rootDir, 'dist/main'),
						rollupOptions: { external: externalizeNode },
					},
				},
			},
			preload: {
				input: path.resolve(rootDir, 'src/preload/index.ts'),
				onstart(args) {
					args.reload(); // preload change -> reload renderer
				},
				vite: {
					plugins: [tsLegacyDecorators(), vsResolver()],
					build: {
						outDir: path.resolve(rootDir, 'dist/preload'),
						rollupOptions: {
							external: externalizeNode,
							// sandboxed preload must be a single CJS file
							output: { format: 'cjs', inlineDynamicImports: true },
						},
					},
				},
			},
		}),
		devCsp(),
	],
	// prod loads index.html via loadFile -> relative asset URLs
	base: './',
	build: {
		outDir: path.resolve(rootDir, 'dist/renderer'),
		emptyOutDir: true,
	},
	server: {
		port: 5173,
		strictPort: true,
	},
});
