import { useCallback, useEffect, useMemo, useRef, useState, type TouchEvent } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  HelpCircle,
  NotebookPen,
  PenLine,
  Search,
  Shuffle,
  Star,
  Tag,
  X,
} from "lucide-react";
import { AnswerContent } from "./AnswerContent";
import { MockInterviewPanel } from "./MockInterviewPanel";
import { loadLocalUiState, saveLocalUiState, type MasteryFilter } from "../lib/localState";
import { formatTagsInput, normalizeTags } from "../lib/tags";
import type { Chapter, MasteryStatus, Question } from "../types";

export const ALL_CHAPTERS_ID = "__all__";

type Props = {
  chapters: Chapter[];
  questions: Question[];
  favoriteIds: Set<string>;
  masteryMap?: Record<string, MasteryStatus>;
  viewedCount: number;
  resumeQuestionId: string;
  loading: boolean;
  viewDebounceMs?: number;
  onToggleFavorite: (questionId: string) => Promise<void>;
  onRecordView: (questionId: string) => Promise<void>;
  onSetMastery?: (questionId: string, mastery: MasteryStatus) => Promise<void>;
  onSaveQuestion?: (input: {
    id?: string;
    chapter_id: string;
    question: string;
    answer: string;
    key_points?: string;
    notes?: string;
    tags?: string[];
  }) => Promise<void>;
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
  const viewDebounceMs = props.viewDebounceMs ?? 1500;
  const [ui, setUi] = useState(loadLocalUiState);
  const [resumeSettled, setResumeSettled] = useState(false);
  const [shuffleSeed, setShuffleSeed] = useState(() => Date.now() % 100000);
  const [searchQuery, setSearchQuery] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [mockMode, setMockMode] = useState(false);
  const [noteEditorOpen, setNoteEditorOpen] = useState(false);
  const [draftKeyPoints, setDraftKeyPoints] = useState("");
  const [draftNotes, setDraftNotes] = useState("");
  const [draftTags, setDraftTags] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [favoriteBusyId, setFavoriteBusyId] = useState("");
  const [masteryBusyId, setMasteryBusyId] = useState("");
  const [cardMessage, setCardMessage] = useState("");
  const touchStartRef = useRef<{ x: number; y: number; ignore: boolean } | null>(null);
  const recordedVisitIdRef = useRef("");

  const chapterTitleById = useMemo(() => {
    return new Map(props.chapters.map((chapter) => [chapter.id, chapter.title]));
  }, [props.chapters]);

  const chapterOrderById = useMemo(() => {
    return new Map(props.chapters.map((chapter, idx) => [chapter.id, chapter.sort_order || idx + 1]));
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

  const isAllChapters = ui.chapterId === ALL_CHAPTERS_ID;

  const currentChapter = useMemo(() => {
    if (isAllChapters) return null;
    return props.chapters.find((chapter) => chapter.id === ui.chapterId) || props.chapters[0];
  }, [isAllChapters, props.chapters, ui.chapterId]);

  const chapterQuestions = useMemo(() => {
    if (isAllChapters) {
      return props.questions.slice().sort((a, b) => {
        const orderA = chapterOrderById.get(a.chapter_id) ?? 9999;
        const orderB = chapterOrderById.get(b.chapter_id) ?? 9999;
        return orderA - orderB || a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at);
      });
    }
    return props.questions
      .filter((question) => question.chapter_id === currentChapter?.id)
      .sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
  }, [chapterOrderById, currentChapter?.id, isAllChapters, props.questions]);

  const availableTags = useMemo(() => {
    const tagSet = new Set<string>();
    for (const question of chapterQuestions) {
      for (const tag of question.tags || []) {
        if (tag.trim()) tagSet.add(tag.trim());
      }
    }
    return Array.from(tagSet).sort((a, b) => a.localeCompare(b, "zh-CN"));
  }, [chapterQuestions]);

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
    if (tagFilter) {
      list = list.filter((question) => (question.tags || []).includes(tagFilter));
    }
    if (shuffleRankMap) {
      list = list.slice().sort((a, b) => (shuffleRankMap.get(a.id) ?? 0) - (shuffleRankMap.get(b.id) ?? 0));
    }
    return list;
  }, [chapterQuestions, masteryMap, props.favoriteIds, shuffleRankMap, tagFilter, ui.favoriteOnly, ui.masteryFilter]);

  const searchResults = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase();
    if (!keyword) return [];
    const normalizedKeyword = keyword.replace(/^#/, "");
    return props.questions.filter(
      (question) =>
        question.question.toLowerCase().includes(keyword) ||
        question.answer.toLowerCase().includes(keyword) ||
        (question.key_points || "").toLowerCase().includes(keyword) ||
        (question.notes || "").toLowerCase().includes(keyword) ||
        (question.tags || []).some((tag) => tag.toLowerCase().includes(normalizedKeyword)),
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
    (ui.questionId !== resumeQuestion.id || (!isAllChapters && ui.chapterId !== resumeQuestion.chapter_id)),
  );

  const updateUi = useCallback((next: typeof ui) => {
    setUi(next);
    saveLocalUiState(next);
  }, []);

  useEffect(() => {
    if (isAllChapters || !currentChapter || shouldApplyResume) return;
    if (ui.chapterId !== currentChapter.id) {
      const next = { ...ui, chapterId: currentChapter.id, questionId: "" };
      setUi(next);
      saveLocalUiState(next);
    }
  }, [currentChapter, isAllChapters, shouldApplyResume, ui]);

  useEffect(() => {
    if (resumeSettled || props.loading || !props.questions.length) return;

    if (resumeQuestion && props.resumeQuestionId) {
      const isAlreadyAtResume =
        ui.questionId === resumeQuestion.id && (isAllChapters || ui.chapterId === resumeQuestion.chapter_id);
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
          chapterId: isAllChapters ? ALL_CHAPTERS_ID : resumeQuestion.chapter_id,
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
    isAllChapters,
    masteryMap,
    props.favoriteIds,
    props.loading,
    props.questions.length,
    props.resumeQuestionId,
    resumeQuestion,
    resumeSettled,
    ui,
  ]);

  // Reset inline note editor & recorded visit marker when switching questions
  useEffect(() => {
    setNoteEditorOpen(false);
    setCardMessage("");
    if (currentQuestion?.id && recordedVisitIdRef.current !== currentQuestion.id) {
      recordedVisitIdRef.current = "";
    }
  }, [currentQuestion?.id]);

  // Debounced view recording: wait `viewDebounceMs` on a question, OR record immediately if answer is opened
  useEffect(() => {
    if (!currentQuestion || shouldApplyResume || mockMode) return;
    if (recordedVisitIdRef.current === currentQuestion.id) return;

    const triggerRecord = () => {
      if (recordedVisitIdRef.current === currentQuestion.id) return;
      recordedVisitIdRef.current = currentQuestion.id;
      void props.onRecordView(currentQuestion.id).catch(() => {
        // The hook surfaces the save failure through the shared app message.
      });
    };

    if (ui.answerOpen || viewDebounceMs <= 0) {
      triggerRecord();
      return;
    }

    const timer = window.setTimeout(triggerRecord, viewDebounceMs);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentQuestion?.id, mockMode, shouldApplyResume, ui.answerOpen, viewDebounceMs]);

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
    recordedVisitIdRef.current = questionId;

    try {
      await props.onSetMastery(questionId, resolvedStatus);
    } catch (error) {
      setCardMessage(error instanceof Error ? error.message : "掌握状态保存失败，请稍后重试。");
    } finally {
      setMasteryBusyId("");
    }
  }, [currentMastery, masteryBusyId, props.onSetMastery]);

  function openQuickNoteEditor() {
    if (!currentQuestion) return;
    setDraftKeyPoints(currentQuestion.key_points || "");
    setDraftNotes(currentQuestion.notes || "");
    setDraftTags(formatTagsInput(currentQuestion.tags));
    setNoteEditorOpen((open) => !open);
  }

  async function saveQuickNote() {
    if (!currentQuestion || !props.onSaveQuestion || savingNote) return;
    setSavingNote(true);
    setCardMessage("");
    try {
      await props.onSaveQuestion({
        id: currentQuestion.id,
        chapter_id: currentQuestion.chapter_id,
        question: currentQuestion.question,
        answer: currentQuestion.answer,
        key_points: draftKeyPoints,
        notes: draftNotes,
        tags: normalizeTags(draftTags),
      });
      setNoteEditorOpen(false);
      setCardMessage("速记批注与标签已保存");
    } catch (error) {
      setCardMessage(error instanceof Error ? error.message : "保存速记批注失败");
    } finally {
      setSavingNote(false);
    }
  }

  useEffect(() => {
    if (!currentQuestion || mockMode) return;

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
  }, [currentIndex, currentQuestion, go, mockMode, toggleAnswer, toggleFavorite]);

  function handleTouchStart(event: TouchEvent<HTMLElement>) {
    if (event.touches.length !== 1) return;
    const target = event.target as HTMLElement | null;
    const ignore = Boolean(target?.closest(".answer-code, .answer-table-wrap, textarea, input"));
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
    setTagFilter("");
    updateUi({
      ...ui,
      chapterId: isAllChapters ? ALL_CHAPTERS_ID : question.chapter_id,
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
    setTagFilter("");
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

  if (mockMode) {
    return (
      <MockInterviewPanel
        allQuestions={props.questions}
        currentPool={currentList}
        masteryMap={masteryMap}
        chapterTitleById={chapterTitleById}
        onSetMastery={props.onSetMastery}
        onExit={() => setMockMode(false)}
      />
    );
  }

  const hasActiveFilter = ui.favoriteOnly || ui.masteryFilter !== "all" || Boolean(tagFilter);
  const hasAnswerLayers = Boolean(currentQuestion?.key_points?.trim() || currentQuestion?.notes?.trim());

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
            placeholder="搜索全库题干、答案、笔记或 #标签..."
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
                        {(item.tags || []).slice(0, 3).map((tag) => (
                          <em key={tag} className="tag-chip">#{tag}</em>
                        ))}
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
          value={isAllChapters ? ALL_CHAPTERS_ID : currentChapter?.id || ""}
          onChange={(event) => {
            setTagFilter("");
            updateUi({ ...ui, chapterId: event.target.value, questionId: "", answerOpen: false });
          }}
        >
          <option value={ALL_CHAPTERS_ID}>全部章节（全库 {props.questions.length} 题）</option>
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
            className="pill-btn mock-entry-btn"
            onClick={() => setMockMode(true)}
          >
            <ClipboardCheck size={15} /> 模拟面试
          </button>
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

      {availableTags.length > 0 && (
        <div className="tag-filter-row" role="group" aria-label="按标签筛选">
          <span className="tag-filter-label"><Tag size={14} /> 标签</span>
          <button
            type="button"
            className={`pill-btn ${tagFilter === "" ? "active" : ""}`}
            onClick={() => {
              setTagFilter("");
              updateUi({ ...ui, questionId: "", answerOpen: false });
            }}
          >
            全部标签
          </button>
          {availableTags.map((tag) => (
            <button
              type="button"
              key={tag}
              className={`pill-btn ${tagFilter === tag ? "active" : ""}`}
              onClick={() => {
                setTagFilter(tagFilter === tag ? "" : tag);
                updateUi({ ...ui, questionId: "", answerOpen: false });
              }}
            >
              #{tag}
            </button>
          ))}
        </div>
      )}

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
                {isAllChapters ? "全库综合 · " : ""}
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
                {isAllChapters ? (
                  <span className="chapter-pill">{chapterTitleById.get(currentQuestion.chapter_id) || "未分组"}</span>
                ) : (
                  <span>当前题目</span>
                )}
                {currentMastery === "mastered" && <span className="mastery-tag mastered">已掌握</span>}
                {currentMastery === "fuzzy" && <span className="mastery-tag fuzzy">待巩固</span>}
              </div>
              <div className="question-meta-actions">
                {props.onSaveQuestion && (
                  <button
                    type="button"
                    className={`secondary-btn compact-btn ${noteEditorOpen ? "active" : ""}`}
                    title="速记批注"
                    aria-label="速记批注"
                    onClick={openQuickNoteEditor}
                  >
                    <NotebookPen size={16} /> 速记
                  </button>
                )}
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

            {Boolean(currentQuestion.tags?.length) && (
              <div className="tag-row">
                {currentQuestion.tags!.map((tag) => (
                  <span key={tag} className="tag-chip">#{tag}</span>
                ))}
              </div>
            )}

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

            {ui.answerOpen && (
              <div className="layered-answer-stack">
                {currentQuestion.key_points?.trim() && (
                  <div className="answer-layer key-points">
                    <div className="answer-layer-title">⚡ 30 秒必背骨架</div>
                    <AnswerContent markdown={currentQuestion.key_points} />
                  </div>
                )}
                <div className={hasAnswerLayers ? "answer-layer detail" : ""}>
                  {hasAnswerLayers && <div className="answer-layer-title">📖 详细解析</div>}
                  <AnswerContent markdown={currentQuestion.answer} />
                </div>
                {currentQuestion.notes?.trim() && (
                  <div className="answer-layer notes">
                    <div className="answer-layer-title">💡 面试追问 / 个人笔记</div>
                    <AnswerContent markdown={currentQuestion.notes} />
                  </div>
                )}
              </div>
            )}

            {noteEditorOpen && props.onSaveQuestion && (
              <div className="quick-note-editor" role="region" aria-label="速记批注编辑">
                <label className="field-label">
                  30 秒必背骨架
                  <textarea
                    rows={2}
                    value={draftKeyPoints}
                    onChange={(event) => setDraftKeyPoints(event.target.value)}
                    placeholder="浓缩成一句话核心结论或口诀..."
                  />
                </label>
                <label className="field-label">
                  面试追问 / 个人踩坑笔记
                  <textarea
                    rows={3}
                    value={draftNotes}
                    onChange={(event) => setDraftNotes(event.target.value)}
                    placeholder="记下面试官常追问的点或自己的易错点..."
                  />
                </label>
                <label className="field-label">
                  标签（逗号或空格分隔）
                  <input
                    value={draftTags}
                    onChange={(event) => setDraftTags(event.target.value)}
                    placeholder="例如：高频, 面经真题"
                  />
                </label>
                <div className="confirm-actions">
                  <button type="button" className="secondary-btn compact-btn" disabled={savingNote} onClick={() => setNoteEditorOpen(false)}>
                    取消
                  </button>
                  <button type="button" className="primary-btn compact-btn" disabled={savingNote} onClick={saveQuickNote}>
                    {savingNote ? "保存中..." : "保存批注"}
                  </button>
                </div>
              </div>
            )}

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
