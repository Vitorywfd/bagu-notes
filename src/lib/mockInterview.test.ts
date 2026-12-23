import { describe, expect, it } from "vitest";
import { pickMockQuestions, summarizeMockSession } from "./mockInterview";
import type { Question } from "../types";

function makeQuestion(id: string, chapterId: string): Question {
  return {
    id,
    user_id: "u1",
    chapter_id: chapterId,
    question: `题目 ${id}`,
    answer: `答案 ${id}`,
    sort_order: 1,
    created_at: "2026-07-01T00:00:00Z",
    updated_at: "2026-07-01T00:00:00Z",
  };
}

describe("mockInterview helpers", () => {
  it("picks unique questions up to pool size without duplicates", () => {
    const pool = [makeQuestion("q1", "c1"), makeQuestion("q2", "c1"), makeQuestion("q3", "c2")];
    const picked = pickMockQuestions(pool, 2, 42);

    expect(picked).toHaveLength(2);
    expect(new Set(picked.map((item) => item.id)).size).toBe(2);
    expect(pickMockQuestions(pool, 10, 42)).toHaveLength(3);
  });

  it("computes score percent, chapter breakdown, and weak question list", () => {
    const questions = [makeQuestion("q1", "c1"), makeQuestion("q2", "c1"), makeQuestion("q3", "c2")];
    const chapterTitles = new Map([
      ["c1", "1. C语言篇"],
      ["c2", "2. 电机控制篇"],
    ]);

    const summary = summarizeMockSession(
      questions,
      { q1: "pass", q2: "partial", q3: "fail" },
      chapterTitles,
    );

    expect(summary.total).toBe(3);
    expect(summary.graded).toBe(3);
    expect(summary.passCount).toBe(1);
    expect(summary.partialCount).toBe(1);
    expect(summary.failCount).toBe(1);
    expect(summary.scorePercent).toBe(50);
    expect(summary.weakQuestions.map((q) => q.id)).toEqual(["q2", "q3"]);
    expect(summary.chapterBreakdown).toHaveLength(2);
  });
});
