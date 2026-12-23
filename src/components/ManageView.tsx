import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Eye, GripVertical, PenLine, Plus, Search, Trash2, X } from "lucide-react";
import { AnswerContent } from "./AnswerContent";
import { getErrorMessage } from "../lib/errorMessage";
import { formatTagsInput, normalizeTags } from "../lib/tags";
import type { Chapter, Question } from "../types";

type Props = {
  chapters: Chapter[];
  questions: Question[];
  activeQuestionId: string;
  onCreateChapter: (title: string) => Promise<void>;
  onUpdateChapter: (chapterId: string, title: string) => Promise<void>;
  onDeleteChapter: (chapterId: string) => Promise<void>;
  onSaveQuestion: (input: {
    id?: string;
    chapter_id: string;
    question: string;
    answer: string;
    key_points?: string;
    notes?: string;
    tags?: string[];
  }) => Promise<void>;
  onDeleteQuestion: (questionId: string) => Promise<void>;
  onReorderChapters: (activeId: string, overId: string) => Promise<void>;
  onReorderQuestions: (chapterId: string, activeId: string, overId: string) => Promise<void>;
};

type PendingDelete =
  | { type: "chapter"; id: string; title: string; questionCount: number }
  | { type: "question"; id: string; title: string };

const emptyForm = { id: "", chapter_id: "", question: "", answer: "", key_points: "", notes: "", tagsInput: "" };

function SortableRow({
  id,
  label,
  disabled,
  className,
  children,
}: {
  id: string;
  label: string;
  disabled: boolean;
  className: string;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div ref={setNodeRef} style={style} className={`${className} sortable-row${isDragging ? " is-dragging" : ""}`}>
      <button
        type="button"
        className="drag-handle"
        aria-label={label}
        title={label}
        disabled={disabled}
        {...attributes}
        {...listeners}
      >
        <GripVertical size={18} />
      </button>
      {children}
    </div>
  );
}

