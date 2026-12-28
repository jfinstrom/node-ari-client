/**
 *  Utility functions for ari-client.
 *
 *  @module utils
 *
 *  @copyright 2014, Digium, Inc.
 *  @license Apache License, Version 2.0
 *  @author Samuel Fortier-Galarneau <sgalarneau@digium.com>
 */

'use strict';

var _ = require('lodash');

/**
 *  Splits the request body out of the options of an operation, using the
 *  operation's parameter definitions.
 *
 *  @memberof module:utils
 *  @method parseBodyParams
 *  @param {Object[]} params - defined operation parameters
 *  @param {Object} operationOptions - options passed to the operation
 *  @returns {{options: Object, payload: *}} parameters and request body
 */
function parseBodyParams(params, operationOptions) {
	var options = _.clone(operationOptions);
	var payload;

	// some operations have a query param called "body" (endpoints.sendMessage)
	var hasBodyQueryParam = _.some(params, {name: 'body', paramType: 'query'});
	if (!hasBodyQueryParam && options.body !== undefined) {
		payload = options.body;
		delete options.body;
	}

	_.filter(params, {paramType: 'body'}).forEach(function(bodyParam) {
		var name = bodyParam.name;
		var value = options[name];
		if (value) {
			// variables and fields expect a key wrapping the values
			if ((name === 'variables' || name === 'fields') && !value[name]) {
				value = _.zipObject([name], [value]);
			}
			payload = JSON.stringify(value);
			delete options[name];
		}
	});

	return {options: options, payload: payload};
}

module.exports.parseBodyParams = parseBodyParams;
