import { undo } from "@codemirror/commands";
import { EditorSelection } from "@codemirror/state";
import { findNext, openSearchPanel, SearchQuery, setSearchQuery } from "@codemirror/search";
import { EditorView } from "@codemirror/view";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readContent, type DocumentContent } from "../../core/document";
import type { MarkdownEditorController } from "./editor-controller";
import { MarkdownEditor } from "./markdown-editor";
import { livePreviewField } from "./live-preview";
import { selectionAnchor } from "./text-selection";
import { TableWidget } from "./live-preview-widgets";

let root: Root;
let host: HTMLDivElement;
let controller: MarkdownEditorController | null;
const change = vi.fn();
const composition = vi.fn();
function render(value = "# hello\n\nbody", generation = 1, revision = 0, path = "/notes/a.md") {
  flushSync(() => root.render(<MarkdownEditor value={value} loadGeneration={generation} externalRevision={revision} documentPath={path} workspaceRoot="/notes" onChange={(content: DocumentContent, generation) => change(readContent(content), generation)} onCompositionChange={composition} onController={(value) => { controller = value; }} />));
  return EditorView.findFromDOM(host.querySelector<HTMLElement>(".cm-editor")!)!;
}

beforeEach(() => {
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  change.mockClear(); composition.mockClear(); controller = null;
  Object.defineProperty(Range.prototype, "getClientRects", { configurable: true, value: () => [] });
  Object.defineProperty(Range.prototype, "getBoundingClientRect", { configurable: true, value: () => new DOMRect() });
});
afterEach(() => { flushSync(() => root.unmount()); host.remove(); vi.restoreAllMocks(); });

