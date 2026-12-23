import { useMemo, type MouseEvent } from "react";
import { renderAnswerMarkdown } from "../lib/markdown";

export function AnswerContent({ markdown }: { markdown: string }) {
  const html = useMemo(() => renderAnswerMarkdown(markdown), [markdown]);

  async function handleClick(event: MouseEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement | null;
    const button = target?.closest<HTMLButtonElement>(".code-copy-btn");
    if (!button) return;

    event.stopPropagation();
    const codeText = button.closest(".answer-code-block")?.querySelector("code")?.textContent || "";
    if (!codeText) return;

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("clipboard unavailable");
      }
      await navigator.clipboard.writeText(codeText);
      button.textContent = "已复制";
    } catch {
      button.textContent = "复制失败";
    }

    window.setTimeout(() => {
      button.textContent = "复制";
    }, 1500);
  }

  return (
    <div
      className="answer-box"
      onClick={handleClick}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
