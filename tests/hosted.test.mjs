import assert from "node:assert/strict";
import test from "node:test";
import { Readable } from "node:stream";
import handler from "../api/import.mjs";

test("local and hosted imports enforce the same request checks", async () => {
  for (const parsed of [false, true]) {
    for (const header of ["1", undefined]) {
      const input = { url: "http://invalid.example/" };
      const req = Readable.from([JSON.stringify(input)]);
      if (parsed) req.body = input;
      req.method = "POST";
      req.headers = { "content-type": "application/json", "x-endysa": header };
      const res = {
        setHeader() {},
        writeHead(code) {
          this.status = code;
          return this;
        },
        end() {},
      };
      await handler(req, res);
      assert.equal(res.status, header ? 422 : 400);
    }
  }
});
