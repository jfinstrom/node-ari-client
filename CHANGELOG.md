# Change Log

All notable changes to this project will be documented in this file.

## 3.0.1 - 2026-12-28

- README rewritten for `async`/`await`, with a generated reference.
- Examples rewritten as ES modules; they read credentials from the
  environment. The message waiting example no longer plays or deletes other
  applications' recordings.
- New examples: `snoop.mjs` and `call_transfer.mjs`.

## 3.0.0 - 2026-12-28

### Breaking or visible changes
- Published from a fork as `@jfinstrom/ari-client`.
- Requires Node.js 22 or later.
- Requests go to the configured URL, not the `basePath` advertised by
  Asterisk. Redirects are not followed.
- HTTP proxies need `NODE_USE_ENV_PROXY=1`.
- Ports blocked by `fetch` (for example 5060) cannot be used.
- Websocket authentication moved from the `api_key` query to the
  `Authorization` header.
- `stop()` before the websocket has connected now rejects the pending
  `start()`, which used to stay unsettled.
- Some errors that were rejected as strings are now `Error` objects.
- `client._swagger` keeps `apis[resource].operations` and
  `apis.events.models`, but is no longer a swagger-client instance.

### Security
- The password is no longer part of the websocket URL.
- Credentials are no longer shared between clients in one process.
- Application names are URL-encoded; `.` and `..` path values are rejected.
- Removed `swagger-client`, `request`, and other vulnerable dependencies.
  `npm audit` reports no findings.

### Fixed
- Crash on unknown event types, invalid JSON, or resources without an id.
- Crash in `stop()` before `start()` and `ping()` while connecting.
- `stop()` cancels pending reconnects and closes every socket.
- Operations that failed on a network error never settled.
- `endpoints.sendMessage` lost the `body` message text.
- Endpoint instances did not pass `tech` and `resource` to operations.
- `ari.Channel('id')` copied the characters of the id as properties.
- `ari.Endpoint('tech/resource')` and `ari.Asterisk()` did not work.
- `playWithId` and `snoopChannelWithId` ignored the instance passed in.

### Development
- `node:test`, eslint, and GitHub Actions replace mocha, nyc, jshint, grunt,
  and Travis.

## 2.1.0 - 2018-12-17

- moved to lodash (from underscore)
- updated dependencies (including security fix)

## 2.0.0 - 2018-12-17

- now targeting Node 8

## 1.3.0 - 2018-12-17

- updated generated files with Asterisk 15.6.0

## 1.2.1 - 2018-07-05

- moved the request lib to dependencies from dev-dependencies to fix issue
introduced in 1.2.0

## 1.2.0 - 2017-06-15

- ari client now returns an error when it is unable to connect

## 1.1.0 - 2016-10-21

- Add parsing logic to handle 'binary' responseType from Asterisk.
This allows `getStoredFile()` to properly pass back a Node.js `Buffer`
object from this method. Thanks @mpotra!

## 1.0.2 - 2016-09-15

- Use wss protocol when the baseUrl passed in is https. Keep in mind
that Asterisk still does not support wss without a patch. Thanks
@danjenkins!

## 1.0.0 - 2016-08-02

#### Backward-incompatible changes

- Support for Node versions below 4 has been removed as a result of 
upgrading the ws module to 1.x. See [#47][PR47] for details. This
module was upgraded because Node versions 6.2+ were experiencing a
critical RangeError bug that was causing unhandled exceptions to be
thrown.

- npm shrinkwrap has been removed from the project. This will cause
version upgrades for any dependencies that previously had been locked
down by the shrinkwrap, which could potentially cause behavior changes.
Please lock your application's dependencies down using your own 
shrinkwrap if you still need specific versions of this library's
dependencies.


[PR47]: https://github.com/asterisk/node-ari-client/pull/47
