import { EditorView } from "@codemirror/view";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import App from "../src/App";
import { browserDemoDocument } from "../src/services/demo-content";

const block = [
  "## 旅行手记", "",
  "在晴朗的 **下午** 走过海边，写下一行文字。A quiet entry for the day. [链接](https://example.com/notes)", "",
  "- [ ] 买面包", "- [x] 整理相册", "",
  "| 日期 | 目的地 |", "| --- | --- |", "| 周一 | 海边 |", "",
  "```", "let message = 'hello';", "```", "", "",
].join("\n");

// Measures CM transactions + synchronous React work. jsdom does not measure
// paint, system IME or disk latency. Avoid machine-dependent time assertions.
function sample(name: string, operation: (i: number) => void) {
  const times: number[] = [];
  for (let i = 0; i < 36; i++) {
    const start = performance.now();
    flushSync(() => operation(i));
    if (i >= 6) times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  console.log(name, "median", times[15].toFixed(2), "ms, p95", times[28].toFixed(2), "ms");
}

it.each([100, 1024])("keeps %i KiB editable without rendering the entire file", async (size) => {
  Object.defineProperty(Range.prototype, "getClientRects", { configurable: true, value: () => [] });
  Object.defineProperty(Range.prototype, "getBoundingClientRect", { configurable: true, value: () => new DOMRect() });
  const previous = browserDemoDocument.content;
  browserDemoDocument.content = block.repeat(Math.ceil(1024 * size / new TextEncoder().encode(block).length));
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    flushSync(() => root.render(<App />));
    await vi.waitFor(() => expect(host.querySelector(".cm-editor")).toBeTruthy(), { timeout: 3000 });
    const view = EditorView.findFromDOM(host.querySelector<HTMLElement>(".cm-editor")!)!;
    view.focus();
    await new Promise((resolve) => setTimeout(resolve, 80));
    const at = view.state.doc.line(3).from + 3;
    view.dispatch({ selection: { anchor: at } });
    sample("cursor", (i) => view.dispatch({ selection: { anchor: at + i % 6 } }));
    sample("typing", (i) => view.dispatch({
      changes: { from: at + i, insert: "字" },
      selection: { anchor: at + i + 1 },
      userEvent: "input.type",
    }));
    expect(view.state.sliceDoc(at, at + 36)).toBe("字".repeat(36));
    view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
    expect(host.querySelectorAll(".cm-selected-text").length).toBeGreaterThan(0);
    const blanks = host.querySelectorAll(".cm-selected-empty").length;
    expect(blanks).toBeGreaterThan(0);
    expect(blanks).toBeLessThanOrEqual(view.state.doc.lineAt(view.viewport.to).number);
    expect(host.querySelectorAll(".cm-line").length).toBeLessThan(view.state.doc.lines / 2);
  } finally {
    flushSync(() => root.unmount());
    host.remove();
    browserDemoDocument.content = previous;
    Reflect.deleteProperty(Range.prototype, "getClientRects");
    Reflect.deleteProperty(Range.prototype, "getBoundingClientRect");
  }
}, 30000);
