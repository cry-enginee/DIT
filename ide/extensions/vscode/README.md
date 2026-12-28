# DIT Extension for VS Code / Cursor / Antigravity

Zero-dependency extension connecting directly to the pure C DIT engine (`dit lsp`, `dit dap`, `dit dsg`, `dit mcp`).

## Features

- **Real Compiler LSP (`dit lsp`)**: Live zero-execution syntax diagnostics, document symbol outline, standard library & symbol completion, L1 `aardio-ai-docs` hover docs, and go-to-definition for `.aardio`, `.aarjit` (JIT), and `.lua` (Lua 5.5/5.4).
- **Interactive Persistent Debugging (`dit dap`)**: Breakpoints, step into/over/out, cross-language call stacks, live variable inspection & mutation (`setVariable`), and paused-frame evaluation.
- **Visual DSG Form Designer (`DIT: Open Visual Form Designer`)**: Interactive HTML5 form canvas with surgical byte-exact round-trip writeback via `dit dsg`.
- **1-Click AI MCP v2 Integration (`DIT: Copy MCP Server Config`)**: Exposes all 13 `dit mcp` tools (`dit_eval`, `dit_check`, `dit_doc_*`, `dit_dsg_*`, etc.) to Cursor / Claude Code / Antigravity.

## Local Development / Install

1. Open `D:\dit\extensions\vscode` in VS Code / Cursor and press `F5` (Extension Development Host), or symlink into `~/.vscode/extensions/dit-lang-studio`.
2. Configure `dit.executablePath` if `dit-win-x64.exe` is not in the workspace's `runtime/build/` directory.
