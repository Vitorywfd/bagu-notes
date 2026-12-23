import { useCallback, useEffect, useMemo, useRef, useState, type TouchEvent } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  HelpCircle,
  PenLine,
  Search,
  Shuffle,
  Star,
  X,
} from "lucide-react";
import { AnswerContent } from "./AnswerContent";
import { loadLocalUiState, saveLocalUiState, type MasteryFilter } from "../lib/localState";
import type { Chapter, MasteryStatus, Question } from "../types";

type Props = {
  chapters: Chapter[];
  questions: Question[];
  favoriteIds: Set<string>;
  masteryMap?: Record<string, MasteryStatus>;
  viewedCount: number;
  resumeQuestionId: string;
  loading: boolean;
  onToggleFavorite: (questionId: string) => Promise<void>;
  onRecordView: (questionId: string) => Promise<void>;
  onSetMastery?: (questionId: string, mastery: MasteryStatus) => Promise<void>;
  onCurrentQuestionChange: (questionId: string) => void;
  onEditCurrentQuestion?: (questionId: string) => void;
};

function seededOrder(ids: string[], seed: number) {
  const result = [...ids];
  let state = (seed >>> 0) || 1;
  const nextRand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRand() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const emptyMasteryMap: Record<string, MasteryStatus> = {};

export function QuizView(props: Props) {
  const masteryMap = props.masteryMap ?? emptyMasteryMap;
  const [ui, setUi] = useState(loadLocalUiState);
  const [resumeSettled, setResumeSettled] = useState(false);
  const [shuffleSeed, setShuffleSeed] = useState(() => Date.now() % 100000);
  const [searchQuery, setSearchQuery] = useState("");
  const [favoriteBusyId, setFavoriteBusyId] = useState("");
  const [masteryBusyId, setMasteryBusyId] = useState("");
  const [cardMessage, setCardMessage] = useState("");
  const touchStartRef = useRef<{ x: number; y: number; ignore: boolean } | null>(null);

  const chapterTitleById = useMemo(() => {
    return new Map(props.chapters.map((chapter) => [chapter.id, chapter.title]));
  }, [props.chapters]);

  const { masteredCount, fuzzyCount } = useMemo(() => {
    let mastered = 0;
    let fuzzy = 0;
    for (const question of props.questions) {
      const status = masteryMap[question.id];
      if (status === "mastered") mastered += 1;
      else if (status === "fuzzy") fuzzy += 1;
    }
    return { masteredCount: mastered, fuzzyCount: fuzzy };
  }, [masteryMap, props.questions]);

  const currentChapter = useMemo(() => {
    return props.chapters.find((chapter) => chapter.id === ui.chapterId) || props.chapters[0];
  }, [props.chapters, ui.chapterId]);

  const chapterQuestions = useMemo(() => {
    return props.questions
      .filter((question) => question.chapter_id === currentChapter?.id)
      .sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
  }, [currentChapter?.id, props.questions]);

  const shuffleRankMap = useMemo(() => {
    if (!ui.shuffle) return null;
    const orderedIds = seededOrder(
      chapterQuestions.map((question) => question.id),
      shuffleSeed,
    );
    return new Map(orderedIds.map((id, index) => [id, index]));
  }, [chapterQuestions, shuffleSeed, ui.shuffle]);

  const currentList = useMemo(() => {
    let list = chapterQuestions;
    if (ui.favoriteOnly) {
      list = list.filter((question) => props.favoriteIds.has(question.id));
    }
    if (ui.masteryFilter === "unmastered") {
      list = list.filter((question) => masteryMap[question.id] !== "mastered");
    } else if (ui.masteryFilter === "fuzzy") {
      list = list.filter((question) => masteryMap[question.id] === "fuzzy");
    }
    if (shuffleRankMap) {
      list = list.slice().sort((a, b) => (shuffleRankMap.get(a.id) ?? 0) - (shuffleRankMap.get(b.id) ?? 0));
    }
    return list;
  }, [chapterQuestions, masteryMap, props.favoriteIds, shuffleRankMap, ui.favoriteOnly, ui.masteryFilter]);

  const searchResults = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase();
    if (!keyword) return [];
    return props.questions.filter(
      (question) =>
        question.question.toLowerCase().includes(keyword) ||
        question.answer.toLowerCase().includes(keyword),
    );
  }, [props.questions, searchQuery]);

  const currentIndex = Math.max(0, currentList.findIndex((question) => question.id === ui.questionId));
  const currentQuestion = currentList[currentIndex] || currentList[0];
  const currentMastery: MasteryStatus = currentQuestion ? masteryMap[currentQuestion.id] || "unseen" : "unseen";

  const resumeQuestion = useMemo(() => {
    return props.questions.find((question) => question.id === props.resumeQuestionId);
  }, [props.questions, props.resumeQuestionId]);

  const shouldApplyResume = Boolean(
    !resumeSettled &&
    !props.loading &&
    resumeQuestion &&
    props.resumeQuestionId &&
    (ui.questionId !== resumeQuestion.id || ui.chapterId !== resumeQuestion.chapter_id),
  );

  const updateUi = useCallback((next: typeof ui) => {
    setUi(next);
    saveLocalUiState(next);
  }, []);

  useEffect(() => {
    if (!currentChapter || shouldApplyResume) return;
    if (ui.chapterId !== currentChapter.id) {
      const next = { ...ui, chapterId: currentChapter.id, questionId: "" };
      setUi(next);
      saveLocalUiState(next);
    }
  }, [currentChapter, shouldApplyResume, ui]);

  useEffect(() => {
    if (resumeSettled || props.loading || !props.questions.length) return;

    if (resumeQuestion && props.resumeQuestionId) {
      const isAlreadyAtResume =
        ui.questionId === resumeQuestion.id && ui.chapterId === resumeQuestion.chapter_id;
      const keepFavoriteOnly = ui.favoriteOnly && props.favoriteIds.has(resumeQuestion.id);
      const resumeMastery = masteryMap[resumeQuestion.id] || "unseen";
      const keepMasteryFilter: MasteryFilter =
        ui.masteryFilter === "fuzzy" && resumeMastery !== "fuzzy"
          ? "all"
          : ui.masteryFilter === "unmastered" && resumeMastery === "mastered"
            ? "all"
            : ui.masteryFilter;

      if (!isAlreadyAtResume || ui.favoriteOnly !== keepFavoriteOnly || ui.masteryFilter !== keepMasteryFilter) {
        const next = {
          ...ui,
          chapterId: resumeQuestion.chapter_id,
          questionId: resumeQuestion.id,
          answerOpen: isAlreadyAtResume ? ui.answerOpen : false,
          favoriteOnly: keepFavoriteOnly,
          masteryFilter: keepMasteryFilter,
        };
        setUi(next);
        saveLocalUiState(next);
      }
    }

    setResumeSettled(true);
  }, [
    masteryMap,
    props.favoriteIds,
    props.loading,
    props.questions.length,
    props.resumeQuestionId,
    resumeQuestion,
    resumeSettled,
    ui,
  ]);

  useEffect(() => {
    if (!currentQuestion) return;
    if (shouldApplyResume) return;
    void props.onRecordView(currentQuestion.id).catch(() => {
      // The hook surfaces the save failure through the shared app message.
    });
    // record once when the visible question changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentQuestion?.id, shouldApplyResume]);

  useEffect(() => {
    if (currentQuestion) props.onCurrentQuestionChange(currentQuestion.id);
  }, [currentQuestion?.id, props.onCurrentQuestionChange]);

  const go = useCallback((nextIndex: number) => {
    const clamped = Math.max(0, Math.min(nextIndex, currentList.length - 1));
    const next = currentList[clamped];
    if (next && next.id !== currentQuestion?.id) {
      updateUi({ ...ui, questionId: next.id, answerOpen: false });
    }
  }, [currentList, currentQuestion?.id, ui, updateUi]);

  const toggleAnswer = useCallback(() => {
    updateUi({ ...ui, answerOpen: !ui.answerOpen });
  }, [ui, updateUi]);

  const toggleFavorite = useCallback(async (questionId: string) => {
    if (favoriteBusyId) return;

    setFavoriteBusyId(questionId);
    setCardMessage("");

    try {
      await props.onToggleFavorite(questionId);
    } catch (error) {
      setCardMessage(error instanceof Error ? error.message : "收藏操作失败，请稍后重试。");
    } finally {
      setFavoriteBusyId("");
    }
  }, [favoriteBusyId, props.onToggleFavorite]);

  const updateMastery = useCallback(async (questionId: string, nextStatus: MasteryStatus) => {
    if (!props.onSetMastery || masteryBusyId) return;
    const resolvedStatus: MasteryStatus = currentMastery === nextStatus ? "unseen" : nextStatus;

    setMasteryBusyId(questionId);
    setCardMessage("");

    try {
      await props.onSetMastery(questionId, resolvedStatus);
    } catch (error) {
      setCardMessage(error instanceof Error ? error.message : "掌握状态保存失败，请稍后重试。");
    } finally {
      setMasteryBusyId("");
    }
  }, [currentMastery, masteryBusyId, props.onSetMastery]);

  useEffect(() => {
    if (!currentQuestion) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) {
        return;
      }

      if (event.key === " " || event.code === "Space") {
        if (tag === "BUTTON") return;
        event.preventDefault();
        toggleAnswer();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        go(currentIndex - 1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        go(currentIndex + 1);
      } else if (event.key === "f" || event.key === "F") {
        event.preventDefault();
        void toggleFavorite(currentQuestion.id);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentIndex, currentQuestion, go, toggleAnswer, toggleFavorite]);

  function handleTouchStart(event: TouchEvent<HTMLElement>) {
    if (event.touches.length !== 1) return;
    const target = event.target as HTMLElement | null;
    const ignore = Boolean(target?.closest(".answer-code, .answer-table-wrap"));
    const touch = event.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY, ignore };
  }

  function handleTouchEnd(event: TouchEvent<HTMLElement>) {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || start.ignore || event.changedTouches.length !== 1) return;

    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 60 || Math.abs(dx) <= Math.abs(dy) * 1.5) return;

    if (dx < 0) {
      go(currentIndex + 1);
    } else {
      go(currentIndex - 1);
    }
  }

  function jumpToSearchResult(question: Question) {
    setSearchQuery("");
    updateUi({
      ...ui,
      chapterId: question.chapter_id,
      questionId: question.id,
      answerOpen: false,
      favoriteOnly: false,
      masteryFilter: "all",
    });
  }

  function toggleShuffle() {
    const nextShuffle = !ui.shuffle;
    if (nextShuffle) {
      setShuffleSeed((seed) => seed + 1);
    }
    updateUi({ ...ui, shuffle: nextShuffle, questionId: "", answerOpen: false });
  }

  function reshuffle() {
    setShuffleSeed((seed) => seed + 1);
    updateUi({ ...ui, questionId: "", answerOpen: false });
  }

  function resetFilters() {
    updateUi({ ...ui, favoriteOnly: false, masteryFilter: "all", questionId: "", answerOpen: false });
  }

  if (props.loading) return <section className="panel empty-state">题库加载中...</section>;

  if (!props.chapters.length) {
    return (
      <section className="panel empty-state">
        <h2>还没有题库</h2>
        <p>先到“管理”新增章节和题目，或者在“导入导出”导入示例题库。</p>
      </section>
    );
  }

  const hasActiveFilter = ui.favoriteOnly || ui.masteryFilter !== "all";

  return (
    <section className="quiz-stack">
      <div className="stats-strip stats-strip-4">
        <span>已刷 {props.viewedCount} 题</span>
        <span>已掌握 {masteredCount} 题</span>
        <span>待巩固 {fuzzyCount} 题</span>
        <span>收藏 {props.favoriteIds.size} 题</span>
      </div>

      <div className="search-box">
        <div className="search-input-wrap">
          <Search size={17} className="search-icon" aria-hidden="true" />
          <input
            type="search"
            aria-label="搜索题库"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="搜索全库题干或答案关键词..."
          />
          {searchQuery && (
            <button
              type="button"
              className="search-clear-btn"
              aria-label="清空搜索"
              onClick={() => setSearchQuery("")}
            >
              <X size={16} />
            </button>
          )}
        </div>
        {searchQuery.trim() && (
          <div className="search-results" role="region" aria-label="搜索结果">
            <p className="search-summary">找到 {searchResults.length} 道相关题目</p>
            {searchResults.length ? (
              <div className="search-result-list">
                {searchResults.slice(0, 30).map((item) => {
                  const status = masteryMap[item.id];
                  return (
                    <button
                      type="button"
                      key={item.id}
                      className="search-result-item"
                      onClick={() => jumpToSearchResult(item)}
                    >
                      <span className="search-result-meta">
                        <span>{chapterTitleById.get(item.chapter_id) || "未分组"}</span>
                        {status === "mastered" && <em className="mastery-tag mastered">已掌握</em>}
                        {status === "fuzzy" && <em className="mastery-tag fuzzy">待巩固</em>}
                      </span>
                      <strong>{item.question}</strong>
                    </button>
                  );
                })}
                {searchResults.length > 30 && (
                  <p className="muted">仅展示前 30 条，请输入更精确的关键词缩小范围。</p>
                )}
              </div>
            ) : (
              <p className="muted">没有找到匹配的题目，换个关键词试试。</p>
            )}
          </div>
        )}
      </div>

      <label className="field-label">
        章节
        <select
          value={currentChapter.id}
          onChange={(event) => updateUi({ ...ui, chapterId: event.target.value, questionId: "", answerOpen: false })}
        >
          {props.chapters.map((chapter) => <option key={chapter.id} value={chapter.id}>{chapter.title}</option>)}
        </select>
      </label>

      {currentQuestion && (
        <label className="field-label">
          题目目录
          <select value={currentQuestion.id} onChange={(event) => updateUi({ ...ui, questionId: event.target.value, answerOpen: false })}>
            {currentList.map((question, index) => (
              <option key={question.id} value={question.id}>Q{index + 1}. {question.question}</option>
            ))}
          </select>
        </label>
      )}

      <div className="filter-bar">
        <div className="filter-pills" role="group" aria-label="掌握度筛选">
          <button
            type="button"
            className={`pill-btn ${ui.masteryFilter === "all" ? "active" : ""}`}
            onClick={() => updateUi({ ...ui, masteryFilter: "all", questionId: "", answerOpen: false })}
          >
            全部
          </button>
          <button
            type="button"
            className={`pill-btn ${ui.masteryFilter === "unmastered" ? "active" : ""}`}
            onClick={() => updateUi({ ...ui, masteryFilter: "unmastered", questionId: "", answerOpen: false })}
          >
            未掌握
          </button>
          <button
            type="button"
            className={`pill-btn ${ui.masteryFilter === "fuzzy" ? "active" : ""}`}
            onClick={() => updateUi({ ...ui, masteryFilter: "fuzzy", questionId: "", answerOpen: false })}
          >
            待巩固
          </button>
        </div>

        <div className="filter-controls">
          <button
            type="button"
            className={`pill-btn ${ui.shuffle ? "active" : ""}`}
            onClick={toggleShuffle}
            aria-pressed={ui.shuffle}
          >
            <Shuffle size={15} /> {ui.shuffle ? "乱序中" : "乱序"}
          </button>
          {ui.shuffle && (
            <button type="button" className="pill-btn" onClick={reshuffle}>
              重新洗牌
            </button>
          )}
          <label className="switch-line">
            <input
              type="checkbox"
              checked={ui.favoriteOnly}
              onChange={(event) => updateUi({ ...ui, favoriteOnly: event.target.checked, questionId: "", answerOpen: false })}
            />
            仅看收藏
          </label>
        </div>
      </div>

      {!currentQuestion ? (
        <section className="panel empty-state">
          <h2>{hasActiveFilter ? "当前筛选下暂无题目" : "当前章节暂无题目"}</h2>
          <p>{hasActiveFilter ? "放宽筛选条件，或切换到其他章节继续刷题。" : "去管理页给这个章节添加题目。"}</p>
          {hasActiveFilter && (
            <button className="secondary-btn" onClick={resetFilters}>显示全部题目</button>
          )}
        </section>
      ) : (
        <>
          <div className="chapter-progress">
            <div className="inline-row">
              <span className="muted">题目 {currentIndex + 1} / {currentList.length}</span>
              <span className="muted">
                {ui.shuffle ? "已开启乱序刷题 · " : ""}
                进度 {Math.round(((currentIndex + 1) / currentList.length) * 100)}%
              </span>
            </div>
            <div
              className="progress-track"
              role="progressbar"
              aria-label="本章刷题进度"
              aria-valuenow={currentIndex + 1}
              aria-valuemin={1}
              aria-valuemax={currentList.length}
            >
              <div
                className="progress-fill"
                style={{ width: `${Math.round(((currentIndex + 1) / currentList.length) * 100)}%` }}
              />
            </div>
          </div>

          <article className="question-card" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
            <div className="question-meta">
              <div className="question-meta-left">
                <span>当前题目</span>
                {currentMastery === "mastered" && <span className="mastery-tag mastered">已掌握</span>}
                {currentMastery === "fuzzy" && <span className="mastery-tag fuzzy">待巩固</span>}
              </div>
              <div className="question-meta-actions">
                {props.onEditCurrentQuestion && (
                  <button
                    type="button"
                    className="secondary-btn compact-btn"
                    title="编辑当前题目"
                    aria-label="编辑当前题目"
                    onClick={() => props.onEditCurrentQuestion?.(currentQuestion.id)}
                  >
                    <PenLine size={16} /> 编辑
                  </button>
                )}
                <button
                  type="button"
                  className={`favorite-icon ${props.favoriteIds.has(currentQuestion.id) ? "active" : ""}`}
                  disabled={favoriteBusyId === currentQuestion.id}
                  onClick={() => toggleFavorite(currentQuestion.id)}
                >
                  <Star size={18} fill="currentColor" /> {favoriteBusyId === currentQuestion.id ? "处理中" : props.favoriteIds.has(currentQuestion.id) ? "已收藏" : "收藏"}
                </button>
              </div>
            </div>
            {cardMessage && <p className="toast-inline compact">{cardMessage}</p>}
            <button type="button" className="question-title" onClick={toggleAnswer}>
              Q{currentIndex + 1}. {currentQuestion.question}
            </button>
            <button type="button" className="answer-toggle-hint" onClick={toggleAnswer}>
              {ui.answerOpen ? (
                <>
                  <ChevronUp size={16} /> 点击收起答案
                </>
              ) : (
                <>
                  <ChevronDown size={16} /> 点击查看答案
                </>
              )}
            </button>
            {ui.answerOpen && <AnswerContent markdown={currentQuestion.answer} />}

            {props.onSetMastery && (
              <div className="mastery-actions" role="group" aria-label="掌握度标记">
                <button
                  type="button"
                  className={`mastery-btn fuzzy ${currentMastery === "fuzzy" ? "active" : ""}`}
                  disabled={masteryBusyId === currentQuestion.id}
                  onClick={() => updateMastery(currentQuestion.id, "fuzzy")}
                >
                  <HelpCircle size={17} /> {currentMastery === "fuzzy" ? "已标待巩固" : "模糊 / 待巩固"}
                </button>
                <button
                  type="button"
                  className={`mastery-btn mastered ${currentMastery === "mastered" ? "active" : ""}`}
                  disabled={masteryBusyId === currentQuestion.id}
                  onClick={() => updateMastery(currentQuestion.id, "mastered")}
                >
                  <CheckCircle2 size={17} /> {currentMastery === "mastered" ? "已标掌握" : "已掌握"}
                </button>
              </div>
            )}
          </article>

          <div className="quiz-actions">
            <button type="button" className="secondary-btn" disabled={currentIndex <= 0} onClick={() => go(currentIndex - 1)}>
              <ChevronLeft size={18} /> 上一题
            </button>
            <button type="button" className="primary-btn" disabled={currentIndex >= currentList.length - 1} onClick={() => go(currentIndex + 1)}>
              下一题 <ChevronRight size={18} />
            </button>
          </div>
          <p className="shortcut-hint muted">快捷键：空格 展开/收起答案 · ← / → 切题 · F 收藏</p>
        </>
      )}
    </section>
  );
}
