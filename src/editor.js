import { highlightCpp } from "./highlight.js";

const TAB = "    ";

export class CodeEditor {
  constructor(container, { value = "", onChange, onRun, label = "C++ 代码编辑器" } = {}) {
    this.container = container;
    this.onChange = onChange || (() => {});
    this.onRun = onRun || (() => {});
    this.container.classList.add("code-editor");
    this.container.innerHTML = `
      <div class="editor-main">
        <div class="editor-gutter" aria-hidden="true"><pre class="line-numbers">1</pre></div>
        <div class="editor-code">
          <pre class="editor-highlight" aria-hidden="true"><code></code></pre>
          <textarea class="editor-input" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off" aria-label="${escapeAttribute(label)}"></textarea>
        </div>
      </div>
      <div class="editor-meta">
        <span class="editor-position">Ln 1, Col 1</span>
        <span>Spaces: 4</span>
        <span>UTF-8</span>
        <span class="editor-shortcut">⌘/Ctrl + Enter 运行</span>
      </div>
    `;

    this.textarea = this.container.querySelector(".editor-input");
    this.highlight = this.container.querySelector(".editor-highlight");
    this.highlightCode = this.highlight.querySelector("code");
    this.lineNumbers = this.container.querySelector(".line-numbers");
    this.position = this.container.querySelector(".editor-position");

    this.textarea.value = value;
    this.refresh();

    this.textarea.addEventListener("input", () => {
      this.refresh();
      this.onChange(this.getValue());
    });
    this.textarea.addEventListener("scroll", () => this.syncScroll(), { passive: true });
    this.textarea.addEventListener("keydown", (event) => this.handleKeydown(event));
    this.textarea.addEventListener("click", () => this.updateCaret());
    this.textarea.addEventListener("keyup", () => this.updateCaret());
    this.textarea.addEventListener("select", () => this.updateCaret());
  }

  getValue() {
    return this.textarea.value;
  }

  setValue(value, notify = false) {
    this.textarea.value = value;
    this.refresh();
    if (notify) this.onChange(value);
  }

  focus() {
    this.textarea.focus({ preventScroll: true });
  }

  refresh() {
    const value = this.textarea.value;
    this.highlightCode.innerHTML = highlightCpp(value);
    const count = Math.max(1, value.split("\n").length);
    let numbers = "";
    for (let i = 1; i <= count; i += 1) numbers += `${i}${i === count ? "" : "\n"}`;
    this.lineNumbers.textContent = numbers;
    this.syncScroll();
    this.updateCaret();
  }

  syncScroll() {
    this.highlight.scrollTop = this.textarea.scrollTop;
    this.highlight.scrollLeft = this.textarea.scrollLeft;
    this.container.querySelector(".editor-gutter").scrollTop = this.textarea.scrollTop;
  }

  updateCaret() {
    const before = this.textarea.value.slice(0, this.textarea.selectionStart);
    const lines = before.split("\n");
    const line = lines.length;
    const col = Array.from(lines.at(-1) || "").length + 1;
    this.position.textContent = `Ln ${line}, Col ${col}`;
  }

  handleKeydown(event) {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      this.onRun();
      return;
    }

    if (event.key === "Tab") {
      event.preventDefault();
      if (!event.shiftKey && this.textarea.selectionStart === this.textarea.selectionEnd) {
        this.insertText(TAB);
      } else {
        this.indentSelection(event.shiftKey);
      }
      return;
    }

    if (event.key === "Enter" && !event.metaKey && !event.ctrlKey) {
      const textarea = this.textarea;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      if (start !== end) return;
      const before = textarea.value.slice(0, start);
      const lineStart = before.lastIndexOf("\n") + 1;
      const currentLine = before.slice(lineStart);
      const indent = (currentLine.match(/^[ \t]*/) || [""])[0];
      const extra = currentLine.trimEnd().endsWith("{") ? TAB : "";
      event.preventDefault();
      this.insertText(`\n${indent}${extra}`);
    }
  }

  indentSelection(outdent) {
    const textarea = this.textarea;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const value = textarea.value;
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    let lineEnd = value.indexOf("\n", end);
    if (lineEnd === -1) lineEnd = value.length;
    const block = value.slice(lineStart, lineEnd);
    const lines = block.split("\n");

    let updated;
    let firstDelta = 0;
    if (outdent) {
      updated = lines
        .map((line, index) => {
          const remove = Math.min((line.match(/^ {1,4}/) || [""])[0].length, 4);
          if (index === 0) firstDelta = -remove;
          return line.slice(remove);
        })
        .join("\n");
    } else {
      updated = lines.map((line) => TAB + line).join("\n");
      firstDelta = TAB.length;
    }

    textarea.setRangeText(updated, lineStart, lineEnd, "end");
    const selectionShift = outdent ? firstDelta : TAB.length;
    textarea.selectionStart = Math.max(lineStart, start + selectionShift);
    textarea.selectionEnd = Math.max(textarea.selectionStart, end + (updated.length - block.length));
    this.refresh();
    this.onChange(this.getValue());
  }

  insertText(text) {
    const textarea = this.textarea;
    textarea.setRangeText(text, textarea.selectionStart, textarea.selectionEnd, "end");
    this.refresh();
    this.onChange(this.getValue());
  }
}

function escapeAttribute(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
}
