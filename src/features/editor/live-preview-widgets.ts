import { isolateHistory } from "@codemirror/commands";
import { Transaction } from "@codemirror/state";
import { EditorView, WidgetType } from "@codemirror/view";
import { documentGateway } from "../../infrastructure/tauri/document-gateway";
import { isTauriRuntime } from "../../infrastructure/tauri/runtime";
import { MarkdownHtml } from "../../services/markdown-html";

let tableRenderer: MarkdownHtml | undefined;

export interface ResourceContext {
  generation: number;
  documentPath: string;
  workspaceRoot: string | null;
}

export function toggleTask(view: EditorView, from: number): boolean {
  const marker = view.state.sliceDoc(from, from + 3);
  if (!/^\[[ xX]\]$/.test(marker) || view.composing) return false;
  view.dispatch({
    changes: { from: from + 1, to: from + 2, insert: marker[1] === " " ? "x" : " " },
    annotations: [isolateHistory.of("full"), Transaction.userEvent.of("input.task")],
  });
  return true;
}

export class TaskWidget extends WidgetType {
  constructor(readonly checked: boolean) { super(); }
  eq(other: TaskWidget) { return this.checked === other.checked; }
  toDOM(view: EditorView) {
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "cm-task-checkbox";
    checkbox.checked = this.checked;
    // The source marker is keyboard-editable on the active line. Keep this
    // display affordance out of the document's Tab order.
    checkbox.tabIndex = -1;
    checkbox.setAttribute("aria-label", this.checked ? "标记为未完成" : "标记为完成");
    checkbox.addEventListener("mousedown", (event) => event.preventDefault());
    checkbox.addEventListener("click", (event) => {
      event.preventDefault();
      const from = view.posAtDOM(checkbox);
      toggleTask(view, from);
    });
    return checkbox;
  }
  ignoreEvent() { return true; }
}

export class BulletWidget extends WidgetType {
  eq() { return true; }
  toDOM() {
    const element = document.createElement("span");
    element.className = "cm-list-bullet";
    element.textContent = "•";
    return element;
  }
  ignoreEvent() { return false; }
}

interface TableRowSource { from: number; cells: number[]; }
export class TableWidget extends WidgetType {
  constructor(readonly source: string, readonly rows: TableRowSource[]) { super(); }
  eq(other: TableWidget) {
    return this.source === other.source;
  }
  toDOM() {
    const element = document.createElement("div");
    element.className = "cm-preview-table";
    tableRenderer ??= new MarkdownHtml();
    element.innerHTML = tableRenderer.render(this.source).html;
    element.setAttribute("aria-label", "Markdown 表格，点击编辑源码");
    element.querySelectorAll("tr").forEach((row, index) => {
      row.querySelectorAll<HTMLElement>("th, td").forEach((cell, column) => {
        const position = this.rows[index]?.cells[column] ?? this.rows[index]?.from;
        if (position !== undefined) cell.dataset.mardiTableOffset = String(position);
      });
    });
    return element;
  }
  // Let CM's public mouseSelectionStyle start its native gesture lifecycle.
  ignoreEvent() { return false; }
}

// Limit both the number of files and the combined ASCII data URL payload.
// Promise eviction only affects reuse. A mounted image keeps its own request.
interface CachedImage { request: Promise<string>; size: number; height?: number }
const imageRequests = new Map<string, CachedImage>();
const maxEncodedSize = 32 * 1024 * 1024;
let encodedSize = 0;

function trimImages() {
  while (imageRequests.size > 64 || encodedSize > maxEncodedSize) {
    const [key, entry] = imageRequests.entries().next().value!;
    encodedSize -= entry.size;
    imageRequests.delete(key);
  }
}

function imageKey(context: ResourceContext, source: string) {
  return JSON.stringify([context.generation, context.documentPath, context.workspaceRoot, source]);
}

export function imageRequest(context: ResourceContext, source: string): Promise<string> {
  const key = imageKey(context, source);
  const cached = imageRequests.get(key);
  if (cached) {
    imageRequests.delete(key);
    imageRequests.set(key, cached);
    return cached.request;
  }
  const request = isTauriRuntime() && !/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(source)
    ? Promise.resolve().then(() => documentGateway.readLocalImage(context.documentPath, source, context.workspaceRoot))
    : Promise.reject(new Error("Unsupported image source"));
  const entry: CachedImage = { request, size: 0 };
  imageRequests.set(key, entry);
  trimImages();
  void request.then((data) => {
    if (imageRequests.get(key) !== entry) return;
    entry.size = data.length;
    encodedSize += entry.size;
    trimImages();
  }, () => {
    if (imageRequests.get(key) === entry) imageRequests.delete(key);
  });
  return request;
}

export class ImageWidget extends WidgetType {
  readonly key: string;
  constructor(readonly source: string, readonly alt: string, readonly context: ResourceContext) {
    super();
    this.key = imageKey(context, source);
  }
  get estimatedHeight() { return imageRequests.get(this.key)?.height ?? 96; }
  eq(other: ImageWidget) { return this.key === other.key && this.alt === other.alt; }
  updateDOM(dom: HTMLElement) {
    if (dom.dataset.imageKey !== this.key) return false;
    const image = dom.querySelector("img");
    if (image) image.alt = this.alt;
    const label = dom.querySelector(".cm-image-label");
    if (label) label.textContent = this.alt;
    return true;
  }
  toDOM(view: EditorView) {
    const element = document.createElement("div");
    element.className = "cm-preview-image is-loading";
    element.dataset.imageKey = this.key;
    element.style.minHeight = this.estimatedHeight + "px";
    element.dataset.alive = "true";
    const image = document.createElement("img");
    image.alt = this.alt;
    const label = document.createElement("span");
    label.className = "cm-image-label";
    label.textContent = this.alt;
    const status = document.createElement("span");
    status.className = "cm-image-status";
    status.textContent = "图片加载中…";
    element.append(image, label, status);
    const live = () => element.dataset.alive === "true" && element.isConnected;
    const failed = () => {
      if (!live()) return;
      element.style.minHeight = "";
      element.className = "cm-preview-image is-error";
      status.textContent = "图片无法显示";
      view.requestMeasure();
    };
    image.addEventListener("load", () => {
      if (!live()) return;
      element.style.minHeight = "";
      element.className = "cm-preview-image";
      status.textContent = "";
      view.requestMeasure({
        read: () => element.offsetHeight,
        write: (height) => {
          const entry = imageRequests.get(this.key);
          if (live() && height && entry?.request === request) entry.height = height;
        },
      });
    });
    image.addEventListener("error", failed);
    const request = imageRequest(this.context, this.source);
    void request.then((dataUrl) => {
      if (live()) image.src = dataUrl;
    }, failed);
    element.addEventListener("mousedown", (event) => {
      if (event.button !== 0 || view.composing) return;
      event.preventDefault();
      // The preview is a block widget below its source line. Resolve its
      // current DOM position rather than retaining an offset across edits.
      const end = view.posAtDOM(element);
      const line = view.state.doc.lineAt(Math.max(0, end));
      view.dispatch({ selection: { anchor: line.from } });
      view.focus();
    });
    return element;
  }
  destroy(dom: HTMLElement) { dom.dataset.alive = "false"; }
  ignoreEvent(event: Event) { return event.type === "mousedown"; }
}
