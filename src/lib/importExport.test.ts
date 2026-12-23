import { describe, expect, it } from "vitest";
import { exportQuestionBank, parseAnyQuestionBankImport, parseMarkdownQuestionBank, parseQuestionBankImport } from "./importExport";
import type { Chapter, Progress, Question } from "../types";

const chapters: Chapter[] = [
  {
    id: "c1",
    user_id: "u1",
    title: "C语言篇",
    sort_order: 1,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
];

const questions: Question[] = [
  {
    id: "q1",
    user_id: "u1",
    chapter_id: "c1",
    question: "sizeof 和 strlen 的区别",
    answer: "sizeof 是操作符，strlen 是库函数。",
    sort_order: 1,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
];

describe("question bank import/export", () => {
  it("exports a compact portable question bank and parses it back", () => {
    const json = exportQuestionBank(chapters, questions);
    const parsed = parseQuestionBankImport(json);

    expect(parsed.chapters).toEqual([{ title: "C语言篇", sort_order: 1 }]);
    expect(parsed.questions).toEqual([
      {
        chapterTitle: "C语言篇",
        question: "sizeof 和 strlen 的区别",
        answer: "sizeof 是操作符，strlen 是库函数。",
        sort_order: 1,
      },
    ]);
  });

  it("rejects missing question fields", () => {
    const badJson = JSON.stringify({
      version: 1,
      chapters: [{ title: "C语言篇" }],
      questions: [{ chapterTitle: "C语言篇", question: "缺少答案" }],
    });

    expect(() => parseQuestionBankImport(badJson)).toThrow("第 1 道题缺少 answer");
  });

  it("exports and restores favorites, mastery, viewed_count, layers, and tags in v2 JSON", () => {
    const richQuestions: Question[] = [
      {
        ...questions[0],
        key_points: "sizeof 是编译期操作符，strlen 是运行期库函数。",
        notes: "追问：数组退化为指针时 sizeof 的行为。",
        tags: ["高频", "C语言"],
      },
    ];
    const progress: Progress[] = [
      {
        user_id: "u1",
        question_id: "q1",
        viewed_count: 5,
        last_viewed_at: "2026-07-01T00:00:00Z",
        mastery: "mastered",
      },
    ];

    const json = exportQuestionBank(chapters, richQuestions, {
      favoriteIds: new Set(["q1"]),
      progress,
      masteryMap: { q1: "mastered" },
    });
    const parsed = parseQuestionBankImport(json);

    expect(parsed.version).toBe(2);
    expect(parsed.questions[0]).toEqual({
      chapterTitle: "C语言篇",
      question: "sizeof 和 strlen 的区别",
      answer: "sizeof 是操作符，strlen 是库函数。",
      sort_order: 1,
      key_points: "sizeof 是编译期操作符，strlen 是运行期库函数。",
      notes: "追问：数组退化为指针时 sizeof 的行为。",
      tags: ["高频", "C语言"],
      favorited: true,
      mastery: "mastered",
      viewed_count: 5,
    });
  });

  it("parses Markdown notes without mistaking C preprocessor directives in code blocks as headings", () => {
    const md = [
      "## 1. C语言篇",
      "",
      "### volatile 的作用是什么？",
      "标签：#高频 #嵌入式C",
      "> 骨架：禁止编译器寄存器缓存优化，每次从内存读写。",
      "> 追问：不能替代原子操作。",
      "",
      "```c",
      "#include <stdint.h>",
      "#define REG_ADDR 0x40020014U",
      "volatile uint32_t *reg = (volatile uint32_t *)REG_ADDR;",
      "```",
    ].join("\n");

    const parsed = parseMarkdownQuestionBank(md);
    expect(parsed.chapters).toEqual([{ title: "1. C语言篇", sort_order: 1 }]);
    expect(parsed.questions).toHaveLength(1);
    expect(parsed.questions[0]).toMatchObject({
      chapterTitle: "1. C语言篇",
      question: "volatile 的作用是什么？",
      key_points: "禁止编译器寄存器缓存优化，每次从内存读写。",
      notes: "不能替代原子操作。",
      tags: ["高频", "嵌入式C"],
    });
    expect(parsed.questions[0].answer).toContain("#include <stdint.h>");
    expect(parsed.questions[0].answer).toContain("#define REG_ADDR");

    const autoParsed = parseAnyQuestionBankImport(md, "notes.md");
    expect(autoParsed.questions).toHaveLength(1);
  });
});
