import { useEffect, useState } from "react";
import type { MediaKind } from "../core/workspace";
import type { EditorStats } from "../features/editor/editor-buffer";

interface StatusBarProps {
  stats: EditorStats | null;
  isSaving: boolean;
  kind: "markdown" | MediaKind | null;
}

export function StatusBar({ stats, isSaving, kind }: StatusBarProps) {
  // Most local writes finish in a frame. Only announce longer ones.
  const [showSaving, setShowSaving] = useState(false);
  useEffect(() => {
    if (!isSaving) {
      setShowSaving(false);
      return;
    }
    const timer = window.setTimeout(() => setShowSaving(true), 250);
    return () => window.clearTimeout(timer);
  }, [isSaving]);

  if (!kind) return null;
  const label = kind === "markdown" ? "Markdown" : kind === "image" ? "图片" : "视频";
  return (
    <footer className="status-bar">
      <div>
        {kind === "markdown" && stats && (
          <>
            <span>{stats.words.toLocaleString()} 字</span>
            <span>{stats.lines.toLocaleString()} 行</span>
          </>
        )}
      </div>
      <span>{isSaving && showSaving ? "正在保存…" : label}</span>
    </footer>
  );
}
