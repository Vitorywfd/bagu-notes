import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QuizView } from "./QuizView";
import type { Chapter, Question } from "../types";

function chapter(id: string, title: string): Chapter {
  return {
    id,
    user_id: "user-1",
    title,
    sort_order: 1,
    created_at: "2026-07-07T00:00:00.000Z",
    updated_at: "2026-07-07T00:00:00.000Z",
  };
}

function question(id: string, chapterId: string, title: string, sortOrder: number): Question {
  return {
    id,
    user_id: "user-1",
    chapter_id: chapterId,
    question: title,
    answer: `answer ${title}`,
    sort_order: sortOrder,
    created_at: "2026-07-07T00:00:00.000Z",
    updated_at: "2026-07-07T00:00:00.000Z",
  };
}

describe("QuizView", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    localStorage.clear();
  });

  it("restores the latest cloud progress question instead of stale local position", async () => {
    localStorage.setItem("bagu-notes-ui-v1", JSON.stringify({
      chapterId: "chapter-1",
      questionId: "question-1",
      answerOpen: false,
      favoriteOnly: false,
    }));

    const onRecordView = vi.fn().mockResolvedValue(undefined);

    render(
      <QuizView
        chapters={[chapter("chapter-1", "C语言篇")]}
        questions={[
          question("question-1", "chapter-1", "第一题", 1),
          question("question-2", "chapter-1", "第五题", 5),
        ]}
        favoriteIds={new Set()}
        viewedCount={1}
        resumeQuestionId="question-2"
        loading={false}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
        onRecordView={onRecordView}
        onCurrentQuestionChange={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Q2. 第五题" })).toBeInTheDocument();
    });

    expect(JSON.parse(localStorage.getItem("bagu-notes-ui-v1") || "{}")).toMatchObject({
      chapterId: "chapter-1",
      questionId: "question-2",
    });
    await waitFor(() => expect(onRecordView).toHaveBeenCalledWith("question-2"));
    expect(onRecordView).not.toHaveBeenCalledWith("question-1");
  });

  it("reports the visible question to the app shell", async () => {
    const onCurrentQuestionChange = vi.fn();

    render(
      <QuizView
        chapters={[chapter("chapter-1", "C语言篇")]}
        questions={[question("question-1", "chapter-1", "第一题", 1)]}
        favoriteIds={new Set()}
        viewedCount={0}
        resumeQuestionId=""
        loading={false}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
        onRecordView={vi.fn().mockResolvedValue(undefined)}
        onCurrentQuestionChange={onCurrentQuestionChange}
      />,
    );

    await waitFor(() => expect(onCurrentQuestionChange).toHaveBeenCalledWith("question-1"));
  });

  it("shows questions in their saved sort order", () => {
    render(
      <QuizView
        chapters={[chapter("chapter-1", "C语言篇")]}
        questions={[
          question("question-2", "chapter-1", "第二题", 2),
          question("question-1", "chapter-1", "第一题", 1),
        ]}
        favoriteIds={new Set()}
        viewedCount={0}
        resumeQuestionId=""
        loading={false}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
        onRecordView={vi.fn().mockResolvedValue(undefined)}
        onCurrentQuestionChange={vi.fn()}
      />,
    );

    const directory = screen.getByLabelText("题目目录") as HTMLSelectElement;
    expect(Array.from(directory.options, (option) => option.text)).toEqual(["Q1. 第一题", "Q2. 第二题"]);
  });

  it("keeps favoriteOnly and answerOpen active when resumeQuestionId updates after viewing", async () => {
    const chapters = [chapter("chapter-1", "C语言篇")];
    const questions = [
      question("question-1", "chapter-1", "第一题", 1),
      question("question-2", "chapter-1", "第二题", 2),
    ];

    function QuizHarness() {
      const [resumeQuestionId, setResumeQuestionId] = useState("question-1");
      return (
        <QuizView
          chapters={chapters}
          questions={questions}
          favoriteIds={new Set(["question-2"])}
          viewedCount={1}
          resumeQuestionId={resumeQuestionId}
          loading={false}
          onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
          onRecordView={async (questionId) => {
            setResumeQuestionId(questionId);
          }}
          onCurrentQuestionChange={vi.fn()}
        />
      );
    }

    render(<QuizHarness />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Q1. 第一题" })).toBeInTheDocument();
    });

    const favoriteToggle = screen.getByLabelText("仅看收藏") as HTMLInputElement;
    fireEvent.click(favoriteToggle);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Q1. 第二题" })).toBeInTheDocument();
    });
    expect(favoriteToggle.checked).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Q1. 第二题" }));
    await waitFor(() => {
      expect(screen.getByText("answer 第二题")).toBeInTheDocument();
    });
    expect(favoriteToggle.checked).toBe(true);
  });

  it("supports global keyword search across chapters and jumps to the selected result", async () => {
    const chapters = [chapter("chapter-1", "1. C语言篇"), chapter("chapter-2", "2. 电机控制篇")];
    const questions = [
      question("q-1", "chapter-1", "sizeof 和 strlen 的区别", 1),
      { ...question("q-2", "chapter-2", "FOC 电流环原理", 1), answer: "通过 Clarke/Park 变换实现磁场定向控制" },
    ];

    render(
      <QuizView
        chapters={chapters}
        questions={questions}
        favoriteIds={new Set()}
        viewedCount={0}
        resumeQuestionId=""
        loading={false}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
        onRecordView={vi.fn().mockResolvedValue(undefined)}
        onCurrentQuestionChange={vi.fn()}
      />,
    );

    const searchInput = screen.getByLabelText("搜索题库");
    fireEvent.change(searchInput, { target: { value: "Clarke" } });

    expect(screen.getByText("找到 1 道相关题目")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /FOC 电流环原理/ }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Q1. FOC 电流环原理" })).toBeInTheDocument();
    });
  });

  it("supports mastery grading, mastery filters, quick edit, and keyboard shortcuts", async () => {
    const onSetMastery = vi.fn().mockResolvedValue(undefined);
    const onToggleFavorite = vi.fn().mockResolvedValue(undefined);
    const onEditCurrentQuestion = vi.fn();

    render(
      <QuizView
        chapters={[chapter("chapter-1", "C语言篇")]}
        questions={[
          question("q-1", "chapter-1", "第一题", 1),
          question("q-2", "chapter-1", "第二题", 2),
        ]}
        favoriteIds={new Set()}
        masteryMap={{ "q-1": "mastered", "q-2": "fuzzy" }}
        viewedCount={2}
        resumeQuestionId=""
        loading={false}
        onToggleFavorite={onToggleFavorite}
        onRecordView={vi.fn().mockResolvedValue(undefined)}
        onSetMastery={onSetMastery}
        onCurrentQuestionChange={vi.fn()}
        onEditCurrentQuestion={onEditCurrentQuestion}
      />,
    );

    expect(screen.getByText("已掌握 1 题")).toBeInTheDocument();
    expect(screen.getByText("待巩固 1 题")).toBeInTheDocument();

    // Filter to unmastered -> only q-2 should remain
    fireEvent.click(screen.getByRole("button", { name: "未掌握" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Q1. 第二题" })).toBeInTheDocument();
    });

    // Quick edit shortcut
    fireEvent.click(screen.getByRole("button", { name: "编辑当前题目" }));
    expect(onEditCurrentQuestion).toHaveBeenCalledWith("q-2");

    // Grade as mastered
    fireEvent.click(screen.getByRole("button", { name: "已掌握" }));
    await waitFor(() => {
      expect(onSetMastery).toHaveBeenCalledWith("q-2", "mastered");
    });

    // Space opens answer, F toggles favorite
    fireEvent.keyDown(window, { key: " ", code: "Space" });
    await waitFor(() => {
      expect(screen.getByText("answer 第二题")).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: "f" });
    await waitFor(() => {
      expect(onToggleFavorite).toHaveBeenCalledWith("q-2");
    });
  });
});
