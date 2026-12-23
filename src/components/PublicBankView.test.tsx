import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicBankView } from "./PublicBankView";
import type { Chapter, PublicQuestion, Question } from "../types";

const chapters: Chapter[] = [
  {
    id: "c1",
    user_id: "u1",
    title: "1. C语言篇",
    sort_order: 1,
    created_at: "2026-07-01T00:00:00.000Z",
    updated_at: "2026-07-01T00:00:00.000Z",
  },
];

const ownQuestions: Question[] = [
  {
    id: "q1",
    user_id: "u1",
    chapter_id: "c1",
    question: "sizeof 和 strlen 区别",
    answer: "操作符 vs 库函数",
    sort_order: 1,
    created_at: "2026-07-01T00:00:00.000Z",
    updated_at: "2026-07-01T00:00:00.000Z",
  },
];

const publicQuestions: PublicQuestion[] = [
  {
    id: "p1",
    owner_id: "u2",
    source_question_id: "s1",
    chapter_title: "1. C语言篇",
    question: "sizeof 和 strlen 区别",
    answer: "操作符 vs 库函数",
    created_at: "2026-07-10T00:00:00.000Z",
  },
  {
    id: "p2",
    owner_id: "u1",
    source_question_id: "s2",
    chapter_title: "2. 电机控制篇",
    question: "SVPWM 七段式优势",
    answer: "开关损耗低，谐波小",
    created_at: "2026-07-11T00:00:00.000Z",
  },
];

describe("PublicBankView", () => {
  afterEach(() => cleanup());

  it("lazy loads public questions, marks already-added items, and supports search/chapter filtering", async () => {
    const onLoadPublicQuestions = vi.fn().mockResolvedValue(undefined);

    render(
      <PublicBankView
        chapters={chapters}
        questions={ownQuestions}
        publicQuestions={publicQuestions}
        currentUserId="u1"
        loaded={false}
        onLoadPublicQuestions={onLoadPublicQuestions}
        onPublishQuestion={vi.fn().mockResolvedValue(undefined)}
        onAddToMine={vi.fn().mockResolvedValue(undefined)}
        onDeletePublicQuestion={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    await waitFor(() => expect(onLoadPublicQuestions).toHaveBeenCalledTimes(1));
    expect(screen.getByText("已加入")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("搜索公共题库"), { target: { value: "SVPWM" } });
    expect(screen.getByText("SVPWM 七段式优势")).toBeInTheDocument();
    expect(screen.queryByText("sizeof 和 strlen 区别")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "清空公共题库搜索" }));
    fireEvent.change(screen.getByLabelText("按章节筛选公共题库"), { target: { value: "1. C语言篇" } });
    expect(screen.getByText("sizeof 和 strlen 区别")).toBeInTheDocument();
    expect(screen.queryByText("SVPWM 七段式优势")).not.toBeInTheDocument();
  });
});
