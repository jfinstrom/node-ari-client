# Testing

`node:test`, files named `test/*.test.js`. Run one with
`node --test test/http.test.js`.

| File | Covers |
| --- | --- |
| `http.test.js` | Requests, responses, errors, security |
| `websocket.test.js` | Reconnects, hostile messages |
| `upstream.test.js` | Every operation and event in the fixtures |
| `client.test.js`, `events.test.js` | Original 2.x behavior |
| `examples.test.js` | Each example as a child process |
| `readme.test.js` | Snippets parse, reference is current |

- New tests use `mock.js`, which records requests; set `mock.reply` to answer.
  `helpers.js` (hock) serves the original tests only.
- Do not weaken the 2.x tests to make a change pass.
- Callback style tests take `(t, done)`, not `(done)`.
- The `ENOTFOUND` test can take several seconds, depending on DNS.
- Mocks do not prove Asterisk behavior. Verify protocol changes against a real
  Asterisk, and expect older versions to offer fewer operations.
