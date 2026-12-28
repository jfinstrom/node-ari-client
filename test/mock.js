/**
 *  Recording mock of an ARI server, serving the upstream api-docs fixtures.
 */

'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const ws = require('ws');

async function mockAri({prefix = '', basePath} = {}) {
	const mock = {requests: [], sockets: [], upgrades: [], reply: () => ({})};

	const server = http.createServer((req, res) => {
		const chunks = [];
		req.on('data', (chunk) => chunks.push(chunk));
		req.on('end', () => {
			const docs = req.url.match(/\/ari\/api-docs\/(\w+)\.json$/);
			if (docs) {
				res.setHeader('content-type', 'application/json');
				res.end(fs.readFileSync(
					path.join(__dirname, 'fixtures', `${docs[1]}.json`), 'utf8'
				).replace(
					/http:\/\/localhost:8088\/ari/g,
					basePath || `${mock.url}/ari`
				));
				return;
			}
			const request = {
				method: req.method,
				url: req.url.slice(prefix.length),
				headers: req.headers,
				body: Buffer.concat(chunks).toString()
			};
			mock.requests.push(request);
			const {status = 200, headers = {}, body = ''} = mock.reply(request);
			res.writeHead(status, {'content-type': 'application/json', ...headers});
			res.end(Buffer.isBuffer(body) || typeof body === 'string' ?
				body : JSON.stringify(body));
		});
	});

	const wss = new ws.Server({server});
	wss.on('connection', (socket, req) => {
		mock.sockets.push(socket);
		mock.upgrades.push(req);
	});

	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
	mock.url = `http://127.0.0.1:${server.address().port}${prefix}`;
	mock.send = (msg) => mock.sockets.at(-1).send(
		typeof msg === 'string' ? msg : JSON.stringify(msg));
	mock.close = () => new Promise((resolve) => {
		wss.clients.forEach((socket) => socket.terminate());
		server.closeAllConnections();
		server.close(resolve);
	});
	return mock;
}

module.exports = mockAri;
