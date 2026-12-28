# Architecture

| File | Role |
| --- | --- |
| `lib/client.js` | `connect`, event dispatch, websocket lifecycle |
| `lib/resources.js` | Resource classes, id injection, `callOperation` |
| `lib/swagger.js` | Loads the api-docs, builds and sends HTTP requests |
| `lib/utils.js` | Splits request bodies from parameters |

Operations are not hard coded. `connect` loads
`/ari/api-docs/resources.json` and attaches what the server declares.

## Adding support for something new in ARI

- New operation or event: usually nothing to do. Update fixtures and docs.
- New resource type returned by ARI: add it to `knownTypes` in `resources.js`,
  with `_id`, `_param`, and `_resource`.
- Operation that takes a new instance (like `play`): add it to that resource's
  `_createMethods`.

## Things that look odd but are deliberate

- The `basePath` in the api-docs is ignored, so credentials cannot be sent to
  another host.
- Promises are Bluebird, because 2.x callers may use `.done()` and friends.
- Every `start()` opens its own socket; `stop()` closes all of them.
- With one resource in an event, listeners get the instance. With several, they
  get an object keyed by property name.
- `.` and `..` are rejected as path parameters: URL normalization would turn
  them into another endpoint.
- `endpoints.sendMessage` has a query parameter named `body`.
- REST over the websocket is not implemented.
