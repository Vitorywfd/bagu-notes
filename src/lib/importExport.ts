import { normalizeTags } from "./tags";
import type { Chapter, MasteryStatus, PortableChapter, PortableQuestion, PortableQuestionBank, Progress, Question } from "../types";

function asString(value: unknown, message: string) {
  if (typeof value !== "string" || !value.trim()) throw new Error(message);
  return value.trim();
}

function asOptionalString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function asNumber(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asOptionalMastery(value: unknown): MasteryStatus | undefined {
  if (value === "unseen" || value === "fuzzy" || value === "mastered") {
    return value;
  }
  return undefined;
}

export type ExportExtras = {
  favoriteIds?: Set<string>;
  progress?: Progress[];
  masteryMap?: Record<string, MasteryStatus>;
};

export function exportQuestionBank(chapters: Chapter[], questions: Question[], extras?: ExportExtras) {
  const titleById = new Map(chapters.map((chapter) => [chapter.id, chapter.title]));
  const progressById = new Map((extras?.progress || []).map((item) => [item.question_id, item]));
  let hasV2Fields = Boolean(extras);

  const portableQuestions: PortableQuestion[] = questions
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((item) => {
      const entry: PortableQuestion = {
        chapterTitle: titleById.get(item.chapter_id) || "未分组",
        question: item.question,
        answer: item.answer,
        sort_order: item.sort_order,
      };

      const keyPoints = asOptionalString(item.key_points);
      if (keyPoints) {
        entry.key_points = keyPoints;
        hasV2Fields = true;
      }

      const notes = asOptionalString(item.notes);
      if (notes) {
        entry.notes = notes;
        hasV2Fields = true;
      }

      const tags = normalizeTags(item.tags);
      if (tags.length) {
        entry.tags = tags;
        hasV2Fields = true;
      }

      if (extras?.favoriteIds?.has(item.id)) {
        entry.favorited = true;
      }

      const prog = progressById.get(item.id);
      const mastery = extras?.masteryMap?.[item.id] || prog?.mastery;
      if (mastery && mastery !== "unseen") {
        entry.mastery = mastery;
      }

      if (prog && prog.viewed_count > 0) {
        entry.viewed_count = prog.viewed_count;
      }

      return entry;
    });

  const payload: PortableQuestionBank = {
    version: hasV2Fields ? 2 : 1,
    exportedAt: new Date().toISOString(),
    chapters: chapters
      .slice()
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((chapter) => ({
        title: chapter.title,
        sort_order: chapter.sort_order,
      })),
    questions: portableQuestions,
  };

  return JSON.stringify(payload, null, 2);
}

export function parseQuestionBankImport(raw: string): PortableQuestionBank {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("导入内容不是合法 JSON");
  }

  if (!value || typeof value !== "object") throw new Error("导入内容必须是对象");
  const payload = value as Record<string, unknown>;
  if (payload.version !== 1 && payload.version !== 2) {
    throw new Error("仅支持 version 为 1 或 2 的题库文件");
  }
  if (!Array.isArray(payload.chapters)) throw new Error("缺少 chapters 数组");
  if (!Array.isArray(payload.questions)) throw new Error("缺少 questions 数组");

  const chapters: PortableChapter[] = payload.chapters.map((chapter, index) => {
    const item = chapter as Record<string, unknown>;
    return {
      title: asString(item.title, `第 ${index + 1} 个章节缺少 title`),
      sort_order: asNumber(item.sort_order, index + 1),
    };
  });

  const questions: PortableQuestion[] = payload.questions.map((question, index) => {
    const item = question as Record<string, unknown>;
    const entry: PortableQuestion = {
      chapterTitle: asString(item.chapterTitle, `第 ${index + 1} 道题缺少 chapterTitle`),
      question: asString(item.question, `第 ${index + 1} 道题缺少 question`),
      answer: asString(item.answer, `第 ${index + 1} 道题缺少 answer`),
      sort_order: asNumber(item.sort_order, index + 1),
    };

    const keyPoints = asOptionalString(item.key_points);
    if (keyPoints) entry.key_points = keyPoints;

    const notes = asOptionalString(item.notes);
    if (notes) entry.notes = notes;

    const tags = normalizeTags(Array.isArray(item.tags) ? (item.tags as string[]) : typeof item.tags === "string" ? item.tags : undefined);
    if (tags.length) entry.tags = tags;

    if (item.favorited === true) entry.favorited = true;

    const mastery = asOptionalMastery(item.mastery);
    if (mastery && mastery !== "unseen") entry.mastery = mastery;

    if (typeof item.viewed_count === "number" && Number.isFinite(item.viewed_count) && item.viewed_count > 0) {
      entry.viewed_count = Math.floor(item.viewed_count);
    }

    return entry;
  });

  return {
    version: payload.version === 2 ? 2 : 1,
    exportedAt: typeof payload.exportedAt === "string" ? payload.exportedAt : new Date().toISOString(),
    chapters,
    questions,
  };
}

