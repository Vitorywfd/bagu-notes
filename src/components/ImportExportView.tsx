import { useMemo, useRef, useState, type ChangeEvent } from "react";
import { Copy, Download, FileUp, Upload } from "lucide-react";
import { exportQuestionBank, parseQuestionBankImport } from "../lib/importExport";
import { sampleBankJson } from "../data/sampleBank";
import type { Chapter, Question } from "../types";

type Props = {
  chapters: Chapter[];
  questions: Question[];
  onImport: (rawJson: string) => Promise<void>;
};

function makeExportFileName() {
  const date = new Date().toISOString().slice(0, 10);
  return `bagu-notes-${date}.json`;
}

export function ImportExportView(props: Props) {
  const [raw, setRaw] = useState("");
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const exported = useMemo(() => exportQuestionBank(props.chapters, props.questions), [props.chapters, props.questions]);

  async function importRaw(value: string) {
    if (importing) return;
    setImporting(true);
    setMessage("");
    try {
      const parsed = parseQuestionBankImport(value);
      await props.onImport(value);
      setRaw("");
      setMessage(`导入完成：共 ${parsed.chapters.length} 个章节、${parsed.questions.length} 道题`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "导入失败");
    } finally {
      setImporting(false);
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const content = await file.text();
      setRaw(content);
      await importRaw(content);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "读取 JSON 文件失败");
    }
  }

  async function copyExport() {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("当前浏览器不支持一键复制");
      }
      await navigator.clipboard.writeText(exported);
      setMessage("已复制当前题库 JSON");
    } catch {
      setMessage("自动复制失败，请点击“下载 JSON 文件”或手动复制文本框内容。");
    }
  }

  function downloadExport() {
    try {
      const blob = new Blob([exported], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = makeExportFileName();
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setMessage("已导出并开始下载题库 JSON 文件");
    } catch {
      setMessage("下载文件失败，请改用复制导出 JSON。");
    }
  }

  return (
    <section className="manage-stack">
      <div className="panel">
        <h2>导入题库</h2>
        <p className="muted">支持直接选择本地 .json 文件，或粘贴 JSON 后导入。建议先下载备份。</p>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          aria-label="选择 JSON 文件"
          className="visually-hidden"
          onChange={handleFileChange}
        />
        <div className="quiz-actions import-top-actions">
          <button
            type="button"
            className="secondary-btn"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
          >
            <FileUp size={18} /> {importing ? "导入中..." : "选择 JSON 文件导入"}
          </button>
          <button
            type="button"
            className="secondary-btn"
            disabled={importing}
            onClick={() => setRaw(sampleBankJson)}
          >
            填入示例题库
          </button>
        </div>
        <textarea value={raw} onChange={(event) => setRaw(event.target.value)} rows={10} placeholder="粘贴题库 JSON" />
        <div className="quiz-actions">
          <button type="button" className="primary-btn" disabled={importing || !raw.trim()} onClick={() => importRaw(raw)}>
            <Upload size={18} /> {importing ? "导入中..." : "导入"}
          </button>
        </div>
      </div>

      <div className="panel">
        <h2>导出题库</h2>
        <p className="muted">当前共 {props.chapters.length} 个章节、{props.questions.length} 道题。</p>
        <textarea value={exported} readOnly rows={10} />
        <div className="quiz-actions">
          <button type="button" className="primary-btn" onClick={downloadExport}>
            <Download size={18} /> 下载 JSON 文件
          </button>
          <button type="button" className="secondary-btn" onClick={copyExport}>
            <Copy size={18} /> 复制导出 JSON
          </button>
        </div>
      </div>
      {message && <p className="toast-inline">{message}</p>}
    </section>
  );
}
