import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const signInMock = vi.fn();
const signUpMock = vi.fn();

vi.mock("../lib/supabase", () => ({
  hasSupabaseConfig: true,
  supabase: {},
}));

vi.mock("../lib/authApi", () => ({
  signInWithPassword: (...args: unknown[]) => signInMock(...args),
  signUpWithPassword: (...args: unknown[]) => signUpMock(...args),
  getAuthErrorMessage: (error: unknown) => (error instanceof Error ? error.message : "认证失败"),
}));

import { AuthGate } from "./AuthGate";

describe("AuthGate", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("submits login via form submit and toggles password visibility", async () => {
    signInMock.mockResolvedValueOnce(undefined);
    render(<AuthGate />);

    const usernameInput = screen.getByLabelText("用户名");
    const passwordInput = screen.getByLabelText("密码") as HTMLInputElement;

    fireEvent.change(usernameInput, { target: { value: "alice" } });
    fireEvent.change(passwordInput, { target: { value: "secret123" } });

    expect(passwordInput.type).toBe("password");
    fireEvent.click(screen.getByRole("button", { name: "显示密码" }));
    expect(passwordInput.type).toBe("text");

    fireEvent.submit(passwordInput.closest("form")!);

    await waitFor(() => {
      expect(signInMock).toHaveBeenCalledWith({ username: "alice", password: "secret123" });
    });
  });

  it("validates confirm password mismatch on signup", async () => {
    render(<AuthGate />);

    fireEvent.click(screen.getByRole("button", { name: "还没有账号？注册" }));
    fireEvent.change(screen.getByLabelText("用户名"), { target: { value: "bob" } });
    fireEvent.change(screen.getByLabelText("密码"), { target: { value: "123456" } });
    fireEvent.change(screen.getByLabelText("确认密码"), { target: { value: "654321" } });

    fireEvent.submit(screen.getByLabelText("确认密码").closest("form")!);

    expect(screen.getByText("两次输入的密码不一致，请重新确认。")).toBeInTheDocument();
    expect(signUpMock).not.toHaveBeenCalled();
  });
});
