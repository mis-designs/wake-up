import assert from "node:assert/strict";
import test from "node:test";
import handler from "../api/learning-insights.mjs";

test("retired insights endpoint cannot forward, read, log or echo an old client's data", async t => {
  const request = t.mock.fn(() => { throw new Error("unexpected network"); });
  t.mock.method(globalThis, "fetch", request);
  for (const method of ["POST", "GET"]) {
    const req = { method, get body() { assert.fail("read old payload"); },
      get headers() { assert.fail("read old session"); } };
    const res = {
      headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; }
    };
    await handler(req, res);
    assert.equal(res.statusCode, 410);
    assert.equal(res.headers["Cache-Control"], "private, no-store");
    assert.deepEqual(res.body, { error: "device_only" });
    assert.equal(request.mock.callCount(), 0);
  }
});
