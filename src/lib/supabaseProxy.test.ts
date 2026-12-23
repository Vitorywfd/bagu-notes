import { describe, expect, it } from "vitest";
import { createForwardHeaders, normalizeProxyPath } from "../../api/supabase.js";

describe("api/supabase proxy hardening", () => {
  it("allows valid Supabase API paths and preserves query strings", () => {
    expect(normalizeProxyPath("/rest/v1/questions?select=*&order=sort_order")).toBe(
      "/rest/v1/questions?select=*&order=sort_order",
    );
    expect(normalizeProxyPath("/auth/v1/token?grant_type=password")).toBe(
      "/auth/v1/token?grant_type=password",
    );
  });

  it("blocks path traversal, protocol-relative URLs, and disallowed prefixes", () => {
    expect(normalizeProxyPath("/rest/v1/../../admin")).toBeNull();
    expect(normalizeProxyPath("/rest/v1/%2e%2e/secret")).toBeNull();
    expect(normalizeProxyPath("//evil.example/rest/v1/questions")).toBeNull();
    expect(normalizeProxyPath("/internal/health")).toBeNull();
  });

  it("strips cookie and hop-by-hop headers when forwarding", () => {
    const headers = createForwardHeaders({
      headers: {
        authorization: "Bearer abc",
        cookie: "session=secret",
        host: "bagu.example.com",
        "content-type": "application/json",
      },
    });

    expect(headers.get("authorization")).toBe("Bearer abc");
    expect(headers.get("content-type")).toBe("application/json");
    expect(headers.has("cookie")).toBe(false);
    expect(headers.has("host")).toBe(false);
  });
});
