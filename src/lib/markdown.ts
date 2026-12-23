function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderInlineMarkdown(value: string) {
  return value
    .split(/(`[^`]+`)/g)
    .map((segment) => {
      if (segment.startsWith("`") && segment.endsWith("`") && segment.length >= 2) {
        return `<code class="inline-code">${escapeHtml(segment.slice(1, -1))}</code>`;
      }
      return escapeHtml(segment)
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/~~([^~]+)~~/g, "<del>$1</del>");
    })
    .join("");
}

function isTableSeparator(line: string) {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(line) && line.includes("-");
}

function splitTableRow(line: string) {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function renderCodeBlock(codeLines: string[], language: string) {
  const safeLang = escapeHtml(language.trim());
  const label = safeLang || "code";
  return `<div class="answer-code-block"><div class="answer-code-header"><span class="answer-code-lang">${label}</span><button type="button" class="code-copy-btn">复制</button></div><pre class="answer-code"><code>${escapeHtml(codeLines.join("\n"))}</code></pre></div>`;
}

export function renderAnswerMarkdown(markdown: string) {
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  const blocks: string[] = [];
  const paragraph: string[] = [];
  const quote: string[] = [];
  let listType: "ul" | "ol" | null = null;
  let listItems: string[] = [];
  let code: string[] | null = null;
  let codeLang = "";

  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push(`<p class="answer-paragraph">${renderInlineMarkdown(paragraph.join("\n"))}</p>`);
    paragraph.length = 0;
  };

  const flushQuote = () => {
    if (!quote.length) return;
    blocks.push(`<blockquote class="answer-quote">${renderInlineMarkdown(quote.join("\n"))}</blockquote>`);
    quote.length = 0;
  };

  const flushList = () => {
    if (!listType || !listItems.length) return;
    const tag = listType;
    blocks.push(
      `<${tag} class="answer-list">${listItems.map((item) => `<li>${renderInlineMarkdown(item)}</li>`).join("")}</${tag}>`,
    );
    listType = null;
    listItems = [];
  };

  const flushAll = () => {
    flushParagraph();
    flushQuote();
    flushList();
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const trimmed = line.trim();

    if (trimmed.startsWith("```")) {
      if (code) {
        blocks.push(renderCodeBlock(code, codeLang));
        code = null;
        codeLang = "";
      } else {
        flushAll();
        code = [];
        codeLang = trimmed.slice(3).trim();
      }
      continue;
    }

    if (code) {
      code.push(line);
      continue;
    }

    if (!trimmed) {
      flushAll();
      continue;
    }

    // Markdown table: header row + separator row
    if (line.includes("|") && index + 1 < lines.length && isTableSeparator(lines[index + 1])) {
      flushAll();
      const headers = splitTableRow(line);
      const bodyRows: string[][] = [];
      index += 1; // skip separator row
      while (index + 1 < lines.length && lines[index + 1].trim() && lines[index + 1].includes("|")) {
        index += 1;
        bodyRows.push(splitTableRow(lines[index]));
      }
      const thead = `<thead><tr>${headers.map((cell) => `<th>${renderInlineMarkdown(cell)}</th>`).join("")}</tr></thead>`;
      const tbody = bodyRows.length
        ? `<tbody>${bodyRows
            .map(
              (row) =>
                `<tr>${headers.map((_, col) => `<td>${renderInlineMarkdown(row[col] || "")}</td>`).join("")}</tr>`,
            )
            .join("")}</tbody>`
        : "";
      blocks.push(`<div class="answer-table-wrap"><table class="answer-table">${thead}${tbody}</table></div>`);
      continue;
    }

    // Headings (# .. ####)
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      flushAll();
      const level = Math.min(4, Math.max(3, headingMatch[1].length + 1));
      blocks.push(`<h${level} class="answer-heading">${renderInlineMarkdown(headingMatch[2].trim())}</h${level}>`);
      continue;
    }

    // Blockquote (> ...)
    const quoteMatch = line.match(/^>\s?(.*)$/);
    if (quoteMatch) {
      flushParagraph();
      flushList();
      quote.push(quoteMatch[1]);
      continue;
    }

    // Unordered list (- / * / +)
    const ulMatch = line.match(/^\s*[-*+]\s+(.+)$/);
    if (ulMatch) {
      flushParagraph();
      flushQuote();
      if (listType && listType !== "ul") flushList();
      listType = "ul";
      listItems.push(ulMatch[1]);
      continue;
    }

    // Ordered list (1. ...)
    const olMatch = line.match(/^\s*\d+\.\s+(.+)$/);
    if (olMatch) {
      flushParagraph();
      flushQuote();
      if (listType && listType !== "ol") flushList();
      listType = "ol";
      listItems.push(olMatch[1]);
      continue;
    }

    flushQuote();
    flushList();
    paragraph.push(line);
  }

  if (code) {
    blocks.push(renderCodeBlock(code, codeLang));
  }
  flushAll();

  return `<div class="answer-rich">${blocks.join("")}</div>`;
}
