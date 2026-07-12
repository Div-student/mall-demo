import { describe, it, expect } from "vitest";
import express from "express";
import path from "node:path";

// Repro for the prod-only SPA fallback that crashed on Express 5:
//   PathError: Missing parameter name at index 1: *
// path-to-regexp 8 (bundled with express 5) no longer accepts a bare `*`.
// Recommended fix: named wildcard `*splat` so `req.params.splat` is populated.

describe("SPA fallback route", () => {
  it("registers a wildcard route without throwing", async () => {
    const app = express();
    expect(() => app.get("*splat", (_req, res) => res.send("ok"))).not.toThrow();

    const server = app.listen(0);
    const port = (server.address() as { port: number }).port;
    try {
      const res = await fetch(`http://localhost:${port}/anything/here`);
      expect(res.status).toBe(200);
      const body = await res.text();
      expect(body).toBe("ok");
    } finally {
      server.close();
    }
  });

  it("legacy bare `*` throws on Express 5 (documents the bug)", () => {
    const app = express();
    expect(() => app.get("*", () => {})).toThrow(/Missing parameter name|path-to-regexp|PathError/i);
  });
});
