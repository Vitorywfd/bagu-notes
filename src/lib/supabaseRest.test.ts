import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./supabase", () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: { access_token: "token" } }, error: null })),
    },
  },
}));

describe("supabaseRest", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("throws parsed Supabase json errors", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: "RLS failed" }), { status: 403 })));
    const { supabaseRest } = await import("./supabaseRest");

    await expect(supabaseRest("/rest/v1/public_questions")).rejects.toMatchObject({ message: "RLS failed" });
  });

  it("falls back to direct Supabase endpoint when proxy returns 502 fetch failed", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "fetch failed" }), { status: 502 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([{ id: "q1" }]), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const { supabaseRest } = await import("./supabaseRest");
    const result = await supabaseRest<Array<{ id: string }>>("/rest/v1/questions", {}, { useProxy: true });

    expect(result).toEqual([{ id: "q1" }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/api/supabase?path=");
    expect(String(fetchMock.mock.calls[1][0])).toContain("/rest/v1/questions");
    expect(String(fetchMock.mock.calls[1][0])).not.toContain("/api/supabase");
  });
});