function extractQuestionMetaAndAnswer(rawLines: string[]) {
  const answerLines: string[] = [];
  const keyPointLines: string[] = [];
  const noteLines: string[] = [];
  const tagItems: string[] = [];
  let inCodeFence = false;

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) {
      inCodeFence = !inCodeFence;
      answerLines.push(line);
      continue;
    }

    if (!inCodeFence) {
      const tagMatch = trimmed.match(/^(?:标签|Tags?)\s*[:：]\s*(.+)$/i);
      if (tagMatch) {
        tagItems.push(...normalizeTags(tagMatch[1]));
        continue;
      }

      const keyMatch = trimmed.match(/^(?:>\s*)?(?:\*\*)?(?:30\s*秒)?(?:必背)?(?:骨架|核心结论|核心)(?:\*\*)?\s*[:：]\s*(.+)$/);
      if (keyMatch) {
        keyPointLines.push(keyMatch[1].trim());
        continue;
      }

      const noteMatch = trimmed.match(/^(?:>\s*)?(?:\*\*)?(?:个人笔记|踩坑笔记|面试追问|追问|笔记)(?:\*\*)?\s*[:：]\s*(.+)$/);
      if (noteMatch) {
        noteLines.push(noteMatch[1].trim());
        continue;
      }
    }

    answerLines.push(line);
  }

  return {
    answer: answerLines.join("\n").trim(),
    key_points: keyPointLines.join("\n").trim() || undefined,
    notes: noteLines.join("\n").trim() || undefined,
    tags: normalizeTags(tagItems),
  };
}

