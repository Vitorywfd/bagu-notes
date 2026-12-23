import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { User } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Chapter, PublicQuestion, Question } from "../types";

const chaptersUpsertSpy = vi.fn();
const chaptersInsertSpy = vi.fn();
const questionsUpsertSpy = vi.fn();
const publicSelectSpy = vi.fn();
const supabaseRestSpy = vi.fn();

vi.mock("../lib/supabaseRest", () => ({
  supabaseRest: (...args: unknown[]) => supabaseRestSpy(...args),
}));

const seedChapters: Chapter[] = [
  {
    id: "chapter-1",
    user_id: "user-1",
    title: "1. C语言篇",
    sort_order: 1,
    created_at: "2026-07-01T00:00:00.000Z",
    updated_at: "2026-07-01T00:00:00.000Z",
  },
  {
    id: "chapter-2",
    user_id: "user-1",
    title: "2. STM32篇",
    sort_order: 2,
    created_at: "2026-07-02T00:00:00.000Z",
    updated_at: "2026-07-02T00:00:00.000Z",
  },
];

const seedQuestions: Question[] = [
  {
    id: "question-1",
    user_id: "user-1",
    chapter_id: "chapter-1",
    question: "已有题目一",
    answer: "已有答案一",
    sort_order: 1,
    created_at: "2026-07-01T00:00:00.000Z",
    updated_at: "2026-07-01T00:00:00.000Z",
  },
  {
    id: "question-2",
    user_id: "user-1",
    chapter_id: "chapter-1",
    question: "已有题目二",
    answer: "已有答案二",
    sort_order: 2,
    created_at: "2026-07-02T00:00:00.000Z",
    updated_at: "2026-07-02T00:00:00.000Z",
  },
  {
    id: "question-3",
    user_id: "user-1",
    chapter_id: "chapter-1",
    question: "已有题目三",
    answer: "已有答案三",
    sort_order: 3,
    created_at: "2026-07-03T00:00:00.000Z",
    updated_at: "2026-07-03T00:00:00.000Z",
  },
];

const seedPublicQuestions: PublicQuestion[] = [
  {
    id: "pub-1",
    owner_id: "other-user",
    source_question_id: "src-1",
    chapter_title: "1. C语言篇",
    question: "volatile 的作用是什么？",
    answer: "防止编译器优化内存访问。",
    created_at: "2026-07-10T00:00:00.000Z",
  },
  {
    id: "pub-2",
    owner_id: "other-user",
    source_question_id: "src-2",
    chapter_title: "3. 电机控制篇",
    question: "FOC 核心思想是什么？",
    answer: "磁场定向解耦控制。",
    created_at: "2026-07-11T00:00:00.000Z",
  },
];

function createSelectChain(data: unknown[]) {
  const result = Promise.resolve({ data, error: null });
  return {
    order: () => ({
      order: () => result,
      then: result.then.bind(result),
    }),
    eq: () => ({
      eq: () => ({
        maybeSingle: () => Promise.resolve({ data: null, error: null }),
      }),
    }),
    then: result.then.bind(result),
  };
}

vi.mock("../lib/supabase", () => ({
  supabase: {
    from: (table: string) => {
      if (table === "chapters") {
        return {
          select: () => createSelectChain(seedChapters),
          upsert: (...args: unknown[]) => {
            chaptersUpsertSpy(...args);
            return {
              select: () => ({
                single: () => Promise.resolve({ data: seedChapters[0], error: null }),
              }),
            };
          },
          insert: (payload: Record<string, unknown>) => {
            chaptersInsertSpy(payload);
            return {
              select: () => ({
                single: () =>
                  Promise.resolve({
                    data: {
                      id: "chapter-new",
                      created_at: "2026-07-12T00:00:00.000Z",
                      updated_at: "2026-07-12T00:00:00.000Z",
                      ...payload,
                    },
                    error: null,
                  }),
              }),
            };
          },
        };
      }

      if (table === "questions") {
        return {
          select: () => createSelectChain(seedQuestions),
          upsert: (payload: Record<string, unknown>, options: unknown) => {
            questionsUpsertSpy(payload, options);
            return Promise.resolve({ error: null });
          },
        };
      }

      if (table === "public_questions") {
        return {
          select: () => {
            publicSelectSpy();
            return createSelectChain(seedPublicQuestions);
          },
        };
      }

      return {
        select: () => createSelectChain([]),
      };
    },
  },
}));

import { useQuestionBank } from "./useQuestionBank";

const mockUser = { id: "user-1" } as User;

