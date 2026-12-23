import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImportExportView } from "./ImportExportView";
import type { Chapter, Question } from "../types";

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

const questions: Question[] = [
  {
    id: "q1",
    user_id: "u1",
    chapter_id: "c1",
    question: "const 的作用",
    answer: "限定只读语义",
    sort_order: 1,
    created_at: "2026-07-01T00:00:00.000Z",
    updated_at: "2026-07-01T00:00:00.000Z",
  },
];

describe("ImportExportView", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("imports a selected JSON file and reports chapter/question counts", async () => {
    const onImport = vi.fn().mockResolvedValue(undefined);
    const jsonPayload = JSON.stringify({
      version: 1,
      exportedAt: "2026-07-16T00:00:00.000Z",
      chapters: [{ title: "1. C语言篇", sort_order: 1 }],
      questions: [{ chapterTitle: "1. C语言篇", question: "Q1", answer: "A1", sort_order: 1 }],
    });

    render(<ImportExportView chapters={chapters} questions={questions} onImport={onImport} />);

    const fileInput = screen.getByLabelText("选择 JSON 文件") as HTMLInputElement;
    const file = new File([jsonPayload], "bank.json", { type: "application/json" });
    Object.defineProperty(file, "text", { value: vi.fn().mockResolvedValue(jsonPayload) });

    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(onImport).toHaveBeenCalledWith(jsonPayload);
    });
    expect(screen.getByText("导入完成：共 1 个章节、1 道题")).toBeInTheDocument();
  });

  it("downloads exported JSON file and handles clipboard failures gracefully", async () => {
    const createObjectUrlSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:bagu-test");
    const revokeObjectUrlSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: vi.fn().mockRejectedValue(new Error("denied")),
      },
    });

    render(<ImportExportView chapters={chapters} questions={questions} onImport={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "下载 JSON 文件" }));
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith("blob:bagu-test");
    expect(screen.getByText("已导出并开始下载题库 JSON 文件")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "复制导出 JSON" }));
    await waitFor(() => {
      expect(screen.getByText("自动复制失败，请点击“下载 JSON 文件”或手动复制文本框内容。")).toBeInTheDocument();
    });
  });
});
