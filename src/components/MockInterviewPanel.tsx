import { useMemo, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronUp, ClipboardCheck, HelpCircle, RotateCcw, XCircle } from "lucide-react";
import { AnswerContent } from "./AnswerContent";
import { pickMockQuestions, summarizeMockSession, type MockGrade } from "../lib/mockInterview";
import type { MasteryStatus, Question } from "../types";

type MockScope = "all" | "unmastered" | "current";

type Props = {
  allQuestions: Question[];
  currentPool: Question[];
  masteryMap: Record<string, MasteryStatus>;
  chapterTitleById: Map<string, string>;
  onSetMastery?: (questionId: string, mastery: MasteryStatus) => Promise<void>;
  onExit: () => void;
};

export function MockInterviewPanel(props: Props) {
  const [phase, setPhase] = useState<"setup" | "active" | "summary">("setup");
  const [scope, setScope] = useState<MockScope>("all");
  const [count, setCount] = useState(10);
  const [sessionQuestions, setSessionQuestions] = useState<Question[]>([]);
  const [index, setIndex] = useState(0);
  const [answerOpen, setAnswerOpen] = useState(false);
  const [results, setResults] = useState<Record<string, MockGrade>>({});

  const pool = useMemo(() => {
    if (scope === "current") return props.currentPool;
    if (scope === "unmastered") {
      return props.allQuestions.filter((q) => props.masteryMap[q.id] !== "mastered");
    }
    return props.allQuestions;
  }, [props.allQuestions, props.currentPool, props.masteryMap, scope]);

  const summary = useMemo(
    () => summarizeMockSession(sessionQuestions, results, props.chapterTitleById),
    [props.chapterTitleById, results, sessionQuestions],
  );

  function startSession(customPool?: Question[]) {
    const source = customPool || pool;
    const picked = pickMockQuestions(source, customPool ? source.length : count, Date.now());
    if (!picked.length) return;
    setSessionQuestions(picked);
    setIndex(0);
    setAnswerOpen(false);
    setResults({});
    setPhase("active");
  }

  function gradeCurrent(grade: MockGrade) {
    const current = sessionQuestions[index];
    if (!current) return;

    const nextResults = { ...results, [current.id]: grade };
    setResults(nextResults);

    if (props.onSetMastery) {
      const targetMastery: MasteryStatus = grade === "pass" ? "mastered" : "fuzzy";
      void props.onSetMastery(current.id, targetMastery).catch(() => {
        // Error surfaced by hook
      });
    }

    const nextUngraded = sessionQuestions.findIndex(
      (item, idx) => idx > index && !nextResults[item.id],
    );
    const anyUngraded =
      nextUngraded >= 0
        ? nextUngraded
        : sessionQuestions.findIndex((item) => !nextResults[item.id]);

    if (anyUngraded >= 0) {
      setIndex(anyUngraded);
      setAnswerOpen(false);
    } else {
      setPhase("summary");
    }
  }

  if (phase === "setup") {
    return (
      <section className="panel mock-panel" aria-label="模拟面试设置">
        <div className="inline-row">
          <h2 className="mock-title"><ClipboardCheck size={20} /> 模拟面试抽题</h2>
          <button type="button" className="secondary-btn compact-btn" onClick={props.onExit}>
            返回刷题
          </button>
        </div>
        <p className="muted">随机抽取跨章节题目模拟真实面试：先脱稿口述要点，再展开核对并自评，结束后生成薄弱章节复盘。</p>

        <div className="mock-setup-grid">
          <label className="field-label">
            抽题范围
            <select aria-label="模拟面试抽题范围" value={scope} onChange={(event) => setScope(event.target.value as MockScope)}>
              <option value="all">全库题目（{props.allQuestions.length} 题）</option>
              <option value="unmastered">
                全库未掌握题（{props.allQuestions.filter((q) => props.masteryMap[q.id] !== "mastered").length} 题）
              </option>
              <option value="current">当前筛选列表（{props.currentPool.length} 题）</option>
            </select>
          </label>

          <label className="field-label">
            本轮题量
            <select aria-label="模拟面试题量" value={count} onChange={(event) => setCount(Number(event.target.value))}>
              <option value={10}>10 题（快速热身）</option>
              <option value={15}>15 题（标准面试）</option>
              <option value={20}>20 题（深度加压）</option>
            </select>
          </label>
        </div>

        <div className="quiz-actions">
          <button
            type="button"
            className="primary-btn"
            disabled={!pool.length}
            onClick={() => startSession()}
          >
            开始模拟面试（实际抽取 {Math.min(count, pool.length)} 题）
          </button>
        </div>
      </section>
    );
  }

  if (phase === "summary") {
    return (
      <section className="panel mock-panel" aria-label="模拟面试复盘">
        <div className="inline-row">
          <h2 className="mock-title"><ClipboardCheck size={20} /> 本轮模拟面试复盘</h2>
          <span className="mock-score-badge">综合得分 {summary.scorePercent}%</span>
        </div>

        <div className="stats-strip stats-strip-4">
          <span>已评 {summary.graded}/{summary.total}</span>
          <span>对答如流 {summary.passCount}</span>
          <span>卡壳 {summary.partialCount}</span>
          <span>没答上来 {summary.failCount}</span>
        </div>

        {summary.chapterBreakdown.length > 0 && (
          <div className="mock-section">
            <h3>各章节表现</h3>
            <div className="mock-chapter-list">
              {summary.chapterBreakdown.map((item) => {
                const weak = item.fail + item.partial > 0;
                return (
                  <div key={item.chapterId} className={`mock-chapter-row ${weak ? "weak" : ""}`}>
                    <strong>{item.chapterTitle}</strong>
                    <span className="muted">
                      流利 {item.pass} · 卡壳 {item.partial} · 不会 {item.fail}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {summary.weakQuestions.length > 0 && (
          <div className="mock-section">
            <h3>本轮薄弱题（已自动标为待巩固）</h3>
            <ul className="mock-weak-list">
              {summary.weakQuestions.map((q) => (
                <li key={q.id}>
                  <span className="chapter-pill">{props.chapterTitleById.get(q.chapter_id) || "未分组"}</span>
                  <span>{q.question}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="quiz-actions">
          {summary.weakQuestions.length > 0 && (
            <button type="button" className="primary-btn" onClick={() => startSession(summary.weakQuestions)}>
              <RotateCcw size={16} /> 针对薄弱题再测一轮（{summary.weakQuestions.length} 题）
            </button>
          )}
          <button type="button" className="secondary-btn" onClick={() => setPhase("setup")}>
            重新抽题
          </button>
          <button type="button" className="secondary-btn" onClick={props.onExit}>
            返回常规刷题
          </button>
        </div>
      </section>
    );
  }

  const current = sessionQuestions[index];
  if (!current) return null;

  const hasLayers = Boolean(current.key_points?.trim() || current.notes?.trim());

  return (
    <section className="quiz-stack" aria-label="模拟面试答题">
      <div className="panel mock-banner">
        <div className="inline-row">
          <strong>模拟面试：第 {index + 1} / {sessionQuestions.length} 题</strong>
          <div className="question-meta-actions">
            <button type="button" className="secondary-btn compact-btn" onClick={() => setPhase("summary")}>
              提前交卷
            </button>
            <button type="button" className="secondary-btn compact-btn" onClick={props.onExit}>
              退出
            </button>
          </div>
        </div>
        <div className="progress-track" role="progressbar" aria-label="模拟面试进度" aria-valuenow={index + 1} aria-valuemin={1} aria-valuemax={sessionQuestions.length}>
          <div className="progress-fill" style={{ width: `${Math.round(((index + 1) / sessionQuestions.length) * 100)}%` }} />
        </div>
      </div>

      <article className="question-card">
        <div className="question-meta">
          <div className="question-meta-left">
            <span className="chapter-pill">{props.chapterTitleById.get(current.chapter_id) || "未分组"}</span>
            {results[current.id] && (
              <span className={`mastery-tag ${results[current.id] === "pass" ? "mastered" : "fuzzy"}`}>
                {results[current.id] === "pass" ? "对答如流" : results[current.id] === "partial" ? "卡壳" : "没答上来"}
              </span>
            )}
          </div>
          <span className="muted">先脱稿口述，再核对答案</span>
        </div>

        {Boolean(current.tags?.length) && (
          <div className="tag-row">
            {current.tags!.map((tag) => (
              <span key={tag} className="tag-chip">#{tag}</span>
            ))}
          </div>
        )}

        <button type="button" className="question-title" onClick={() => setAnswerOpen((open) => !open)}>
          Q{index + 1}. {current.question}
        </button>
        <button type="button" className="answer-toggle-hint" onClick={() => setAnswerOpen((open) => !open)}>
          {answerOpen ? (
            <>
              <ChevronUp size={16} /> 收起参考答案
            </>
          ) : (
            <>
              <ChevronDown size={16} /> 查看参考答案核对要点
            </>
          )}
        </button>

        {answerOpen && (
          <div className="layered-answer-stack">
            {current.key_points?.trim() && (
              <div className="answer-layer key-points">
                <div className="answer-layer-title">⚡ 30 秒必背骨架</div>
                <AnswerContent markdown={current.key_points} />
              </div>
            )}
            <div className={hasLayers ? "answer-layer detail" : ""}>
              {hasLayers && <div className="answer-layer-title">📖 详细解析</div>}
              <AnswerContent markdown={current.answer} />
            </div>
            {current.notes?.trim() && (
              <div className="answer-layer notes">
                <div className="answer-layer-title">💡 面试追问 / 个人笔记</div>
                <AnswerContent markdown={current.notes} />
              </div>
            )}
          </div>
        )}

        <div className="mock-grade-actions" role="group" aria-label="模拟面试自评">
          <button type="button" className="mastery-btn fail" onClick={() => gradeCurrent("fail")}>
            <XCircle size={17} /> 没答上来
          </button>
          <button type="button" className="mastery-btn fuzzy" onClick={() => gradeCurrent("partial")}>
            <HelpCircle size={17} /> 卡壳 / 答不全
          </button>
          <button type="button" className="mastery-btn mastered" onClick={() => gradeCurrent("pass")}>
            <CheckCircle2 size={17} /> 对答如流
          </button>
        </div>
      </article>
    </section>
  );
}