function BankHarness() {
  const bank = useQuestionBank(mockUser);
  return (
    <div>
      <span data-testid="count">{bank.chapters.length}</span>
      <span data-testid="public-count">{bank.publicQuestions.length}</span>
      <span data-testid="mastery">{bank.masteryMap["question-1"] || "unseen"}</span>
      <button onClick={() => void bank.loadPublicQuestions()}>load-public</button>
      <button onClick={() => void bank.addPublicQuestionToMine("pub-1")}>add-existing</button>
      <button onClick={() => void bank.addPublicQuestionToMine("pub-2")}>add-new</button>
      <button onClick={() => void bank.setMastery("question-1", "mastered")}>mark-mastered</button>
      <button onClick={() => void bank.reorderQuestions("chapter-1", "question-1", "question-2")}>reorder-q</button>
    </div>
  );
}

describe("useQuestionBank", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("lazy-loads public_questions only when requested", async () => {
    render(<BankHarness />);

    await waitFor(() => {
      expect(screen.getByTestId("count")).toHaveTextContent("2");
    });
    expect(publicSelectSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId("public-count")).toHaveTextContent("0");

    fireEvent.click(screen.getByRole("button", { name: "load-public" }));
    await waitFor(() => {
      expect(screen.getByTestId("public-count")).toHaveTextContent("2");
    });
    expect(publicSelectSpy).toHaveBeenCalledTimes(1);
  });

  it("reuses an existing chapter without overwriting its sort_order", async () => {
    render(<BankHarness />);

    await waitFor(() => {
      expect(screen.getByTestId("count")).toHaveTextContent("2");
    });

    fireEvent.click(screen.getByRole("button", { name: "load-public" }));
    await waitFor(() => {
      expect(screen.getByTestId("public-count")).toHaveTextContent("2");
    });

    fireEvent.click(screen.getByRole("button", { name: "add-existing" }));

    await waitFor(() => {
      expect(questionsUpsertSpy).toHaveBeenCalledTimes(1);
    });
    expect(chaptersUpsertSpy).not.toHaveBeenCalled();
    expect(chaptersInsertSpy).not.toHaveBeenCalled();
    expect(questionsUpsertSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        chapter_id: "chapter-1",
        question: "volatile 的作用是什么？",
        sort_order: 4,
      }),
      { onConflict: "user_id,chapter_id,question" },
    );
  });

  it("creates a new chapter at the end when no matching chapter exists", async () => {
    render(<BankHarness />);

    await waitFor(() => {
      expect(screen.getByTestId("count")).toHaveTextContent("2");
    });

    fireEvent.click(screen.getByRole("button", { name: "load-public" }));
    await waitFor(() => {
      expect(screen.getByTestId("public-count")).toHaveTextContent("2");
    });

    fireEvent.click(screen.getByRole("button", { name: "add-new" }));

    await waitFor(() => {
      expect(chaptersInsertSpy).toHaveBeenCalledTimes(1);
    });
    expect(chaptersInsertSpy).toHaveBeenCalledWith({
      user_id: "user-1",
      title: "3. 电机控制篇",
      sort_order: 3,
    });
    expect(questionsUpsertSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        chapter_id: "chapter-new",
        question: "FOC 核心思想是什么？",
        sort_order: 1,
      }),
      { onConflict: "user_id,chapter_id,question" },
    );
  });

  it("keeps mastery locally and falls back cleanly when study_progress.mastery column is not migrated yet", async () => {
    supabaseRestSpy
      .mockRejectedValueOnce({ code: "PGRST204", message: "Could not find the 'mastery' column of 'study_progress'" })
      .mockResolvedValueOnce([]);

    render(<BankHarness />);

    await waitFor(() => {
      expect(screen.getByTestId("count")).toHaveTextContent("2");
    });

    fireEvent.click(screen.getByRole("button", { name: "mark-mastered" }));

    await waitFor(() => {
      expect(supabaseRestSpy).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByTestId("mastery")).toHaveTextContent("mastered");
    expect(JSON.parse(localStorage.getItem("bagu-notes-mastery-v1") || "{}")).toEqual({
      "question-1": "mastered",
    });
  });

  it("reorders questions in a single batch upsert containing only changed rows", async () => {
    supabaseRestSpy.mockResolvedValueOnce([]);

    render(<BankHarness />);

    await waitFor(() => {
      expect(screen.getByTestId("count")).toHaveTextContent("2");
    });

    fireEvent.click(screen.getByRole("button", { name: "reorder-q" }));

    await waitFor(() => {
      expect(supabaseRestSpy).toHaveBeenCalledTimes(1);
    });
    const [path, init] = supabaseRestSpy.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/rest/v1/questions?on_conflict=id");
    const payload = JSON.parse(String(init.body)) as Array<{ id: string; sort_order: number }>;
    expect(payload.map((item) => ({ id: item.id, sort_order: item.sort_order }))).toEqual([
      { id: "question-2", sort_order: 1 },
      { id: "question-1", sort_order: 2 },
    ]);
  });
});
