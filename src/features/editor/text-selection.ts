import { EditorSelection, Prec, type Range } from "@codemirror/state";
import { Decoration, EditorView } from "@codemirror/view";

const selectedText = Decoration.mark({ class: "cm-selected-text" });
const selectedBreak = Decoration.line({ class: "cm-selected-break" });
const selectedEmptyLine = Decoration.line({ class: "cm-selected-empty" });

// Keep the highlight inside syntax spans. In particular, selecting half a
// heading prefix must not split its hanging margin into two margins.
export const textSelection = Prec.high(EditorView.decorations.of((view) => {
  const { doc, selection } = view.state;
  if (selection.ranges.every((range) => range.empty)) return Decoration.none;
  const marks: Range<Decoration>[] = [];
  for (const { from, to } of selection.ranges) {
    if (from === to) continue;
    marks.push(selectedText.range(from, to));
    // A newline with no selected text on its line still needs a small cue.
    // Only inspect rendered lines, even for Select All on a large document.
    for (const visible of view.visibleRanges) {
      if (visible.to < from || visible.from >= to) continue;
      let line = doc.lineAt(Math.max(from, visible.from));
      while (line.to < to && line.to <= visible.to) {
        // Empty editor lines contain a <br>. Paint before that element,
        // whereas a selection starting at end of text belongs after the text.
        if (!line.length) marks.push(selectedEmptyLine.range(line.from));
        else if (line.to === from) marks.push(selectedBreak.range(line.from));
        line = doc.line(line.number + 1);
      }
    }
  }
  return Decoration.set(marks, true);
}));

// Anchor actions to the first selected row of text, even when a drag starts
// on a blank line. Keep original offsets for the Markdown sent to the toolbar.
export function selectionAnchor(view: EditorView) {
  const { from, to } = view.state.selection.main;
  if (from === to || from < view.viewport.from || from >= view.viewport.to) return null;
  const offset = view.state.doc.sliceString(from, Math.min(to, view.viewport.to)).search(/\S/);
  if (offset < 0) return null;
  const start = from + offset;
  const first = view.coordsAtPos(start, 1);
  if (!first) return null;
  const bounds = view.scrollDOM.getBoundingClientRect();
  if (first.bottom < bounds.top || first.top > bounds.bottom) return null;
  const rowEnd = view.moveToLineBoundary(EditorSelection.cursor(start, 1), true, true).head;
  const last = view.coordsAtPos(Math.min(rowEnd, to), -1) ?? first;
  return {
    x: (first.left + last.right) / 2,
    top: Math.min(first.top, last.top),
    bottom: Math.max(first.bottom, last.bottom),
  };
}