export function parseMarkdownQuestionBank(
  markdown: string,
  defaultChapterTitle = "Markdown 导入",
): PortableQuestionBank {
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  const chapterOrder: string[] = [];
  const chapterQuestionCount = new Map<string, number>();
  const questions: PortableQuestion[] = [];

  let docTitle = "";
  let currentChapter = "";
  let currentQuestionTitle = "";
  let currentBodyLines: string[] = [];
  let inCodeFence = false;

  const ensureChapter = (title: string) => {
    const clean = title.trim() || defaultChapterTitle;
    if (!chapterQuestionCount.has(clean)) {
      chapterQuestionCount.set(clean, 0);
      chapterOrder.push(clean);
    }
    return clean;
  };

  const flushQuestion = () => {
    if (!currentQuestionTitle) return;
    const extracted = extractQuestionMetaAndAnswer(currentBodyLines);
    const answer = extracted.answer || extracted.key_points || "";
    if (answer) {
      const chapterTitle = ensureChapter(currentChapter || docTitle || defaultChapterTitle);
      const nextSort = (chapterQuestionCount.get(chapterTitle) || 0) + 1;
      chapterQuestionCount.set(chapterTitle, nextSort);

      const entry: PortableQuestion = {
        chapterTitle,
        question: currentQuestionTitle.trim(),
        answer,
        sort_order: nextSort,
      };
      if (extracted.key_points) entry.key_points = extracted.key_points;
      if (extracted.notes) entry.notes = extracted.notes;
      if (extracted.tags.length) entry.tags = extracted.tags;
      questions.push(entry);
    }
    currentQuestionTitle = "";
    currentBodyLines = [];
  };

  let hasH3 = false;
  {
    let fence = false;
    for (const line of lines) {
      if (line.trim().startsWith("```")) {
        fence = !fence;
        continue;
      }
      if (!fence && /^###\s+.+/.test(line.trim())) {
        hasH3 = true;
        break;
      }
    }
  }

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) {
      inCodeFence = !inCodeFence;
      if (currentQuestionTitle) currentBodyLines.push(line);
      continue;
    }

    if (!inCodeFence) {
      const h1Match = trimmed.match(/^#\s+(.+)$/);
      if (h1Match && !currentChapter && !currentQuestionTitle) {
        docTitle = h1Match[1].trim();
        continue;
      }

      const h2Match = trimmed.match(/^##\s+(.+)$/);
      if (h2Match) {
        flushQuestion();
        currentChapter = ensureChapter(h2Match[1]);
        continue;
      }

      if (hasH3) {
        const h3Match = trimmed.match(/^###\s+(.+)$/);
        if (h3Match) {
          flushQuestion();
          currentQuestionTitle = h3Match[1].trim();
          continue;
        }
      } else {
        const qaQuestionMatch = trimmed.match(/^(?:\*\*)?(?:Q\d*|问)\s*[:：](?:\*\*)?\s*(.+)$/i);
        if (qaQuestionMatch) {
          flushQuestion();
          currentQuestionTitle = qaQuestionMatch[1].trim();
          continue;
        }
        const qaAnswerMatch = trimmed.match(/^(?:\*\*)?(?:A|答)\s*[:：](?:\*\*)?\s*(.*)$/i);
        if (qaAnswerMatch && currentQuestionTitle) {
          if (qaAnswerMatch[1].trim()) currentBodyLines.push(qaAnswerMatch[1].trim());
          continue;
        }
      }
    }

    if (currentQuestionTitle) {
      currentBodyLines.push(line);
    }
  }

  flushQuestion();

  if (!questions.length) {
    throw new Error("未在 Markdown 中识别到题目，请使用“## 章节 + ### 题目”或“Q:/A:”格式。");
  }

  const chapters: PortableChapter[] = chapterOrder.map((title, index) => ({
    title,
    sort_order: index + 1,
  }));

  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    chapters,
    questions,
  };
}

export function parseAnyQuestionBankImport(raw: string, fileName?: string): PortableQuestionBank {
  const trimmed = String(raw || "").trim();
  const lowerName = (fileName || "").toLowerCase();

  if (lowerName.endsWith(".md") || lowerName.endsWith(".markdown")) {
    return parseMarkdownQuestionBank(raw);
  }

  if (trimmed.startsWith("{")) {
    return parseQuestionBankImport(raw);
  }

  return parseMarkdownQuestionBank(raw);
}

export const sampleMarkdownNote = `## 1. C语言篇

### volatile 关键字有什么作用？
标签：#高频 #嵌入式C
> 骨架：告诉编译器变量可能被外部意外修改，禁止寄存器缓存优化，每次必须从内存读写。
> 追问：volatile 能不能保证原子性？不能，多线程/中断竞态仍需关中断或原子操作。

常见使用场景：
1. 硬件外设寄存器映射地址
2. 中断服务函数（ISR）与主循环共享的标志变量
3. RTOS 多任务共享的非原子状态位

\`\`\`c
#include <stdint.h>
volatile uint32_t *const GPIO_ODR = (volatile uint32_t *)0x40020014U;
\`\`\`
`;
