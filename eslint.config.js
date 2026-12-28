'use strict';

const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
	js.configs.recommended,
	{
		languageOptions: {
			ecmaVersion: 2022,
			sourceType: 'commonjs',
			globals: globals.node
		},
		rules: {
			// unused arguments document callback signatures in tests and examples
			'no-unused-vars': ['error', {args: 'none', caughtErrors: 'none'}]
		}
	},
	{
		files: ['**/*.mjs'],
		languageOptions: {sourceType: 'module'}
	},
	{
		files: ['lib/**'],
		rules: {
			'no-redeclare': ['error', {builtinGlobals: false}]
		}
	},
	{
		files: ['test/**'],
		rules: {
			'no-redeclare': ['error', {builtinGlobals: false}]
		}
	}
];
