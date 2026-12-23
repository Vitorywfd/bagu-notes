import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const getUserMock = vi.fn();
const getSessionMock = vi.fn();
const unsubscribeMock = vi.fn();
const onAuthStateChangeMock = vi.fn(() => ({
  data: { subscription: { unsubscribe: unsubscribeMock } },
}));

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      getUser: (...args: unknown[]) => getUserMock(...args),
      getSession: (...args: unknown[]) => getSessionMock(...args),
      onAuthStateChange: (...args: unknown[]) => onAuthStateChangeMock(...args),
    },
  },
}));

import { useAuth } from "./useAuth";

function AuthProbe() {
  const { user, loading } = useAuth();
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="user">{user ? user.id : "none"}</span>
    </div>
  );
}

describe("useAuth", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("falls back to local session and stops loading when getUser rejects", async () => {
    getUserMock.mockRejectedValueOnce(new Error("network offline"));
    getSessionMock.mockResolvedValueOnce({
      data: { session: { user: { id: "cached-user" } } },
    });

    render(<AuthProbe />);

    await waitFor(() => {
      expect(screen.getByTestId("loading")).toHaveTextContent("false");
    });
    expect(screen.getByTestId("user")).toHaveTextContent("cached-user");
  });

  it("stops loading cleanly when both getUser and getSession fail", async () => {
    getUserMock.mockRejectedValueOnce(new Error("network offline"));
    getSessionMock.mockRejectedValueOnce(new Error("storage unavailable"));

    render(<AuthProbe />);

    await waitFor(() => {
      expect(screen.getByTestId("loading")).toHaveTextContent("false");
    });
    expect(screen.getByTestId("user")).toHaveTextContent("none");
  });
});
