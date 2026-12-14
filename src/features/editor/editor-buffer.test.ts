import { Text } from "@codemirror/state";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getDocumentStats, isDocumentDirty, initialDocumentSession, readContent } from "../../core/document";
import { scheduleStats, snapshot } from "./editor-buffer";

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("immutable editor snapshots", () => {
  it("defers serialization, preserves CRLF and materializes each version once", () => {
    const doc = Text.of(["first", "中文", ""]);
    const slice = vi.spyOn(doc, "sliceString");
    const content = snapshot(doc, "\r\n");
    const session = { ...initialDocumentSession, document: { path: "/a.md", name: "a.md", content } };
    expect(isDocumentDirty(session)).toBe(true);
    expect(slice).not.toHaveBeenCalled();
    expect(readContent(content)).toBe("first\r\n中文\r\n");
    expect(isDocumentDirty({ ...session, savedContent: "first\r\n你好\r\n" })).toBe(true);
    expect(isDocumentDirty({ ...session, savedContent: "first\r\n中文\r\n" })).toBe(false);
    expect(slice).toHaveBeenCalledTimes(1);
  });

  it("counts mixed text after edits across lines and reuses untouched text", () => {
    vi.useFakeTimers();
    const doc = Text.of(Array(256).fill("Hello42 世界 open-source カナ"));
    const unchanged = doc.children![doc.children!.length - 1];
    const read = vi.spyOn(unchanged, "toString");
    const report = vi.fn();
    scheduleStats(doc, report);
    vi.runAllTimers();
    expect(report).toHaveBeenLastCalledWith(getDocumentStats(doc.toString()));
    expect(read).toHaveBeenCalledOnce();
    const edit = doc.replace(2, doc.line(5).from, Text.of(["中文", "a"]));
    scheduleStats(edit, report);
    vi.runAllTimers();
    expect(report).toHaveBeenLastCalledWith(getDocumentStats(edit.toString()));
    expect(read).toHaveBeenCalledOnce();
  });

  it("cancels pending work on file switches and handles empty documents", () => {
    vi.useFakeTimers();
    const report = vi.fn();
    const cancel = scheduleStats(Text.of(["old"]), report);
    cancel();
    scheduleStats(Text.empty, report);
    vi.runAllTimers();
    expect(report).toHaveBeenCalledExactlyOnceWith({ words: 0, lines: 0 });
  });

  it.each(["\n", "\r", "\r\n"])("counts mixed line endings and chunked long lines for %j files", (separator) => {
    vi.useFakeTimers();
    const source = [
      "a".repeat(17000), "𠮷".repeat(8191) + "字𠮷", "文".repeat(16383) + "\r\n你好",
      "A\r\nB\nC\rD".repeat(128), "a".repeat(16383) + "𐐀" + "b".repeat(20000),
    ].join(separator);
    const doc = Text.of(source.split(separator));
    const report = vi.fn();
    scheduleStats(doc, report, separator);
    vi.runAllTimers();
    expect(report).toHaveBeenCalledExactlyOnceWith(getDocumentStats(source));
    expect(readContent(snapshot(doc, separator))).toBe(source);
  });

  it("preserves blank lines across text tree boundaries in CR-only documents", () => {
    vi.useFakeTimers();
    const report = vi.fn();
    scheduleStats(Text.of(Array(46).fill("")), report, "\r");
    vi.runAllTimers();
    expect(report).toHaveBeenCalledExactlyOnceWith({ lines: 46, words: 0 });
  });
});
