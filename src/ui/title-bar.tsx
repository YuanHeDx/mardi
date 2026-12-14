import { FileText, PanelLeft } from "lucide-react";

interface TitleBarProps {
  title: string;
  dirty: boolean;
  sidebarVisible: boolean;
  onToggleSidebar: () => void;
  onOpenFile: () => void;
}

export function TitleBar({
  title,
  dirty,
  sidebarVisible,
  onToggleSidebar,
  onOpenFile,
}: TitleBarProps) {
  return (
    <header className="title-bar" data-tauri-drag-region="deep">
      <div className="title-bar-left" data-tauri-drag-region>
        <span className="traffic-light-spacer" data-tauri-drag-region />
        <button
          aria-label={sidebarVisible ? "隐藏文件树" : "显示文件树"}
          aria-pressed={sidebarVisible}
          className="icon-button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={onToggleSidebar}
          title={sidebarVisible ? "隐藏侧栏 (⌘\\)" : "显示侧栏 (⌘\\)"}
          type="button"
        >
          <PanelLeft />
        </button>
      </div>

      <div className="window-title" data-tauri-drag-region>
        <span>{title}</span>
        {dirty && <span className="dirty-indicator" aria-label="尚未保存" />}
      </div>

      <div className="title-bar-actions" data-tauri-drag-region>
        {!sidebarVisible && (
          <button className="icon-button" type="button" aria-label="打开文件" title="打开文件 (⌘O)" onClick={onOpenFile}>
            <FileText />
          </button>
        )}
      </div>
    </header>
  );
}
