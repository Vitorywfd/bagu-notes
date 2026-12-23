import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps, ComponentType } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ManageView } from "./ManageView";
import type { Chapter, Question } from "../types";

function chapter(id: string, title: string): Chapter {
  return {
    id,
    user_id: "user-1",
    title,
    sort_order: 1,
    created_at: "2026-07-16T00:00:00.000Z",
    updated_at: "2026-07-16T00:00:00.000Z",
  };
}

function question(id: string, chapterId: string, title: string, answer: string): Question {
  return {
    id,
    user_id: "user-1",
    chapter_id: chapterId,
    question: title,
    answer,
    sort_order: 1,
    created_at: "2026-07-16T00:00:00.000Z",
    updated_at: "2026-07-16T00:00:00.000Z",
  };
}

describe("ManageView", () => {
  afterEach(() => cleanup());

  it("edits the current quiz question until the user starts a new question", async () => {
    const ManageViewWithActiveQuestion = ManageView as unknown as ComponentType<
      ComponentProps<typeof ManageView> & { activeQuestionId: string }
    >;
    const chapters = [chapter("chapter-c", "1. C语言篇"), chapter("chapter-rtos", "3. 操作系统篇")];
    const activeQuestion = question("question-5", "chapter-rtos", "第五题", "第五题答案");

    render(
      <ManageViewWithActiveQuestion
        activeQuestionId={activeQuestion.id}
        chapters={chapters}
        questions={[question("question-1", "chapter-c", "第一题", "第一题答案"), activeQuestion]}
        onCreateChapter={vi.fn().mockResolvedValue(undefined)}
        onUpdateChapter={vi.fn().mockResolvedValue(undefined)}
        onDeleteChapter={vi.fn().mockResolvedValue(undefined)}
        onSaveQuestion={vi.fn().mockResolvedValue(undefined)}
        onDeleteQuestion={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "编辑题目" })).toBeInTheDocument();
    });
    expect(screen.getByDisplayValue("第五题")).toBeInTheDocument();
    expect(screen.getByDisplayValue("第五题答案")).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toHaveValue("chapter-rtos");

    fireEvent.click(screen.getByRole("button", { name: "新增题目" }));

    expect(screen.getByRole("heading", { name: "新增题目" })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("输入题目")).toHaveValue("");
    expect(screen.getByPlaceholderText("支持 Markdown 和代码块")).toHaveValue("");
    expect(screen.getByRole("combobox")).toHaveValue("chapter-rtos");
  });

  it("renders drag handles for chapters and current chapter questions", () => {
    const ManageViewWithSorting = ManageView as unknown as ComponentType<
      ComponentProps<typeof ManageView> & {
        activeQuestionId: string;
        onReorderChapters: (activeId: string, overId: string) => Promise<void>;
        onReorderQuestions: (chapterId: string, activeId: string, overId: string) => Promise<void>;
      }
    >;
    const chapterId = "chapter-c";

    render(
      <ManageViewWithSorting
        activeQuestionId=""
        chapters={[
          chapter(chapterId, "1. C语言篇"),
          chapter("chapter-mcu", "2. MCU篇"),
          chapter("chapter-rtos", "3. 操作系统篇"),
        ]}
        questions={[
          question("question-1", chapterId, "第一题", "答案一"),
          question("question-2", chapterId, "第二题", "答案二"),
          question("question-3", chapterId, "第三题", "答案三"),
        ]}
        onCreateChapter={vi.fn().mockResolvedValue(undefined)}
        onUpdateChapter={vi.fn().mockResolvedValue(undefined)}
        onDeleteChapter={vi.fn().mockResolvedValue(undefined)}
        onSaveQuestion={vi.fn().mockResolvedValue(undefined)}
        onDeleteQuestion={vi.fn().mockResolvedValue(undefined)}
        onReorderChapters={vi.fn().mockResolvedValue(undefined)}
        onReorderQuestions={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getAllByLabelText("拖动排序章节")).toHaveLength(3);
    expect(screen.getAllByLabelText("拖动排序题目")).toHaveLength(3);
  });

  it("keeps new chapter input separate while editing an existing chapter and supports cancel", () => {
    const onUpdateChapter = vi.fn().mockResolvedValue(undefined);

    render(
      <ManageView
        activeQuestionId=""
        chapters={[chapter("chapter-c", "1. C语言篇"), chapter("chapter-rtos", "2. RTOS篇")]}
        questions={[]}
        onCreateChapter={vi.fn().mockResolvedValue(undefined)}
        onUpdateChapter={onUpdateChapter}
        onDeleteChapter={vi.fn().mockResolvedValue(undefined)}
        onSaveQuestion={vi.fn().mockResolvedValue(undefined)}
        onDeleteQuestion={vi.fn().mockResolvedValue(undefined)}
        onReorderChapters={vi.fn().mockResolvedValue(undefined)}
        onReorderQuestions={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    const newChapterInput = screen.getByPlaceholderText("新章节名称，例如 C语言篇") as HTMLInputElement;
    fireEvent.change(newChapterInput, { target: { value: "3. 电机控制篇" } });

    fireEvent.click(screen.getByRole("button", { name: "编辑章节 1. C语言篇" }));

    expect(newChapterInput.value).toBe("3. 电机控制篇");
    const editInput = screen.getByLabelText("章节名称 1. C语言篇") as HTMLInputElement;
    fireEvent.change(editInput, { target: { value: "1. C语言进阶" } });
    expect(newChapterInput.value).toBe("3. 电机控制篇");

    fireEvent.click(screen.getByRole("button", { name: "取消编辑" }));
    expect(screen.getByLabelText("章节名称 1. C语言篇")).toHaveAttribute("readonly");
    expect(onUpdateChapter).not.toHaveBeenCalled();
  });

  it("requires confirmation before deleting a chapter or question", async () => {
    const onDeleteChapter = vi.fn().mockResolvedValue(undefined);
    const onDeleteQuestion = vi.fn().mockResolvedValue(undefined);

    render(
      <ManageView
        activeQuestionId=""
        chapters={[chapter("chapter-c", "1. C语言篇")]}
        questions={[question("question-1", "chapter-c", "第一题", "答案一")]}
        onCreateChapter={vi.fn().mockResolvedValue(undefined)}
        onUpdateChapter={vi.fn().mockResolvedValue(undefined)}
        onDeleteChapter={onDeleteChapter}
        onSaveQuestion={vi.fn().mockResolvedValue(undefined)}
        onDeleteQuestion={onDeleteQuestion}
        onReorderChapters={vi.fn().mockResolvedValue(undefined)}
        onReorderQuestions={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "删除章节 1. C语言篇" }));
    expect(onDeleteChapter).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toHaveTextContent("1 道题目");

    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onDeleteChapter).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "删除章节 1. C语言篇" }));
    fireEvent.click(screen.getByRole("button", { name: "确认删除" }));
    await waitFor(() => expect(onDeleteChapter).toHaveBeenCalledWith("chapter-c"));

    fireEvent.click(screen.getByRole("button", { name: "删除题目 第一题" }));
    expect(onDeleteQuestion).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "确认删除" }));
    await waitFor(() => expect(onDeleteQuestion).toHaveBeenCalledWith("question-1"));
  });

  it("shows chapter question counts, filters current chapter questions, and previews Markdown answers", () => {
    render(
      <ManageView
        activeQuestionId=""
        chapters={[chapter("chapter-c", "1. C语言篇")]}
        questions={[
          question("q1", "chapter-c", "volatile 关键字", "**防止优化** `int **p`"),
          question("q2", "chapter-c", "static 关键字", "限定作用域"),
        ]}
        onCreateChapter={vi.fn().mockResolvedValue(undefined)}
        onUpdateChapter={vi.fn().mockResolvedValue(undefined)}
        onDeleteChapter={vi.fn().mockResolvedValue(undefined)}
        onSaveQuestion={vi.fn().mockResolvedValue(undefined)}
        onDeleteQuestion={vi.fn().mockResolvedValue(undefined)}
        onReorderChapters={vi.fn().mockResolvedValue(undefined)}
        onReorderQuestions={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getByText("2 题")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("筛选当前章节题目"), { target: { value: "volatile" } });
    expect(screen.getByRole("button", { name: "Q1. volatile 关键字" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /static 关键字/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Q1. volatile 关键字" }));
    fireEvent.click(screen.getByRole("button", { name: "Markdown 预览" }));
    expect(screen.getByText("防止优化")).toBeInTheDocument();
    expect(screen.getByText("int **p")).toBeInTheDocument();
  });
});
