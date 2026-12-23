import { BookOpen, Database, LibraryBig, LogOut, Moon, RefreshCcw, Sun, UsersRound } from "lucide-react";
import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { AuthGate } from "./components/AuthGate";
import { QuizView } from "./components/QuizView";
import { hasSupabaseConfig, supabase } from "./lib/supabase";
import { useAuth } from "./hooks/useAuth";
import { useDemoQuestionBank } from "./hooks/useDemoQuestionBank";
import { useQuestionBank } from "./hooks/useQuestionBank";
import { getLatestProgressQuestionId } from "./lib/progress";
import { applyTheme, loadInitialTheme, type ThemeMode } from "./lib/theme";
import type { AppTab } from "./types";

const ManageView = lazy(() => import("./components/ManageView").then((mod) => ({ default: mod.ManageView })));
const PublicBankView = lazy(() => import("./components/PublicBankView").then((mod) => ({ default: mod.PublicBankView })));
const ImportExportView = lazy(() => import("./components/ImportExportView").then((mod) => ({ default: mod.ImportExportView })));

function App() {
  const [theme, setTheme] = useState<ThemeMode>(loadInitialTheme);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const toggleTheme = () => setTheme((current) => (current === "dark" ? "light" : "dark"));

  if (!hasSupabaseConfig) return <DemoApp theme={theme} onToggleTheme={toggleTheme} />;
  return <CloudApp theme={theme} onToggleTheme={toggleTheme} />;
}

function CloudApp({ theme, onToggleTheme }: { theme: ThemeMode; onToggleTheme: () => void }) {
  const { user, loading: authLoading } = useAuth();
  const bank = useQuestionBank(user);

  if (authLoading) {
    return <main className="auth-screen"><section className="auth-card">正在恢复登录状态...</section></main>;
  }

  if (!user) return <AuthGate />;

  const username =
    typeof user.user_metadata?.username === "string" && user.user_metadata.username.trim()
      ? user.user_metadata.username.trim()
      : "云端账号";

  return (
    <AppShell
      bank={bank}
      modeMessage={bank.message}
      currentUserId={user.id}
      subtitle={`当前账号：${username}`}
      theme={theme}
      onToggleTheme={onToggleTheme}
    />
  );
}

function DemoApp({ theme, onToggleTheme }: { theme: ThemeMode; onToggleTheme: () => void }) {
  const bank = useDemoQuestionBank();
  return (
    <AppShell
      bank={bank}
      modeMessage={bank.message}
      currentUserId="demo-user"
      subtitle="本地预览模式"
      theme={theme}
      onToggleTheme={onToggleTheme}
    />
  );
}

type BankFacade = ReturnType<typeof useQuestionBank> | ReturnType<typeof useDemoQuestionBank>;

function AppShell({
  bank,
  modeMessage,
  currentUserId,
  subtitle,
  theme,
  onToggleTheme,
}: {
  bank: BankFacade;
  modeMessage: string;
  currentUserId?: string;
  subtitle: string;
  theme: ThemeMode;
  onToggleTheme: () => void;
}) {
  const [tab, setTab] = useState<AppTab>("quiz");
  const [activeQuestionId, setActiveQuestionId] = useState("");
  const viewedCount = useMemo(() => {
    return bank.progress.filter((item) => item.viewed_count > 0).length;
  }, [bank.progress]);
  const latestProgressQuestionId = useMemo(() => {
    return getLatestProgressQuestionId(bank.progress, bank.questions);
  }, [bank.progress, bank.questions]);

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <div className="brand">八股随记</div>
          <p>{subtitle}</p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="icon-btn"
            title={theme === "dark" ? "切换到浅色模式" : "切换到深色模式"}
            aria-label={theme === "dark" ? "切换到浅色模式" : "切换到深色模式"}
            onClick={onToggleTheme}
          >
            {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button type="button" className="icon-btn" title="刷新" aria-label="刷新" onClick={bank.refresh}>
            <RefreshCcw size={18} />
          </button>
          {hasSupabaseConfig && (
            <button
              type="button"
              className="icon-btn"
              title="退出登录"
              aria-label="退出登录"
              onClick={() => supabase?.auth.signOut()}
            >
              <LogOut size={18} />
            </button>
          )}
        </div>
      </header>

      {modeMessage && <p className={hasSupabaseConfig ? "error-banner" : "info-banner"}>{modeMessage}</p>}

      {tab === "quiz" && (
        <QuizView
          chapters={bank.chapters}
          questions={bank.questions}
          favoriteIds={bank.favoriteIds}
          masteryMap={bank.masteryMap}
          viewedCount={viewedCount}
          resumeQuestionId={latestProgressQuestionId}
          loading={bank.loading}
          onToggleFavorite={bank.toggleFavorite}
          onRecordView={bank.recordView}
          onSetMastery={bank.setMastery}
          onSaveQuestion={bank.upsertQuestion}
          onCurrentQuestionChange={setActiveQuestionId}
          onEditCurrentQuestion={(questionId) => {
            setActiveQuestionId(questionId);
            setTab("manage");
          }}
        />
      )}
      <Suspense fallback={<section className="panel empty-state">页面加载中...</section>}>
        {tab === "manage" && (
          <ManageView
            chapters={bank.chapters}
            questions={bank.questions}
            activeQuestionId={activeQuestionId}
            onCreateChapter={bank.createChapter}
            onUpdateChapter={bank.updateChapter}
            onDeleteChapter={bank.deleteChapter}
            onSaveQuestion={bank.upsertQuestion}
            onDeleteQuestion={bank.deleteQuestion}
            onReorderChapters={bank.reorderChapters}
            onReorderQuestions={bank.reorderQuestions}
          />
        )}
        {tab === "import" && (
          <ImportExportView
            chapters={bank.chapters}
            questions={bank.questions}
            favoriteIds={bank.favoriteIds}
            progress={bank.progress}
            masteryMap={bank.masteryMap}
            onImport={bank.importBank}
          />
        )}
        {tab === "public" && (
          <PublicBankView
            chapters={bank.chapters}
            questions={bank.questions}
            publicQuestions={bank.publicQuestions}
            currentUserId={currentUserId}
            loading={bank.publicLoading}
            loaded={bank.publicLoaded}
            onLoadPublicQuestions={bank.loadPublicQuestions}
            onPublishQuestion={bank.publishQuestion}
            onAddToMine={bank.addPublicQuestionToMine}
            onDeletePublicQuestion={bank.deletePublicQuestion}
          />
        )}
      </Suspense>

      <nav className="bottom-nav" aria-label="主导航">
        <button type="button" className={tab === "quiz" ? "active" : ""} onClick={() => setTab("quiz")}>
          <BookOpen size={20} /> 刷题
        </button>
        <button type="button" className={tab === "manage" ? "active" : ""} onClick={() => setTab("manage")}>
          <LibraryBig size={20} /> 管理
        </button>
        <button type="button" className={tab === "public" ? "active" : ""} onClick={() => setTab("public")}>
          <UsersRound size={20} /> 公共题库
        </button>
        <button type="button" className={tab === "import" ? "active" : ""} onClick={() => setTab("import")}>
          <Database size={20} /> 导入导出
        </button>
      </nav>
    </main>
  );
}

export default App;
