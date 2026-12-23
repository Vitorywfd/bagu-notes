import type { MasteryStatus, Progress, Question } from "../types";

export function mergeProgressItem(progress: Progress[], item: Progress) {
  const exists = progress.some((current) => current.question_id === item.question_id);

  if (!exists) return [...progress, item];

  return progress.map((current) => (current.question_id === item.question_id ? item : current));
}

export function nextProgressItem(progress: Progress[], userId: string, questionId: string, viewedAt: string): Progress {
  const existing = progress.find((item) => item.question_id === questionId);

  const next: Progress = {
    user_id: userId,
    question_id: questionId,
    viewed_count: (existing?.viewed_count || 0) + 1,
    last_viewed_at: viewedAt,
  };

  if (existing?.mastery) {
    next.mastery = existing.mastery;
  }

  return next;
}

export function nextMasteryProgressItem(
  progress: Progress[],
  userId: string,
  questionId: string,
  mastery: MasteryStatus,
  viewedAt: string,
): Progress {
  const existing = progress.find((item) => item.question_id === questionId);

  return {
    user_id: userId,
    question_id: questionId,
    viewed_count: Math.max(1, existing?.viewed_count || 0),
    last_viewed_at: viewedAt,
    mastery,
  };
}

export function buildMasteryMap(
  progress: Progress[],
  localFallback: Record<string, MasteryStatus> = {},
): Record<string, MasteryStatus> {
  const result: Record<string, MasteryStatus> = { ...localFallback };

  for (const item of progress) {
    if (item.mastery === "fuzzy" || item.mastery === "mastered" || item.mastery === "unseen") {
      if (item.mastery !== "unseen" || !(item.question_id in result)) {
        result[item.question_id] = item.mastery;
      }
    }
  }

  return result;
}

export function getLatestProgressQuestionId(progress: Progress[], questions: Question[]) {
  const validQuestionIds = new Set(questions.map((question) => question.id));

  return progress
    .filter((item) => item.viewed_count > 0 && validQuestionIds.has(item.question_id))
    .slice()
    .sort((a, b) => Date.parse(b.last_viewed_at) - Date.parse(a.last_viewed_at))[0]?.question_id || "";
}
