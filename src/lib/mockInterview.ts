import type { Question } from "../types";

export type MockGrade = "pass" | "partial" | "fail";

export type ChapterMockStat = {
  chapterId: string;
  chapterTitle: string;
  total: number;
  pass: number;
  partial: number;
  fail: number;
};

export type MockSessionSummary = {
  total: number;
  graded: number;
  passCount: number;
  partialCount: number;
  failCount: number;
  scorePercent: number;
  chapterBreakdown: ChapterMockStat[];
  weakQuestions: Question[];
};

export function pickMockQuestions(pool: Question[], count: number, seed = Date.now()): Question[] {
  if (!pool.length || count <= 0) return [];
  const copy = [...pool];
  let state = (seed >>> 0) || 1;
  const nextRand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };

  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }

  return copy.slice(0, Math.min(count, copy.length));
}

export function summarizeMockSession(
  questions: Question[],
  results: Record<string, MockGrade>,
  chapterTitleById: Map<string, string>,
): MockSessionSummary {
  let passCount = 0;
  let partialCount = 0;
  let failCount = 0;
  const weakQuestions: Question[] = [];
  const byChapter = new Map<string, ChapterMockStat>();

  for (const question of questions) {
    const grade = results[question.id];
    const chapterTitle = chapterTitleById.get(question.chapter_id) || "未分组";
    let stat = byChapter.get(question.chapter_id);
    if (!stat) {
      stat = {
        chapterId: question.chapter_id,
        chapterTitle,
        total: 0,
        pass: 0,
        partial: 0,
        fail: 0,
      };
      byChapter.set(question.chapter_id, stat);
    }
    stat.total += 1;

    if (grade === "pass") {
      passCount += 1;
      stat.pass += 1;
    } else if (grade === "partial") {
      partialCount += 1;
      stat.partial += 1;
      weakQuestions.push(question);
    } else if (grade === "fail") {
      failCount += 1;
      stat.fail += 1;
      weakQuestions.push(question);
    }
  }

  const graded = passCount + partialCount + failCount;
  const rawScore = passCount * 100 + partialCount * 50;
  const scorePercent = graded > 0 ? Math.round(rawScore / graded) : 0;

  const chapterBreakdown = Array.from(byChapter.values()).sort(
    (a, b) => (b.fail + b.partial) - (a.fail + a.partial) || a.chapterTitle.localeCompare(b.chapterTitle, "zh-CN"),
  );

  return {
    total: questions.length,
    graded,
    passCount,
    partialCount,
    failCount,
    scorePercent,
    chapterBreakdown,
    weakQuestions,
  };
}
