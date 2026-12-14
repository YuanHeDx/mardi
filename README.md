# mardi

一款轻量的 macOS Markdown 编辑器。打开本地文件就能写，改动自动保存到原文件。

在排版好的正文里直接编辑。光标移入段落时显示 Markdown 标记，移开后恢复排版。选中文字后可以复制原始 Markdown，也可以用「引用」或「批注」整理要发给 AI 的内容。

## Quickstart · 从源码安装

**目前仅支持在自己的 Mac 上从源码编译安装。** 项目暂未取得 Apple 开发者分发签名和公证，GitHub 历史版本中的 DMG 可能被 macOS 拦截。请按下面的步骤构建本机应用。[了解 macOS 的应用验证机制](https://support.apple.com/zh-cn/102445)

### 1. 准备环境

需要 macOS 13 或更高版本、[Node.js](https://nodejs.org/zh-cn/download)（推荐 24.15 或更新的 24.x 版本，含 npm）、[Rust stable](https://rustup.rs/) 和 Xcode 命令行工具。若尚未安装命令行工具，在终端运行 `xcode-select --install`，等待安装完成。

### 2. 编译应用

在终端依次运行以下命令。首次编译需要联网下载依赖。

```sh
git clone https://github.com/YuanHeDx/mardi.git
cd mardi
npm ci
npm run tauri build -- --bundles app -- --locked
codesign --force --sign - --timestamp=none src-tauri/target/release/bundle/macos/mardi.app
open src-tauri/target/release/bundle/macos
```

### 3. 安装并打开

在弹出的访达窗口里，将 **mardi.app** 拖入「应用程序」。如果已有旧版，先退出并备份旧版应用。启动 mardi，按 `⌘O` 打开一篇 Markdown 文档，或按 `⇧⌘O` 打开整个文件夹。

## 常用操作

| 操作 | 快捷键 |
| --- | --- |
| 打开文件 / 文件夹 | `⌘O` / `⇧⌘O` |
| 通过路径打开 | `⇧⌘P` |
| 显示或隐藏侧栏 | `⌘\` |
| 查找与替换 | `⌘F` |
| 立即保存 | `⌘S` |

在侧栏输入文件名即可筛选。匹配的目录会自动展开，也可以手动收起。清空搜索后，目录树会恢复原来的展开状态。

## 参与开发

安装依赖后，运行 `npm run tauri dev` 启动桌面开发版。运行 `npm test` 和 `cargo test --locked --manifest-path src-tauri/Cargo.toml` 执行前端和原生测试。

[架构说明](docs/architecture.md) · [反馈问题](https://github.com/YuanHeDx/mardi/issues) · [MIT 许可证](LICENSE)
