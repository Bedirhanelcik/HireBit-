import { describe, expect, it } from "vitest";

import { DEFAULT_DESTINATION, safeNext } from "@/lib/auth/next-url";

describe("safeNext", () => {
  it("keeps same-site paths", () => {
    expect(safeNext("/studio")).toBe("/studio");
    expect(safeNext("/jobs/abc?tab=match")).toBe("/jobs/abc?tab=match");
  });

  it("falls back when absent", () => {
    expect(safeNext(null)).toBe(DEFAULT_DESTINATION);
    expect(safeNext(undefined)).toBe(DEFAULT_DESTINATION);
    expect(safeNext("")).toBe(DEFAULT_DESTINATION);
  });

  it("rejects absolute URLs", () => {
    // The open-redirect case: a victim signs in for real, then gets handed to
    // an attacker page that looks like the next step of the flow.
    expect(safeNext("https://evil.example/login")).toBe(DEFAULT_DESTINATION);
    expect(safeNext("http://evil.example")).toBe(DEFAULT_DESTINATION);
  });

  it("rejects protocol-relative URLs", () => {
    // "//host" is an absolute URL to a browser, inheriting the current scheme.
    expect(safeNext("//evil.example")).toBe(DEFAULT_DESTINATION);
    expect(safeNext("//evil.example/path")).toBe(DEFAULT_DESTINATION);
  });

  it("rejects backslash escapes", () => {
    // Several browsers normalise a backslash to a forward slash while parsing
    // a URL, which turns slash-backslash-host into "//host" — protocol
    // relative, and therefore off-site. String.raw keeps the backslash
    // literal so the assertion tests the real input rather than an escape.
    expect(safeNext(String.raw`/\evil.example`)).toBe(DEFAULT_DESTINATION);
    expect(safeNext(String.raw`/\/evil.example`)).toBe(DEFAULT_DESTINATION);
  });

  it("rejects schemes that are not http", () => {
    expect(safeNext("javascript:alert(1)")).toBe(DEFAULT_DESTINATION);
    expect(safeNext("data:text/html,<script>")).toBe(DEFAULT_DESTINATION);
  });

  it("ignores surrounding whitespace rather than being fooled by it", () => {
    expect(safeNext("  /dashboard  ")).toBe("/dashboard");
    expect(safeNext("  https://evil.example")).toBe(DEFAULT_DESTINATION);
  });
});
