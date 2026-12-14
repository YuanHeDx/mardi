import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RootWorkspace, WorkspaceSnapshot } from "../../core/workspace";
import { workspaceGateway } from "../../infrastructure/tauri/workspace-gateway";
import { useWorkspace } from "./use-workspace";

vi.mock("../../infrastructure/tauri/workspace-gateway", () => ({
  workspaceGateway: {
    listWorkspace: vi.fn(),
    chooseWorkspaceFolder: async () => "/notes",
    rememberProjectRoot: async () => initial.root,
  },
}));

const initial: RootWorkspace = {
  root: { rootPath: "/notes", name: "notes", lastOpenedAt: 0 },
  isExpanded: false, entries: null, collapsedPaths: [], error: null, isLoading: false, isTruncated: false,
};
const snapshot = (name: string): WorkspaceSnapshot => ({
  rootPath: "/notes", rootName: "notes", isTruncated: false,
  entries: [{ name, path: "/notes/" + name, kind: "markdown", children: [] }],
});
let root: Root;
let api: ReturnType<typeof useWorkspace>;
let finish: (data: WorkspaceSnapshot) => void;
function Harness() { api = useWorkspace([initial]); return null; }
beforeEach(() => {
  root = createRoot(document.createElement("div"));
  vi.mocked(workspaceGateway.listWorkspace).mockReset().mockReturnValueOnce(
    new Promise((resolve) => { finish = resolve; }),
  );
  flushSync(() => root.render(<Harness />));
});
afterEach(() => flushSync(() => root.unmount()));

it("respects a root collapsed during its initial scan", async () => {
  flushSync(() => api.toggleRoot(api.roots[0]));
  expect(api.roots[0].isLoading).toBe(true);
  flushSync(() => api.toggleRoot(api.roots[0]));
  finish(snapshot("你好.md"));
  await vi.waitFor(() => expect(api.roots[0].isLoading).toBe(false));
  expect(api.roots[0].isExpanded).toBe(false);
  expect(api.roots[0].entries?.[0].name).toBe("你好.md");
});

it("returns the latest tree to Open Folder after an overlapping search refresh", async () => {
  const pending = api.openWorkspace();
  await vi.waitFor(() => expect(workspaceGateway.listWorkspace).toHaveBeenCalledOnce());
  vi.mocked(workspaceGateway.listWorkspace).mockResolvedValueOnce(snapshot("new.md"));
  await api.refreshAll();
  await vi.waitFor(() => expect(api.roots[0].entries?.[0].name).toBe("new.md"));
  finish(snapshot("old.md"));
  expect(await pending).toEqual(snapshot("new.md"));
  expect(api.roots[0].entries?.[0].name).toBe("new.md");
  expect(api.roots[0].isExpanded).toBe(true);
});
