import type { Text } from "@codemirror/state";
import { countWords, type DocumentContent } from "../../core/document";

export function snapshot(doc: Text, lineBreak: string): DocumentContent {
  let value: string | undefined;
  return {
    length: doc.length + (doc.lines - 1) * (lineBreak.length - 1),
    read: () => value ??= doc.sliceString(0, doc.length, lineBreak),
  };
}

export interface EditorStats {
  words: number;
  lines: number;
}

// Text is a persistent tree, split on line breaks. Words cannot straddle two
// children. Unchanged branches, including those restored by undo, are reusable.
const statsCache = new WeakMap<Text, EditorStats & { separator: string }>();

function* statsIn(doc: Text, separator: string): Generator<void, EditorStats> {
  const cached = statsCache.get(doc);
  if (cached?.separator === separator) return cached;
  let words = 0;
  let lines = 0;
  if (doc.children) {
    for (const [index, child] of doc.children.entries()) {
      const stats = yield* statsIn(child, separator);
      words += stats.words;
      lines += stats.lines;
      // In a mixed-ending file, a CRLF can straddle a tree boundary.
      if (index && separator === "\n") {
        const before = doc.children[index - 1];
        if (before.length && before.sliceString(before.length - 1, before.length, separator) === "\r") lines--;
      }
      if (index && separator === "\r" && child.sliceString(0, 1, separator) === "\n") lines--;
    }
  } else {
    const text = separator === "\n" ? doc.toString() : doc.sliceString(0, doc.length, separator);
    lines = 1;
    // One leaf can contain a multi-megabyte paragraph. Overlap by one
    // code point so Latin words split between chunks are counted once.
    let overlap = "";
    for (let from = 0; from < text.length;) {
      let to = Math.min(from + 16384, text.length);
      if (to < text.length && (/[\uDC00-\uDFFF]/.test(text[to]) ||
          (text[to - 1] === "\r" && text[to] === "\n"))) to--;
      const part = text.slice(from, to);
      words += countWords(overlap + part) - (overlap ? countWords(overlap) : 0);
      lines += part.match(/\r\n?|\n/g)?.length ?? 0;
      overlap = part.slice(/[\uDC00-\uDFFF]/.test(part[part.length - 1]) ? -2 : -1);
      from = to;
      yield;
    }
  }
  statsCache.set(doc, { words, lines, separator });
  return { words, lines };
}

export function scheduleStats(doc: Text, publish: (stats: EditorStats) => void, separator = "\n") {
  const work = statsIn(doc, separator);
  const step = () => {
    const deadline = performance.now() + 3;
    do {
      const result = work.next();
      if (result.done) {
        publish({ words: result.value.words, lines: doc.length ? result.value.lines : 0 });
        return;
      }
    } while (performance.now() < deadline);
    timer = window.setTimeout(step, 8);
  };
  let timer = window.setTimeout(step, 100);
  return () => window.clearTimeout(timer);
}
