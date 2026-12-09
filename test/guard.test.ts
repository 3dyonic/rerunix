import { describe, expect, it } from "vitest";
import { guardRequest, type GuardInput } from "../src/core/guard";

const req = (over: Partial<GuardInput>): GuardInput => ({ method: "GET", host: "localhost:6060", origin: null, secFetchSite: null, contentType: null, ...over });
const ok = (over: Partial<GuardInput>) => guardRequest(req(over)).ok;

describe("local guard (RER-90)", () => {
  it("refuses the three requests from the audit", () => {
    // A page on another site changes the sources with a form-style request.
    expect(ok({ method: "POST", origin: "https://evil.example", contentType: "text/plain" })).toBe(false);
    // A page on another site starts a scan.
    expect(ok({ method: "POST", origin: "https://evil.example" })).toBe(false);
    // Another name pointed at this machine reads the skill list.
    expect(ok({ method: "GET", host: "evil.example:6311" })).toBe(false);
  });

  it("lets the app's own pages work", () => {
    expect(ok({})).toBe(true);
    expect(ok({ host: "127.0.0.1:6060" })).toBe(true);
    expect(ok({ host: "[::1]:6060" })).toBe(true);
    expect(ok({ method: "POST", origin: "http://localhost:6060", secFetchSite: "same-origin", contentType: "application/json" })).toBe(true);
    // The scan button posts with no body.
    expect(ok({ method: "POST", origin: "http://localhost:6060", secFetchSite: "same-origin" })).toBe(true);
    expect(ok({ method: "DELETE", origin: "http://localhost:6060", contentType: "application/json; charset=utf-8" })).toBe(true);
  });

  it("lets a local tool with no browser call the API", () => {
    expect(ok({ method: "POST", contentType: "application/json" })).toBe(true);
  });

  it("refuses changes from other origins, other ports and odd senders", () => {
    expect(ok({ method: "POST", origin: "http://localhost:3000", contentType: "application/json" })).toBe(false);
    expect(ok({ method: "POST", origin: "null", contentType: "application/json" })).toBe(false);
    expect(ok({ method: "POST", secFetchSite: "cross-site", contentType: "application/json" })).toBe(false);
    expect(ok({ method: "POST", origin: "http://localhost:6060", contentType: "text/plain" })).toBe(false);
    expect(ok({ method: "POST", origin: "http://localhost:6060", contentType: "multipart/form-data" })).toBe(false);
    expect(ok({ host: null })).toBe(false);
    expect(ok({ host: "localhost.evil.example" })).toBe(false);
  });
});
