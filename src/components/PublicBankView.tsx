import { Check, Download, Search, Send, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { AnswerContent } from "./AnswerContent";
import { getErrorMessage } from "../lib/errorMessage";
import type { Chapter, PublicQuestion, Question } from "../types";

type Props = {
  chapters: Chapter[];
  questions: Question[];
  publicQuestions: PublicQuestion[];
  currentUserId?: string;
  loading?: boolean;
  loaded?: boolean;
  onLoadPublicQuestions?: () => Promise<void>;
  onPublishQuestion: (questionId: string) => Promise<void>;
  onAddToMine: (publicQuestionId: string) => Promise<void>;
  onDeletePublicQuestion: (publicQuestionId: string) => Promise<void>;
};

const PAGE_SIZE = 20;

export function PublicBankView(props: Props) {
  const [selectedQuestionId, setSelectedQuestionId] = useState("");
  const [openQuestionId, setOpenQuestionId] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [chapterFilter, setChapterFilter] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [busyKey, setBusyKey] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!props.loaded && props.onLoadPublicQuestions) {
      void props.onLoadPublicQuestions();
    }
  }, [props.loaded, props.onLoadPublicQuestions]);

  const ownPublicIds = useMemo(() => {
    return new Set(props.publicQuestions.filter((item) => item.owner_id === props.currentUserId).map((item) => item.id));
  }, [props.currentUserId, props.publicQuestions]);

  const chapterById = useMemo(() => {
    return new Map(props.chapters.map((chapter) => [chapter.id, chapter.title]));
  }, [props.chapters]);

  const ownQuestionKeys = useMemo(() => {
    return new Set(
      props.questions.map((question) => `${chapterById.get(question.chapter_id) || ""}::${question.question.trim()}`),
    );
  }, [chapterById, props.questions]);

  const publishOptions = useMemo(() => {
    return props.questions.map((question) => ({
      id: question.id,
      label: `${chapterById.get(question.chapter_id) || "未分组"} / ${question.question}`,
    }));
  }, [chapterById, props.questions]);

  const publicChapterTitles = useMemo(() => {
    return Array.from(new Set(props.publicQuestions.map((item) => item.chapter_title))).sort((a, b) =>
      a.localeCompare(b, "zh-CN"),
    );
  }, [props.publicQuestions]);

  const filteredPublicQuestions = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase();
    return props.publicQuestions.filter((item) => {
      if (chapterFilter && item.chapter_title !== chapterFilter) return false;
      if (!keyword) return true;
      return (
        item.question.toLowerCase().includes(keyword) ||
        item.answer.toLowerCase().includes(keyword) ||
        item.chapter_title.toLowerCase().includes(keyword)
      );
    });
  }, [chapterFilter, props.publicQuestions, searchQuery]);

  const visibleItems = filteredPublicQuestions.slice(0, visibleCount);
  const hasMore = visibleCount < filteredPublicQuestions.length;

  async function run(key: string, action: () => Promise<void>, ok: string) {
    if (busyKey) return;
    try {
      setBusyKey(key);
      setMessage("");
      await action();
      setMessage(ok);
    } catch (error) {
      setMessage(getErrorMessage(error));
    } finally {
      setBusyKey("");
    }
  }

  return (
    <section className="public-stack">
      <div className="panel">
        <h2>发布到公共题库</h2>
        <p className="muted">选择你个人题库里的一道题，发布后其他账号也能复制使用。</p>
        <div className="input-row public-publish-row">
          <select value={selectedQuestionId} onChange={(event) => setSelectedQuestionId(event.target.value)}>
            <option value="">选择要发布的题目</option>
            {publishOptions.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}
          </select>
          <button
            type="button"
            className="primary-btn"
            disabled={!selectedQuestionId || Boolean(busyKey)}
            onClick={() => run("publish", () => props.onPublishQuestion(selectedQuestionId), "已发布到公共题库")}
          >
            <Send size={17} /> {busyKey === "publish" ? "发布中..." : "发布"}
          </button>
        </div>
      </div>

      <div className="panel">
        <div className="inline-row">
          <h2>公共题库</h2>
          <span className="muted">共 {filteredPublicQuestions.length} 题</span>
        </div>

        <div className="public-filters">
          <div className="search-input-wrap">
            <Search size={16} className="search-icon" aria-hidden="true" />
            <input
              type="search"
              aria-label="搜索公共题库"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              placeholder="搜索公共题目、答案或章节..."
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear-btn"
                aria-label="清空公共题库搜索"
                onClick={() => setSearchQuery("")}
              >
                <X size={15} />
              </button>
            )}
          </div>
          <select
            aria-label="按章节筛选公共题库"
            value={chapterFilter}
            onChange={(event) => {
              setChapterFilter(event.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
          >
            <option value="">全部章节</option>
            {publicChapterTitles.map((title) => (
              <option key={title} value={title}>{title}</option>
            ))}
          </select>
        </div>

        {props.loading ? (
          <p className="muted">公共题库加载中...</p>
        ) : (
          <div className="public-list">
            {visibleItems.map((item) => {
              const isOpen = openQuestionId === item.id;
              const isMine = ownPublicIds.has(item.id);
              const alreadyAdded = ownQuestionKeys.has(`${item.chapter_title}::${item.question.trim()}`);
              const addKey = `add:${item.id}`;
              const delKey = `del:${item.id}`;

              return (
                <article className="public-question" key={item.id}>
                  <button type="button" className="public-question-title" onClick={() => setOpenQuestionId(isOpen ? "" : item.id)}>
                    <span className="public-question-meta">
                      <span>{item.chapter_title}</span>
                      {alreadyAdded && <em className="mastery-tag mastered">已加入</em>}
                    </span>
                    <strong>{item.question}</strong>
                  </button>
                  {isOpen && <AnswerContent markdown={item.answer} />}
                  <div className="public-actions">
                    <button
                      type="button"
                      className="secondary-btn"
                      disabled={Boolean(busyKey)}
                      onClick={() => run(addKey, () => props.onAddToMine(item.id), alreadyAdded ? "已更新到个人题库" : "已加入个人题库")}
                    >
                      {alreadyAdded ? <Check size={17} /> : <Download size={17} />}
                      {busyKey === addKey ? "处理中..." : alreadyAdded ? "重新同步到我的题库" : "加入我的题库"}
                    </button>
                    {isMine && (
                      <button
                        type="button"
                        className="icon-btn danger"
                        title="删除我的公共题"
                        aria-label={`删除公共题 ${item.question}`}
                        disabled={Boolean(busyKey)}
                        onClick={() => run(delKey, () => props.onDeletePublicQuestion(item.id), "公共题已删除")}
                      >
                        <Trash2 size={17} />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
            {!visibleItems.length && (
              <p className="muted">
                {props.publicQuestions.length ? "没有匹配的公共题目，试试其他关键词或章节。" : "公共题库还没有题目。你可以先发布一道自己的题。"}
              </p>
            )}
            {hasMore && (
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
              >
                加载更多（剩余 {filteredPublicQuestions.length - visibleCount} 题）
              </button>
            )}
          </div>
        )}
      </div>
      {message && <p className="toast-inline">{message}</p>}
    </section>
  );
}
