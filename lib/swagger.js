/**
 *  Minimal loader and HTTP layer for the Swagger 1.x api-docs served by ARI.
 *
 *  Every request goes to the origin and path prefix the caller configured. The
 *  basePath advertised by the server is deliberately ignored so credentials
 *  cannot be redirected elsewhere.
 *
 *  @module swagger
 */

'use strict';

const LOAD_TIMEOUT = 30000;
const UNREACHABLE = [
	'ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ETIMEDOUT',
	'UND_ERR_CONNECT_TIMEOUT'
];

/**
 *  Performs a request and buffers the response.
 *
 *  @param {string} url
 *  @param {Object} options - fetch options
 *  @returns {Promise<Buffer>} body of a successful response
 */
async function send(url, options) {
	let res, body;
	try {
		res = await fetch(url, Object.assign({redirect: 'error'}, options));
		body = Buffer.from(await res.arrayBuffer());
	} catch (err) {
		// fetch hides the useful error in "cause"
		const cause = err.cause || err;
		const wrapped = new Error(cause.message || err.message, {cause: err});
		wrapped.code = err.name === 'TimeoutError' ? 'ETIMEDOUT' : cause.code;
		throw wrapped;
	}

	if (!res.ok) {
		throw new Error(body.toString() || `${res.status} ${res.statusText}`);
	}
	return body;
}

function toModels(models) {
	const result = {};
	for (const [name, model] of Object.entries(models || {})) {
		result[name] = {
			name: name,
			properties: Object.entries(model.properties || {}).map(
				([propName, prop]) => ({
					name: propName,
					dataType: prop.type || prop.dataType || prop.$ref,
					descr: prop.description
				}))
		};
	}
	return result;
}

function toResource(declaration) {
	const operations = {};
	for (const api of declaration.apis || []) {
		for (const op of api.operations) {
			const type = op.type || op.responseClass;
			operations[op.nickname] = {
				nickname: op.nickname,
				path: api.path.replace('{format}', 'json'),
				method: (op.method || op.httpMethod).toUpperCase(),
				parameters: op.parameters || [],
				summary: op.summary,
				type: type === 'void' ? null : type
			};
		}
	}
	return {operations: operations, models: toModels(declaration.models)};
}

/**
 *  Loads the api-docs.
 *
 *  @param {string} root - URL of the ARI root, without a trailing slash
 *  @param {string} authorization - Authorization header value
 *  @returns {Promise<Object>} {root, authorization, apis}
 */
async function load(root, authorization) {
	const get = async (path) => JSON.parse(await send(root + path, {
		headers: {accept: 'application/json', authorization: authorization},
		signal: AbortSignal.timeout(LOAD_TIMEOUT)
	}));

	let listing;
	try {
		listing = await get('/api-docs/resources.json');
	} catch (err) {
		if (UNREACHABLE.includes(err.code)) {
			err.name = 'HostIsNotReachable';
		}
		throw err;
	}

	const entries = await Promise.all(listing.apis.map(async (api) => {
		const path = api.path.replace('{format}', 'json');
		if (!path.startsWith('/')) {
			throw new Error(`Unsupported api-docs path: ${path}`);
		}
		const name = path.split('/').pop().replace(/\.json$/, '');
		return [name, toResource(await get(path))];
	}));

	return {
		root: root,
		authorization: authorization,
		apis: Object.fromEntries(entries)
	};
}

/**
 *  Invokes an operation.
 *
 *  @param {Object} swagger - result of load()
 *  @param {Object} operation - operation from swagger.apis
 *  @param {Object} args - path and query parameters, optional headers
 *  @param {*} [payload] - request body
 *  @returns {Promise<Buffer>} response body
 */
async function request(swagger, operation, args, payload) {
	let path = operation.path;
	const query = [];

	for (const param of operation.parameters) {
		const value = args[param.name];
		if (param.paramType === 'path') {
			if (!value) {
				throw new Error(`${param.name} is a required path param.`);
			}
			// URL normalization would turn these into another endpoint
			if (String(value) === '.' || String(value) === '..') {
				throw new Error(`Invalid value for path param ${param.name}.`);
			}
			path = path.replace(`{${param.name}}`, encodeURIComponent(value));
		} else if (param.paramType === 'query' && value !== undefined) {
			query.push(
				`${encodeURIComponent(param.name)}=${encodeURIComponent(value)}`);
		}
	}

	const headers = Object.assign({}, args.headers, {
		accept: 'application/json',
		authorization: swagger.authorization
	});
	let body;
	if (payload && operation.method !== 'GET') {
		headers['content-type'] = 'application/json';
		body = typeof payload === 'string' || Buffer.isBuffer(payload) ?
			payload : JSON.stringify(payload);
	}

	const url = swagger.root + path + (query.length ? `?${query.join('&')}` : '');
	return send(url, {method: operation.method, headers: headers, body: body});
}

module.exports.load = load;
module.exports.request = request;
