import { describe, expect, it } from "vitest";
import { renderAnswerMarkdown } from "./markdown";

describe("renderAnswerMarkdown", () => {
  it("renders paragraphs and fenced code blocks", () => {
    const html = renderAnswerMarkdown("第一段\n\n```c\nint main(void) { return 0; }\n```");

    expect(html).toContain('<p class="answer-paragraph">第一段</p>');
    expect(html).toContain('<pre class="answer-code"><code>int main(void) { return 0; }</code></pre>');
  });

  it("escapes unsafe html from answers", () => {
    const html = renderAnswerMarkdown("<img src=x onerror=alert(1)>\n\n```js\n<script>alert(1)</script>\n```");

    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>");
  });

  it("protects C pointer syntax inside inline code from bold parsing", () => {
    const html = renderAnswerMarkdown("使用 `int **p = &q;` 和 `a * b * c` 以及 **关键结论**");

    expect(html).toContain('<code class="inline-code">int **p = &amp;q;</code>');
    expect(html).toContain('<code class="inline-code">a * b * c</code>');
    expect(html).toContain("<strong>关键结论</strong>");
  });

  it("renders headings, lists, blockquotes, tables, and copyable code headers", () => {
    const html = renderAnswerMarkdown(
      [
        "### 对比总结",
        "- 第一点",
        "- 第二点",
        "",
        "1. 步骤一",
        "2. 步骤二",
        "",
        "> 面试重点提醒",
        "",
        "| 协议 | 线数 |",
        "| --- | --- |",
        "| SPI | 4 |",
        "| I2C | 2 |",
        "",
        "```c",
        "volatile int flag = 0;",
        "```",
      ].join("\n"),
    );

    expect(html).toContain('<h4 class="answer-heading">对比总结</h4>');
    expect(html).toContain('<ul class="answer-list"><li>第一点</li><li>第二点</li></ul>');
    expect(html).toContain('<ol class="answer-list"><li>步骤一</li><li>步骤二</li></ol>');
    expect(html).toContain('<blockquote class="answer-quote">面试重点提醒</blockquote>');
    expect(html).toContain('<table class="answer-table">');
    expect(html).toContain("<th>协议</th><th>线数</th>");
    expect(html).toContain("<td>SPI</td><td>4</td>");
    expect(html).toContain('<span class="answer-code-lang">c</span>');
    expect(html).toContain('class="code-copy-btn"');
  });
});