describe("single EditorView lifecycle", () => {
  it("does not autofocus or report a document change when opening", () => {
    const view = render();
    expect(view.hasFocus).toBe(false);
    expect(change).not.toHaveBeenCalled();
    expect(view.contentDOM.getAttribute("aria-label")).toBe("Markdown 编辑器");
  });
  it("keeps view, selection and undo history across echoes and rename", () => {
    const view = render();
    flushSync(() => view.dispatch({ changes: { from: 13, insert: "!" }, selection: { anchor: 14 } }));
    expect(change).toHaveBeenLastCalledWith("# hello\n\nbody!", 1);
    expect(render("# hello\n\nbody!", 1, 0, "/notes/renamed.md")).toBe(view);
    expect(view.state.selection.main.head).toBe(14);
    expect(undo(view)).toBe(true);
    expect(view.state.sliceDoc()).toBe("# hello\n\nbody");
  });
  it("clears history when the same path is explicitly reopened", () => {
    const view = render();
    flushSync(() => view.dispatch({ changes: { from: 13, insert: "!" } }));
    expect(render("# hello\n\nbody!", 2)).toBe(view);
    expect(undo(view)).toBe(false);
    expect(view.state.selection.main.head).toBe(0);
  });
  it("refreshes a disk revision with clamped selection and fresh history", () => {
    const view = render();
    flushSync(() => view.dispatch({ changes: { from: 13, insert: "!" }, selection: { anchor: 14 } }));
    render("new", 1, 1);
    expect(view.state.sliceDoc()).toBe("new");
    expect(view.state.selection.main.head).toBe(3);
    expect(undo(view)).toBe(false);
  });
  it("preserves active-line syntax when a focused editor receives a disk revision", async () => {
    const view = render();
    view.focus();
    await vi.waitFor(() => expect(view.state.field(livePreviewField).focused).toBe(true));
    render("# refreshed", 1, 1);
    expect(view.hasFocus).toBe(true);
    expect(view.state.field(livePreviewField).focused).toBe(true);
    expect(host.querySelector(".cm-heading")?.textContent).toBe("# refreshed");
    expect(host.querySelector(".cm-heading-prefix")?.textContent).toBe("# ");
  });
  it("preserves CRLF when publishing a single edit", () => {
    const view = render("one\r\ntwo\r\n");
    flushSync(() => view.dispatch({ changes: { from: 1, insert: "!" } }));
    expect(change).toHaveBeenLastCalledWith("o!ne\r\ntwo\r\n", 1);
  });
  it("parses native LF paste as real lines inside a CRLF document", () => {
    const view = render("one\r\ntwo\r\n");
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: { getData: (type: string) => type === "text/plain" ? "alpha\nbeta\n" : "" } });
    flushSync(() => view.contentDOM.dispatchEvent(event));
    expect(view.state.doc.lines).toBe(5);
    expect(view.state.sliceDoc()).toBe("one\r\ntwo\r\nalpha\r\nbeta\r\n");
    expect(undo(view)).toBe(true);
    expect(view.state.sliceDoc()).toBe("one\r\ntwo\r\n");
  });
  it("keeps heading text free of the default syntax underline and tasks free of bullets", () => {
    render("# Heading\n\n## Second\n\n### ~~old~~ and [link](https://example.com)\n\n- [ ] task\n- ordinary");
    const headings = host.querySelectorAll(".cm-heading-1 span, .cm-heading-2 span");
    expect(headings.length).toBeGreaterThan(0);
    for (const heading of headings) expect(getComputedStyle(heading).textDecoration).not.toContain("underline");
    expect(getComputedStyle(host.querySelector(".cm-heading .cm-strike")!).textDecoration).toBe("line-through");
    expect(getComputedStyle(host.querySelector(".cm-heading .cm-preview-link")!).textDecoration).toBe("underline");
    expect(host.querySelectorAll(".cm-task-checkbox")).toHaveLength(1);
    expect(host.querySelectorAll(".cm-list-bullet")).toHaveLength(1);
  });

  it("aligns indented ATX headings, including a selection that starts inside a prefix", () => {
    const doc = "  ### 早晨\n### 傍晚\n   ### 夜晚 ###\n> ### 引用\n- ### 列表";
    const view = render(doc);
    const text = () => Array.from(view.contentDOM.querySelectorAll(".cm-heading-3"), (line) => line.textContent);
    expect(text().slice(0, 3)).toEqual(["早晨", "傍晚", "夜晚 "]);
    view.dispatch({ selection: { anchor: 3, head: doc.length } });
    const prefixes = Array.from(view.contentDOM.querySelectorAll<HTMLElement>(".cm-heading-prefix"));
    expect(prefixes.map((prefix) => prefix.textContent)).toEqual(["  ### ", "### ", "   ### ", "### ", "### "]);
    expect(prefixes.map((prefix) => prefix.style.getPropertyValue("--prefix-indent"))).toEqual(["-6ch", "-4ch", "-7ch", "", ""]);
    expect(prefixes.every((prefix) => getComputedStyle(prefix).fontSize === "14px")).toBe(true);
    expect(view.state.sliceDoc()).toBe(doc);
    expect(change).not.toHaveBeenCalled();
  });

  it("hangs the prefix just once while searching for individual hash marks", () => {
    const view = render("  ### 早晨");
    openSearchPanel(view);
    view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: "#" })) });
    expect(findNext(view)).toBe(true);
    expect(view.contentDOM.querySelectorAll(".cm-heading-prefix")).toHaveLength(1);
    expect(view.contentDOM.querySelector(".cm-heading-prefix")?.textContent).toBe("  ### ");
  });

  it.each(["|   | bb | cc |", "| a |   | bb |", "a || bb"])(
    "preserves click targets after empty table cells in %s", (row) => {
      const source = "| a | b | c |\n| - | - | - |\n" + row;
      const view = render(source);
      const cell = Array.from(host.querySelectorAll("td")).find((item) => item.textContent === "bb")!;
      cell.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0, buttons: 1, detail: 1, cancelable: true }));
      document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      expect(view.state.selection.main.head).toBe(source.indexOf("bb"));
    },
  );

  it("highlights only selected text across lines and preserves reversed CRLF selections", () => {
    const doc = "开头\r\n\r\n  ### 春天\r\n- 散步\r\n结尾";
    const view = render(doc);
    const to = view.state.doc.line(5).from + 1;
    view.dispatch({ selection: { anchor: to, head: 1 } });
    const selected = () => Array.from(view.contentDOM.querySelectorAll(".cm-selected-text"), (span) => span.textContent).join("");
    expect(selected()).toBe("头  ### 春天- 散步结");
    expect(view.contentDOM.querySelectorAll(".cm-selected-empty")).toHaveLength(1);
    expect(view.contentDOM.querySelector(".cm-selected-break")).toBeNull();
    expect(host.querySelector(".cm-selectionBackground")).toBeNull();
    expect(view.state.sliceDoc(1, to)).toBe("头\r\n\r\n  ### 春天\r\n- 散步\r\n结");
    view.dispatch({ selection: { anchor: 2, head: 4 } });
    expect(view.contentDOM.querySelectorAll(".cm-selected-break")).toHaveLength(1);
    expect(view.contentDOM.querySelectorAll(".cm-selected-empty")).toHaveLength(1);
    expect(selectionAnchor(view)).toBeNull();
    view.dispatch({ selection: { anchor: 2 } });
    expect(selected()).toBe("");
    expect(view.contentDOM.querySelector(".cm-selected-break, .cm-selected-empty")).toBeNull();
    expect(view.state.sliceDoc()).toBe(doc);
    expect(change).not.toHaveBeenCalled();
  });

  it("positions selection actions over the first nonblank visual row", () => {
    const view = render("\r\n  春天的海边\r\n下一行");
    view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
    vi.spyOn(view.scrollDOM, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 800, 500));
    vi.spyOn(view, "moveToLineBoundary").mockReturnValue(EditorSelection.cursor(6));
    const coords = vi.spyOn(view, "coordsAtPos").mockImplementation((pos) => new DOMRect(pos * 20, 100, 0, 20));
    expect(selectionAnchor(view)).toEqual({ x: 90, top: 100, bottom: 120 });
    expect(coords.mock.calls).toEqual([[3, 1], [6, -1]]);
  });

  it.each([false, true])("keeps a continuous pointer selection through heading and list redraws (reverse=%s)", async (reverse) => {
    const doc = "开始\n\n  ### 早晨\n- 散步\n\n### 傍晚\n- 回家";
    const view = render(doc);
    view.focus();
    await vi.waitFor(() => expect(view.state.field(livePreviewField).focused).toBe(true));
    // jsdom has no layout. Stub just the hit test so CodeMirror handles
    // down, intermediate moves, redraws, and release with its own gesture.
    vi.spyOn(view, "posAndSideAtCoords").mockImplementation(({ x }) => ({ pos: x - 100, assoc: 1 }));
    const positions = [3, doc.indexOf("早晨"), doc.indexOf("傍晚"), doc.length];
    if (reverse) positions.reverse();
    const mouse = (type: string, pos: number) => new MouseEvent(type, {
      button: 0, buttons: type === "mouseup" ? 0 : 1, detail: 1,
      clientX: pos + 100, clientY: 150, bubbles: true, cancelable: true,
    });
    view.contentDOM.dispatchEvent(mouse("mousedown", positions[0]));
    for (const pos of positions.slice(1)) {
      document.dispatchEvent(mouse("mousemove", pos));
      expect(view.state.selection.main.anchor).toBe(positions[0]);
      expect(view.state.selection.main.head).toBe(pos);
    }
    document.dispatchEvent(mouse("mouseup", positions[3]));
    const { from, to } = view.state.selection.main;
    expect(view.state.sliceDoc(from, to)).toBe(doc.slice(3));
    expect(view.contentDOM.querySelectorAll(".cm-heading-prefix")).toHaveLength(2);
    expect(view.contentDOM.querySelectorAll(".cm-selected-text").length).toBeGreaterThan(2);
    expect(change).not.toHaveBeenCalled();
  });

  it.each([
    ["ArrowDown", false], ["ArrowUp", false], ["ArrowDown", true], ["ArrowUp", true],
  ] as const)("reveals a table before the native %s command (shift=%s) measures its target", async (key, shiftKey) => {
    const doc = "before\n\n| a | b |\n| - | - |\n| c | d |\n\nafter";
    const view = render(doc);
    view.focus();
    await vi.waitFor(() => expect(view.state.field(livePreviewField).focused).toBe(true));
    const start = key === "ArrowDown" ? view.state.doc.line(2).from : view.state.doc.line(6).from;
    const entered = key === "ArrowDown" ? view.state.doc.line(3).from : view.state.doc.line(5).from;
    const skipped = key === "ArrowDown" ? view.state.doc.line(6).from : view.state.doc.line(2).from;
    view.dispatch({ selection: { anchor: start } });
    const folded = () => {
      let found = false;
      view.state.field(livePreviewField).decorations.between(0, view.state.doc.length, (_from, _to, decoration) => { if (decoration.spec.widget instanceof TableWidget) found = true; });
      return found;
    };
    expect(folded()).toBe(true);
    // jsdom has no text geometry. This stand-in returns the same skipped
    // position observed in WKWebView while folded, then a source-row position
    // only after the decoration transaction has actually revealed the table.
    const movement = vi.spyOn(view, "moveVertically").mockImplementation(() => EditorSelection.cursor(folded() ? skipped : entered));
    const event = new KeyboardEvent("keydown", { key, code: key, shiftKey, bubbles: true, cancelable: true });
    flushSync(() => view.contentDOM.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
    expect(movement).toHaveBeenCalledTimes(2);
    expect(view.state.selection.main.head).toBe(entered);
    expect(view.state.selection.main.anchor).toBe(shiftKey ? start : entered);
    expect(folded()).toBe(false);
    expect(view.state.sliceDoc()).toBe(doc);
    expect(change).not.toHaveBeenCalled();
  });
  it.each([false, true])("lets a table cell start CM's continuous mouse gesture (shift=%s)", async (shiftKey) => {
    const doc = "before\n\n| a | b |\n| - | - |\n| c | d |\n\nafter";
    const view = render(doc);
    view.focus();
    await vi.waitFor(() => expect(view.state.field(livePreviewField).focused).toBe(true));
    const cell = host.querySelector<HTMLElement>("td")!;
    const position = doc.indexOf("c | d");
    const listen = vi.spyOn(document, "addEventListener");
    const unlisten = vi.spyOn(document, "removeEventListener");
    const move = vi.spyOn(view, "posAtCoords").mockImplementation(() => view.state.doc.length);
    flushSync(() => cell.dispatchEvent(new MouseEvent("mousedown", { button: 0, buttons: 1, detail: 1, shiftKey, clientX: 100, clientY: 100, bubbles: true, cancelable: true })));
    expect(listen.mock.calls.some(([type]) => type === "mousemove")).toBe(true);
    expect(view.state.selection.main.head).toBe(position);
    expect(view.state.selection.main.anchor).toBe(shiftKey ? 0 : position);
    expect(host.querySelector(".cm-preview-table")).toBeNull();
    // The initial widget DOM is gone, but CM's document listener remains.
    flushSync(() => document.dispatchEvent(new MouseEvent("mousemove", { buttons: 1, clientX: 180, clientY: 150, bubbles: true, cancelable: true })));
    expect(move).toHaveBeenCalled();
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
    expect(view.state.selection.main.anchor).toBe(shiftKey ? 0 : position);
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: 180, clientY: 150, bubbles: true, cancelable: true }));
    expect(unlisten.mock.calls.some(([type]) => type === "mousemove")).toBe(true);
    expect(view.state.sliceDoc()).toBe(doc);
    expect(change).not.toHaveBeenCalled();
  });

  it("retains folded table DOM while edits above move the click target", async () => {
    const view = render("before\n\n| a | b |\n| - | - |\n| c | d |\n\nafter");
    view.focus();
    await vi.waitFor(() => expect(view.state.field(livePreviewField).focused).toBe(true));
    const cell = host.querySelectorAll("td")[1];
    expect(cell.textContent).toBe("d");
    view.dispatch({ changes: { from: 3, insert: "变化" } });
    expect(host.querySelectorAll("td")[1]).toBe(cell);
    cell.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0, buttons: 1, detail: 1, cancelable: true }));
    expect(view.state.selection.main.head).toBe(view.state.sliceDoc().indexOf("d |"));
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  });

  it("maps a table drag's source anchor through document changes", async () => {
    const view = render("before\n\n| a | b |\n| - | - |\n| c | d |\n\nafter");
    view.focus();
    await vi.waitFor(() => expect(view.state.field(livePreviewField).focused).toBe(true));
    const cell = host.querySelector<HTMLElement>("td")!;
    const position = view.state.sliceDoc().indexOf("c | d");
    vi.spyOn(view, "posAtCoords").mockImplementation(() => view.state.doc.length);
    flushSync(() => cell.dispatchEvent(new MouseEvent("mousedown", { button: 0, buttons: 1, detail: 1, clientX: 100, clientY: 100, bubbles: true, cancelable: true })));
    flushSync(() => view.dispatch({ changes: { from: 0, insert: "prefix" } }));
    flushSync(() => document.dispatchEvent(new MouseEvent("mousemove", { buttons: 1, clientX: 180, clientY: 150, bubbles: true, cancelable: true })));
    expect(view.state.selection.main.anchor).toBe(position + 6);
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  });
  it("holds composition until CM has consumed the final document update", async () => {
    const view = render("hello");
    view.contentDOM.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    expect(composition).toHaveBeenLastCalledWith(true, 1);
    const finish = controller!.finishComposition();
    view.contentDOM.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "中文" }));
    // Simulate the native DOM observer's final transaction after the event.
    flushSync(() => view.dispatch({ changes: { from: 5, insert: "中文" } }));
    expect(change).not.toHaveBeenCalled();
    expect(composition).not.toHaveBeenLastCalledWith(false, 1);
    expect(await finish).toBe(true);
    expect(change).toHaveBeenLastCalledWith("hello中文", 1);
    expect(composition).toHaveBeenLastCalledWith(false, 1);
  });
  it("returns a bounded failure when a native composition never ends", async () => {
    const view = render("hello");
    view.contentDOM.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    expect(await controller!.finishComposition()).toBe(false);
    expect(composition).toHaveBeenLastCalledWith(true, 1);
  });
});
