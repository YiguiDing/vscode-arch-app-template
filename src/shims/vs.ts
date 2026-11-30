/*---------------------------------------------------------------------------------------------
 *  Minimal replacements for `vs/nls` and `vs/css` used by the vendored vs
 *  sources.
 *
 *  The real vs/nls depends on the AMD loader and the _VSCODE_NLS_MESSAGES
 *  global — this application does not localize, so we return the default
 *  (English/Chinese) message with {0} placeholder substitution, the same
 *  fallback the real implementation has when no bundle is loaded.
 *  CSS handling is Vite's job, so `vs/css` loadCSS is a no-op.
 *--------------------------------------------------------------------------------------------*/

export function localize(_key: string, message: string, ...args: (string | number | boolean | undefined | null)[]): string {
	return message.replace(/\{(\d+)\}/g, (_match, index: string) => String(args[Number(index)] ?? ''));
}

/** Some vs modules in 1.109 call localize2 for messages containing nested formatting. */
export const localize2 = localize;

export function loadMessageBundle(_file?: string): Record<string, never> {
	return {};
}

export function config(..._args: unknown[]): void {
	// no-op: no bundle loading in this app
}

export const BundleFormat = { standalone: 'standalone' } as const;

export function loadCSS(_css: string): void {
	// no-op: CSS is handled by Vite
}

export default localize;