export function ManageView(props: Props) {
  const [newChapterTitle, setNewChapterTitle] = useState("");
  const [editingChapter, setEditingChapter] = useState("");
  const [editingChapterTitle, setEditingChapterTitle] = useState("");
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [previewAnswer, setPreviewAnswer] = useState(false);
  const [questionFilter, setQuestionFilter] = useState("");
  const [creatingQuestion, setCreatingQuestion] = useState(false);
  const [syncedActiveQuestionId, setSyncedActiveQuestionId] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const formPanelRef = useRef<HTMLDivElement | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const chapterQuestionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const question of props.questions) {
      counts.set(question.chapter_id, (counts.get(question.chapter_id) || 0) + 1);
    }
    return counts;
  }, [props.questions]);

  const activeQuestion = useMemo(() => {
    return props.questions.find((question) => question.id === props.activeQuestionId);
  }, [props.activeQuestionId, props.questions]);
  const currentChapterId = form.chapter_id || activeQuestion?.chapter_id || props.chapters[0]?.id || "";
  const questionList = useMemo(() => {
    return props.questions
      .filter((question) => question.chapter_id === currentChapterId)
      .sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
  }, [currentChapterId, props.questions]);

  const filteredQuestionList = useMemo(() => {
    const keyword = questionFilter.trim().toLowerCase();
    if (!keyword) return questionList;
    return questionList.filter(
      (question) =>
        question.question.toLowerCase().includes(keyword) ||
        question.answer.toLowerCase().includes(keyword) ||
        (question.key_points || "").toLowerCase().includes(keyword) ||
        (question.notes || "").toLowerCase().includes(keyword) ||
        (question.tags || []).some((tag) => tag.toLowerCase().includes(keyword)),
    );
  }, [questionFilter, questionList]);
  const isFilteringQuestions = Boolean(questionFilter.trim());

  useEffect(() => {
    if (!activeQuestion || creatingQuestion || syncedActiveQuestionId === activeQuestion.id) return;

    setForm({
      id: activeQuestion.id,
      chapter_id: activeQuestion.chapter_id,
      question: activeQuestion.question,
      answer: activeQuestion.answer,
      key_points: activeQuestion.key_points || "",
      notes: activeQuestion.notes || "",
      tagsInput: formatTagsInput(activeQuestion.tags),
    });
    setSyncedActiveQuestionId(activeQuestion.id);
  }, [activeQuestion, creatingQuestion, syncedActiveQuestionId]);

  useEffect(() => {
    if (!pendingDelete) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        setPendingDelete(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, pendingDelete]);

  async function run(action: () => Promise<void>, ok: string) {
    if (busy) return;

    try {
      setBusy(ok);
      setMessage("");
      await action();
      setMessage(ok);
    } catch (error) {
      setMessage(getErrorMessage(error));
    } finally {
      setBusy("");
    }
  }

  function editQuestion(question: Question) {
    setCreatingQuestion(false);
    setPreviewAnswer(false);
    setSyncedActiveQuestionId(props.activeQuestionId);
    setForm({
      id: question.id,
      chapter_id: question.chapter_id,
      question: question.question,
      answer: question.answer,
      key_points: question.key_points || "",
      notes: question.notes || "",
      tagsInput: formatTagsInput(question.tags),
    });
    formPanelRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }

  function startCreatingQuestion() {
    setCreatingQuestion(true);
    setPreviewAnswer(false);
    setSyncedActiveQuestionId(props.activeQuestionId);
    setForm({ ...emptyForm, chapter_id: currentChapterId });
  }

  function cancelEditingChapter() {
    setEditingChapter("");
    setEditingChapterTitle("");
  }

  function requestDeleteChapter(chapter: Chapter) {
    const questionCount = props.questions.filter((item) => item.chapter_id === chapter.id).length;
    setPendingDelete({
      type: "chapter",
      id: chapter.id,
      title: chapter.title,
      questionCount,
    });
  }

  function requestDeleteQuestion(question: Question) {
    setPendingDelete({
      type: "question",
      id: question.id,
      title: question.question,
    });
  }

  function confirmDelete() {
    if (!pendingDelete) return;
    const target = pendingDelete;

    if (target.type === "chapter") {
      void run(async () => {
        await props.onDeleteChapter(target.id);
        if (editingChapter === target.id) {
          cancelEditingChapter();
        }
        if (form.chapter_id === target.id) {
          setForm(emptyForm);
          setCreatingQuestion(false);
        }
        setPendingDelete(null);
      }, "章节已删除");
      return;
    }

    void run(async () => {
      await props.onDeleteQuestion(target.id);
      if (form.id === target.id) {
        setForm({ ...emptyForm, chapter_id: currentChapterId });
        setCreatingQuestion(true);
      }
      setPendingDelete(null);
    }, "题目已删除");
  }

  function handleChapterDragEnd(event: DragEndEvent) {
    if (busy || !event.over || event.active.id === event.over.id) return;
    void run(() => props.onReorderChapters(String(event.active.id), String(event.over?.id)), "章节顺序已保存");
  }

  function handleQuestionDragEnd(event: DragEndEvent) {
    if (busy || !event.over || event.active.id === event.over.id || !currentChapterId) return;
    void run(
      () => props.onReorderQuestions(currentChapterId, String(event.active.id), String(event.over?.id)),
      "题目顺序已保存",
    );
  }

  return (
    <section className="manage-stack">
      <div className="panel">
        <h2>章节管理</h2>
        <div className="input-row">
          <input
            value={newChapterTitle}
            onChange={(event) => setNewChapterTitle(event.target.value)}
            placeholder="新章节名称，例如 C语言篇"
          />
          <button
            className="primary-btn"
            disabled={busy === "章节已创建" || !newChapterTitle.trim()}
            onClick={() => run(async () => {
              await props.onCreateChapter(newChapterTitle);
              setNewChapterTitle("");
            }, "章节已创建")}
          >
            <Plus size={18} /> {busy === "章节已创建" ? "新增中" : "新增"}
          </button>
        </div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleChapterDragEnd}>
          <SortableContext items={props.chapters.map((chapter) => chapter.id)} strategy={verticalListSortingStrategy}>
            <div className="list-stack">
              {props.chapters.map((chapter) => (
                <SortableRow key={chapter.id} id={chapter.id} label="拖动排序章节" disabled={Boolean(busy)} className="list-item">
                  <input
                    aria-label={`章节名称 ${chapter.title}`}
                    value={editingChapter === chapter.id ? editingChapterTitle : chapter.title}
                    readOnly={editingChapter !== chapter.id}
                    onChange={(event) => setEditingChapterTitle(event.target.value)}
                  />
                  <span className="chapter-count-badge">{chapterQuestionCounts.get(chapter.id) || 0} 题</span>
                  {editingChapter === chapter.id ? (
                    <>
                      <button
                        className="secondary-btn"
                        disabled={busy === "章节已更新" || !editingChapterTitle.trim()}
                        onClick={() => run(async () => {
                          await props.onUpdateChapter(chapter.id, editingChapterTitle);
                          cancelEditingChapter();
                        }, "章节已更新")}
                      >
                        {busy === "章节已更新" ? "保存中" : "保存"}
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        title="取消编辑"
                        aria-label="取消编辑"
                        disabled={Boolean(busy)}
                        onClick={cancelEditingChapter}
                      >
                        <X size={17} />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="icon-btn"
                      title="编辑章节"
                      aria-label={`编辑章节 ${chapter.title}`}
                      onClick={() => {
                        setEditingChapter(chapter.id);
                        setEditingChapterTitle(chapter.title);
                      }}
                    >
                      <PenLine size={17} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn danger"
                    title="删除章节"
                    aria-label={`删除章节 ${chapter.title}`}
                    disabled={Boolean(busy)}
                    onClick={() => requestDeleteChapter(chapter)}
                  >
                    <Trash2 size={17} />
                  </button>
                </SortableRow>
              ))}
            </div>
          </SortableContext>
        </DndContext>
      </div>

      <div className="panel" ref={formPanelRef}>
        <h2>{form.id ? "编辑题目" : "新增题目"}</h2>
        <label className="field-label">
          所属章节
          <select value={currentChapterId} onChange={(event) => setForm({ ...form, chapter_id: event.target.value })}>
            {props.chapters.map((chapter) => <option value={chapter.id} key={chapter.id}>{chapter.title}</option>)}
          </select>
        </label>
        <label className="field-label">
          题干
          <textarea value={form.question} onChange={(event) => setForm({ ...form, question: event.target.value })} rows={3} placeholder="输入题目" />
        </label>
        <label className="field-label">
          标签（可选，逗号或空格分隔）
          <input
            value={form.tagsInput}
            onChange={(event) => setForm({ ...form, tagsInput: event.target.value })}
            placeholder="例如：高频, 面经真题, DMA"
          />
        </label>
        <label className="field-label">
          30 秒必背骨架（可选）
          <textarea
            value={form.key_points}
            onChange={(event) => setForm({ ...form, key_points: event.target.value })}
            rows={2}
            placeholder="一句话核心结论或答题提纲，展开答案时置顶高亮"
          />
        </label>
        <div className="field-label">
          <div className="inline-row">
            <span>答案</span>
            <button
              type="button"
              className={`pill-btn ${previewAnswer ? "active" : ""}`}
              onClick={() => setPreviewAnswer((value) => !value)}
            >
              <Eye size={14} /> {previewAnswer ? "返回编辑" : "Markdown 预览"}
            </button>
          </div>
          {previewAnswer ? (
            <div className="layered-answer-stack">
              {form.key_points.trim() && (
                <div className="answer-layer key-points">
                  <div className="answer-layer-title">⚡ 30 秒必背骨架</div>
                  <AnswerContent markdown={form.key_points} />
                </div>
              )}
              {form.answer.trim() ? (
                <AnswerContent markdown={form.answer} />
              ) : (
                <p className="muted">还没有输入答案内容。</p>
              )}
              {form.notes.trim() && (
                <div className="answer-layer notes">
                  <div className="answer-layer-title">💡 面试追问 / 个人踩坑笔记</div>
                  <AnswerContent markdown={form.notes} />
                </div>
              )}
            </div>
          ) : (
            <textarea
              aria-label="答案"
              value={form.answer}
              onChange={(event) => setForm({ ...form, answer: event.target.value })}
              rows={8}
              placeholder="支持 Markdown 和代码块"
            />
          )}
        </div>
        <label className="field-label">
          面试官追问 / 个人踩坑笔记（可选）
          <textarea
            value={form.notes}
            onChange={(event) => setForm({ ...form, notes: event.target.value })}
            rows={3}
            placeholder="记录常见追问、易错点或自己的记忆口诀（仅自己可见）"
          />
        </label>
        <div className="quiz-actions">
          <button className="primary-btn" disabled={busy === "题目已保存" || !currentChapterId || !form.question.trim() || !form.answer.trim()} onClick={() => run(async () => {
            await props.onSaveQuestion({
              id: form.id || undefined,
              chapter_id: currentChapterId,
              question: form.question,
              answer: form.answer,
              key_points: form.key_points,
              notes: form.notes,
              tags: normalizeTags(form.tagsInput),
            });
            if (!form.id) {
              setForm({ ...emptyForm, chapter_id: currentChapterId });
              setPreviewAnswer(false);
            }
          }, "题目已保存")}>{busy === "题目已保存" ? "保存中" : "保存题目"}</button>
          <button className="secondary-btn" onClick={startCreatingQuestion}>新增题目</button>
        </div>
        {message && <p className="toast-inline compact">{message}</p>}
      </div>

      <div className="panel">
        <div className="inline-row">
          <h2>当前章节题目</h2>
          <span className="muted">共 {questionList.length} 题</span>
        </div>
        <div className="search-input-wrap manage-question-search">
          <Search size={16} className="search-icon" aria-hidden="true" />
          <input
            type="search"
            aria-label="筛选当前章节题目"
            value={questionFilter}
            onChange={(event) => setQuestionFilter(event.target.value)}
            placeholder="搜索当前章节题干或答案..."
          />
          {questionFilter && (
            <button
              type="button"
              className="search-clear-btn"
              aria-label="清空题目筛选"
              onClick={() => setQuestionFilter("")}
            >
              <X size={15} />
            </button>
          )}
        </div>
        {isFilteringQuestions && (
          <p className="muted">筛选模式下暂停拖动排序，清空搜索框即可恢复排序。</p>
        )}
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleQuestionDragEnd}>
          <SortableContext items={filteredQuestionList.map((question) => question.id)} strategy={verticalListSortingStrategy}>
            <div className="list-stack">
              {filteredQuestionList.map((question, index) => (
                <SortableRow
                  key={question.id}
                  id={question.id}
                  label="拖动排序题目"
                  disabled={Boolean(busy) || isFilteringQuestions}
                  className="question-row"
                >
                  <button className="question-edit-btn" onClick={() => editQuestion(question)}>
                    <span>Q{index + 1}. {question.question}</span>
                    {Boolean(question.tags?.length) && (
                      <span className="tag-row inline-tags">
                        {question.tags!.map((tag) => (
                          <em key={tag} className="tag-chip">#{tag}</em>
                        ))}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger"
                    title="删除题目"
                    aria-label={`删除题目 ${question.question}`}
                    disabled={Boolean(busy)}
                    onClick={() => requestDeleteQuestion(question)}
                  >
                    <Trash2 size={17} />
                  </button>
                </SortableRow>
              ))}
              {!filteredQuestionList.length && (
                <p className="muted">{questionList.length ? "没有匹配的题目。" : "这个章节还没有题目。"}</p>
              )}
            </div>
          </SortableContext>
        </DndContext>
      </div>

      {pendingDelete && (
        <div
          className="confirm-backdrop"
          onClick={() => {
            if (!busy) setPendingDelete(null);
          }}
        >
          <div
            className="confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-delete-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 id="confirm-delete-title">
              {pendingDelete.type === "chapter" ? "确认删除章节？" : "确认删除题目？"}
            </h3>
            <p className="muted">
              {pendingDelete.type === "chapter"
                ? pendingDelete.questionCount > 0
                  ? `确定要删除章节「${pendingDelete.title}」吗？这将同时永久删除该章节下的 ${pendingDelete.questionCount} 道题目及相关收藏和刷题进度，且无法恢复。`
                  : `确定要删除空章节「${pendingDelete.title}」吗？删除后无法恢复。`
                : `确定要删除题目「${pendingDelete.title}」吗？删除后将同时清除该题的收藏和刷题进度，且无法恢复。`}
            </p>
            <div className="confirm-actions">
              <button
                type="button"
                className="secondary-btn"
                disabled={Boolean(busy)}
                onClick={() => setPendingDelete(null)}
              >
                取消
              </button>
              <button
                type="button"
                className="danger-btn"
                disabled={Boolean(busy)}
                onClick={confirmDelete}
              >
                {busy ? "删除中..." : "确认删除"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
