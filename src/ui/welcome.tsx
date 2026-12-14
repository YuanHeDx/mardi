import { FileText, FolderOpen, Route } from "lucide-react";
import icon from "../../src-tauri/icons/128x128.png";

interface WelcomeProps {
  onOpenFile: () => void;
  onOpenFolder: () => void;
  onOpenPath: () => void;
}

export function Welcome({ onOpenFile, onOpenFolder, onOpenPath }: WelcomeProps) {
  return (
    <section className="welcome" aria-label="开始使用 mardi">
      <div className="welcome-content">
        <img width="64" height="64" alt="" src={icon} />
        <h1>mardi</h1>
        <button type="button" onClick={onOpenFile}>
          <FileText />打开文件<kbd>⌘O</kbd>
        </button>
        <button type="button" onClick={onOpenFolder}>
          <FolderOpen />打开文件夹<kbd>⇧⌘O</kbd>
        </button>
        <button type="button" onClick={onOpenPath}>
          <Route />输入文件路径<kbd>⇧⌘P</kbd>
        </button>
      </div>
    </section>
  );
}
