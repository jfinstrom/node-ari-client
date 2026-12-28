// Preload that lets the examples import the package by name from this checkout.

import { registerHooks } from 'node:module';

const lib = new URL('../lib/client.js', import.meta.url).href;

registerHooks({
	resolve: (specifier, context, next) =>
		specifier === '@jfinstrom/ari-client' ?
			{ url: lib, shortCircuit: true } :
			next(specifier, context)
});
