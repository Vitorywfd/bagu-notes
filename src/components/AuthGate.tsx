import { useState, type FormEvent } from "react";
import { Eye, EyeOff, LogIn } from "lucide-react";
import { getAuthErrorMessage, signInWithPassword, signUpWithPassword } from "../lib/authApi";
import { hasSupabaseConfig, supabase } from "../lib/supabase";

export function AuthGate() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const canSubmit =
    !busy &&
    Boolean(username.trim()) &&
    Boolean(password) &&
    (mode === "signin" || Boolean(confirmPassword));

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (!supabase || !canSubmit) return;

    if (mode === "signup" && password !== confirmPassword) {
      setMessage("两次输入的密码不一致，请重新确认。");
      return;
    }

    if (mode === "signup" && password.length < 6) {
      setMessage("密码至少需要 6 位。");
      return;
    }

    setBusy(true);
    setMessage("");
    try {
      if (mode === "signin") {
        await signInWithPassword({ username, password });
      } else {
        await signUpWithPassword({ username, password });
      }

      setMessage(mode === "signin" ? "登录成功" : "注册成功，可以开始使用。");
    } catch (error) {
      setMessage(getAuthErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function switchMode() {
    setMode(mode === "signin" ? "signup" : "signin");
    setConfirmPassword("");
    setMessage("");
  }

  if (!hasSupabaseConfig) {
    return (
      <main className="auth-screen">
        <section className="setup-card">
          <h1>八股随记</h1>
          <p>缺少 Supabase 环境变量，应用没有白屏，但需要配置后才能登录和同步题库。</p>
          <pre>{`VITE_SUPABASE_URL=你的 Project URL\nVITE_SUPABASE_ANON_KEY=你的 anon key`}</pre>
          <p className="muted">复制 `.env.example` 为 `.env.local`，填入配置后重新启动开发服务器。</p>
        </section>
      </main>
    );
  }

  return (
    <main className="auth-screen">
      <form className="auth-card" onSubmit={submit}>
        <div className="brand-mark"><LogIn size={22} /> 八股随记</div>
        <h1>{mode === "signin" ? "登录后开始刷题" : "创建个人刷题账号"}</h1>
        <p>题库、收藏和学习进度会同步到云端，手机随时打开就能继续。</p>
        <label className="field-label">
          用户名
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            type="text"
            autoComplete="username"
            placeholder="自定义用户名（至少 2 位）"
          />
        </label>
        <label className="field-label">
          密码
          <div className="password-input-wrap">
            <input
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              type={showPassword ? "text" : "password"}
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              placeholder="至少 6 位"
            />
            <button
              type="button"
              className="password-toggle-btn"
              aria-label={showPassword ? "隐藏密码" : "显示密码"}
              onClick={() => setShowPassword((value) => !value)}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </label>
        {mode === "signup" && (
          <>
            <label className="field-label">
              确认密码
              <input
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="再次输入密码"
              />
            </label>
            <p className="muted auth-hint">提示：用户名账号不绑定真实邮箱，请妥善记住密码（暂不支持找回密码）。</p>
          </>
        )}
        <button type="submit" className="primary-btn" disabled={!canSubmit}>
          {busy ? "处理中..." : mode === "signin" ? "登录" : "注册"}
        </button>
        <button type="button" className="text-btn" onClick={switchMode}>
          {mode === "signin" ? "还没有账号？注册" : "已有账号？登录"}
        </button>
        {message && <p className="form-message">{message}</p>}
      </form>
    </main>
  );
}
