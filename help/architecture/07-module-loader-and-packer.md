# 07 · 独立模块加载器、独立打包器与在线 URL / 远程包体系设计

> **状态**：已定稿并同步落地（DIT 2.0）  
> **关联文档**：[02-multi-lang-plugin.md](02-multi-lang-plugin.md) · [05-ai-native-ide.md](05-ai-native-ide.md) · [06-concurrency-security-and-packaging.md](06-concurrency-security-and-packaging.md)

---

## 1. 背景与设计目标

在早期的 DIT 架构中，存在三类耦合与隐性缺陷：

1. **加载器与打包器分裂**：运行期模块解析位于 `src/langs/lang_plugin.c` 与各语言插件内，打包期依赖收集在 `src/ide/ide_build.c` 中重复实现了一套扫描与路径解析逻辑；当标准库或业务代码使用 `form.add({ canvas = { cls = "canvas" } })`、`win.loadForm("...")` 等运行期动态加载时，开发态能通过磁盘懒加载执行，打包后的单文件 EXE 却因漏打而静默降级或黑屏。
2. **aardio `lib-x64` 回落逻辑冗余与脆弱**：x64 下同时维护 `lib/aardio`、`lib`、`lib-x64` 三层回落与源码头校验，引入自适应路径漂移风险且膨胀发行包体积。
3. **在线模块 / URL 导入缺位**：脚本无法直接 `import("https://...")` 或通过项目配置文件引入在线库包，也缺少统一的内容寻址缓存、Lockfile 校验与离线固化机制。

本设计确立四大硬原则：

- **单一真源（Single Source of Truth）**：将模块规范解析、项目映射、`dit.lock` 校验、本地内容寻址缓存、跨平台 HTTP/HTTPS 拉取与统一静态依赖扫描收口至独立底座 **`src/pkg/`**，由运行期加载器与构建期打包器共同复用。
- **加载器与打包器职责彻底解耦**：运行期加载逻辑归口于核心运行时（`CORE_SRCS` 中的 `src/pkg/` + 语言导入入口），构建期打包逻辑独立至 **`src/packer/`**（`src/ide/ide_build.c` 退化为极薄 IDE 门面）。
- **aardio 移除 `lib-x64`，统一 `lib` 根**：所有架构（x64 / x86）统一只读 `Bundle VFS → 项目 lib/ → DIT 统一 lib/aardio/`（及环境变量显式指定目录），彻底删除 `lib-x64` 回落分支与分发副本。
- **配置统一收口到项目文件 `dit.toml`**：不新增任何独立 `dit.json`，所有 `[imports]` 别名、在线包源、`[remote]` 安全策略与 `[build]` 选项全部定义在现有项目文件 `dit.toml` 中（兼容 `.aproj` 并允许同目录 `dit.toml` 补充配置）。

---

## 2. 总体三层解耦架构

```text
                ┌────────────────────────────────────────────────────┐
                │          项目配置真源：dit.toml + dit.lock          │
                │  [project] [runtime] [imports] [remote] [build]    │
                └─────────────────────────┬──────────────────────────┘
                                          │
                ┌─────────────────────────▼──────────────────────────┐
                │          共享底座：src/pkg/ (rt_pkg.h/c)           │
                │  • 统一 Specifier：std:/file:/bundle:/http(s)://   │
                │  • Provider 链：Bundle → ImportMap → Local → Remote│
                │  • 纯 C PAL HTTP/HTTPS 拉取 (pal_net + pal_tls)    │
                │  • SHA-256 内容寻址缓存 + dit.lock 完整性校验       │
                │  • 统一依赖扫描器：import/require/cls/loadForm/Lazy │
                └──────────────┬────────────────────────┬────────────┘
                               │                        │
        ┌──────────────────────▼──────┐      ┌──────────▼────────────────────┐
        │   运行期加载器 (CORE_SRCS)   │      │    独立打包器 (src/packer/)   │
        │  • dit / dit-runner 共用    │      │  • dit_packer.h / dit_packer.c│
        │  • 离线优先命中 Bundle VFS  │      │  • 递归树摇本地 + 远程依赖     │
        │  • 远程 URL 按策略拉取/缓存  │      │  • 默认固化 URL 到 DITPK01     │
        │  • referrer 相对 URL 解析   │      │  • 支持 external 运行期热加载  │
        │  • 扩展控件缺失 Fail-Fast   │      │  • 输出动态加载 warnings 诊断  │
        └─────────────────────────────┘      └───────────────────────────────┘
```

### 2.1 目录与编译边界

| 模块 | 路径 | 归属编译组 | 职责 |
|---|---|---|---|
| **共享包/解析底座** | `src/pkg/rt_pkg.h`, `src/pkg/rt_pkg.c` | `CORE_SRCS`（`dit` + `dit-runner` + `dit-test` 共享） | Specifier 解析、`dit.toml` `[imports]`/`[remote]` 读取、纯 C HTTP/HTTPS 拉取、SHA-256 缓存、`dit.lock` 读写与校验、统一源码依赖扫描 |
| **独立打包器** | `src/packer/dit_packer.h`, `src/packer/dit_packer.c` | `PACKER_SRCS`（被 `dit` / `dit-test` 链接，不编入 `dit-runner`） | 依赖图闭合（本地 + 远程 URL + `cls` + `loadForm`/`loadcode` + `*LazyMap`）、字节码编译（`=ditp`）、PE 子系统/图标修补、`DITPK01` / `DITDIR01` 封装与 `--inspect` |
| **IDE 门面** | `src/ide/ide_build.c` | `IDE_SRCS` | 仅保留 `ide_build_pack` / `ide_build_inspect` 极薄转发，以及 `ide_preflight_check` / `ide_profile_jit` |
| **PAL TCP 原语** | `src/pal/pal_net.{h,_win.c,_posix.c}` | `PAL` | 新增跨平台 `pal_net_connect_tcp(host, port, timeout_ms, &sock)`，与现有 `pal_tls` 组合实现零外部依赖 HTTPS 客户端 |

---

## 3. aardio 统一 `lib` 目录规范（移除 `lib-x64`）

### 3.1 统一查找优先级（x64 与 x86 完全一致）

1. **已挂载单文件/多文件 Bundle（`DITPK01` / `DITDIR01`）**：
   - `lib/aardio/<rel>{.aardio,/_.aardio}` → `lib/<rel>{.aardio,/_.aardio}` → `<rel>{.aardio,/_.aardio}`；
   - 若请求为 URL（或经 `dit.toml` `[imports]` 映射到 URL），优先命中 `remote/<sha256(url)>.aardio`。
2. **项目文件 `dit.toml` `[imports]` 映射**：
   - 精确键或前缀键命中后，重定向至目标本地路径或远程 URL（由 `src/pkg/` 统一解析）。
3. **显式环境变量覆盖**：`DIT_AARDIO_LIB` / `AARDIO_LIB`（不再使用 `AARDIO_LIBX`）。
4. **项目本地 `lib/`**：入口脚本所在目录及向上探测到的项目根（含 `dit.toml` 或 `default.aproj`）下的 `lib/`。
5. **DIT 统一标准库 `lib/aardio/`**：相对可执行文件目录（`.`、`..`、`../..`）或工作目录的 `lib/aardio/`。

### 3.2 移除清单

- 删除 `src/langs/aardio/aau_proto.c`、`src/langs/aardio/aau_stdlib.c` 与打包器中全部 `lib-x64` 探测、路径判定与回落分支；
- 删除 `tools/package_dist.py` 中对 `example/aardio/lib-x64` 与 `example/aardio/lib` 历史回落目录的拷贝，发行包 `runtime/distribuild/lib/aardio/` 只保留纯净统一的 DIT 标准库。

---

## 4. 项目文件 `dit.toml` 扩展定义（无需独立 JSON）

所有模块别名、远程安全策略与打包选项统一写入 `dit.toml`：

```toml
[project]
name = "my-app"
version = "1.0.0"
lang = "aardio"
entry = "main.aardio"
icon = "app.ico"

[runtime]
jit = true
mode = "shared"

# 模块别名与在线 URL 映射（支持精确键与尾部 "/" 前缀映射）
[imports]
"myorg.csv" = "https://pkg.example.com/dit/csv@1.2.0/_.aardio"
"myorg.net/" = "https://pkg.example.com/dit/net@2.1.0/"
"local.helper" = "./extra/helper.aardio"

# 远程加载与安全策略（运行期加载器与打包器共享）
[remote]
allow_hosts = "pkg.example.com,cdn.internal.local"   # 逗号分隔白名单（支持 *.domain 通配；空=允许任意 HTTPS）
offline = false                                       # true = 严禁联网，仅读 Bundle 与本地缓存
require_lock = false                                  # true = 必须命中 dit.lock 且 SHA-256 一致
allow_insecure_http = false                           # 默认仅允许 https://（127.0.0.1/localhost 除外）
external = "https://pkg.example.com/plugins/"         # 逗号分隔 URL/前缀：打包时不固化，留待运行期热加载

[build]
publish = "single"                                    # single (DITPK01) | multi (DITDIR01)
gui = true                                            # 可选：强制 GUI 子系统
preload = ""                                          # 逗号分隔额外预打包模块/文件
assets = ""                                           # 逗号分隔静态资源路径
```

> 若项目使用旧版 `default.aproj`（XML），仍完全兼容；如需声明 `[imports]` / `[remote]`，在同目录放一份 `dit.toml` 即可叠加生效。

---

## 5. `import` URL 与在线包处理规范

### 5.1 支持语法与解析链路

- **直接 URL 导入**：
  - aardio：`import("https://host/path/mod.aardio")`、`global.import("https://...")`
  - Lua / JS / PHP / Starlark：经同一 `rt_pkg` 底座接入各自的 `require`/`import`/`load`
- **通过 `dit.toml` `[imports]` 别名导入**：
  - 源码写 `import myorg.csv;` → `rt_pkg_resolve_alias` 查 `dit.toml` `[imports]` → 得到 `https://pkg.example.com/dit/csv@1.2.0/_.aardio` → 进入同一远程拉取/缓存/固化管线。
- **相对依赖解析（`referrer` 传递）**：
  - 远程模块 `https://host/pkg/a/_.aardio` 内部若写相对导入 `./helper.aardio` 或同包导入，加载器以当前模块规范 URL 为 `referrer` 计算目标 URL；禁止 `..` 越界访问本地文件系统。

### 5.2 两级本地内容寻址缓存与 `dit.lock`

- **缓存根目录**：
  - 环境变量 `DIT_PKG_CACHE` 优先；
  - Windows 默认 `%LOCALAPPDATA%\dit\cache\modules`（回落 `%TEMP%\dit-pkg-cache`）；
  - Linux / macOS 默认 `$XDG_CACHE_HOME/dit/modules` 或 `$HOME/.cache/dit/modules`。
- **存储结构**：以 `url_hash = hex(SHA-256(canonical_url))` 为键，落盘 `<cache>/<url_hash>.mod`（载荷）与 `<cache>/<url_hash>.meta`（记录 `url`、`sha256`、`size`、`etag`、`fetched_at`）。
- **Lockfile（`<project_root>/dit.lock`）**：
  - 纯文本确定性格式（每行 `v1 <sha256> <vpath> <url>`），随代码提交版本库；
  - 读取或打包命中 URL 时自动比对内容 SHA-256；若 `require_lock = true` 且未在 `dit.lock` 中登记或哈希不匹配，直接失败阻断（防供应链漂移/篡改）；
  - 首次非冻结模式下拉取成功后自动写入/更新 `dit.lock`。

### 5.3 安全策略与纯 C HTTP/HTTPS 拉取

- **传输层**：基于 `pal_net_connect_tcp` + `pal_tls`（`pal_ssl_create`，开启 SNI 与证书链校验 `verify_peer = 1`），100% 纯 C 跨平台、零第三方库依赖。
- **协议限制**：
  - 默认拒绝明文 `http://`（仅对 `127.0.0.1` / `localhost` 本机开发测试豁免，或由 `dit.toml` `allow_insecure_http = true` 显式放行）；
  - 严格执行 `allow_hosts` 白名单（支持精确主机与 `*.example.com` 通配）；
  - 支持 `Content-Length`、`Transfer-Encoding: chunked`、最多 5 跳 301/302/307/308 重定向（重定向目标同样重新校验协议与 `allow_hosts`！）以及单模块体积上限（默认 16 MiB）。

### 5.4 开发态 vs 打包态（离线固化 vs 运行期热加载）

| 场景 | 解析路径 | 行为 |
|---|---|---|
| **开发态（`dit run`）** | `dit.toml [imports]` → `LocalCache` → 联网 `HTTPS GET` → 校验/写 `dit.lock` | 首次联网拉取并缓存；后续运行毫秒级命中本地缓存；支持 `DIT_PKG_RELOAD=1` 强制刷新 |
| **打包态默认（离线固化）** | `dit_packer` 扫描本地 + `[imports]` + URL → 拉齐并校验 `dit.lock` → 编译为 `=ditp` 字节码写入 `DITPK01`（虚拟路径 `remote/<sha256(url)>.aardio`） | 独立 EXE 运行时优先命中 `BundleProvider`，**100% 离线、零网络延迟、不受外网波动影响** |
| **打包态 `external`（热加载）** | URL 命中 `dit.toml` `[remote].external` 或 CLI `--external` | 打包器跳过固化并记录提示；独立 EXE 运行期通过内建 `rt_pkg` 按 `allow_hosts` + `dit.lock` 动态拉取并本地缓存 |

---

## 6. 消除懒加载漏打的四道工程防线

1. **统一静态扫描器（`rt_pkg_scan_aardio_deps`）**：
   - 覆盖 `import foo.bar` / `import("...")` / `global.import("...")`（含 `http(s)://` URL）；
   - 自动扫描 UI 控件表 `cls = "<name>"`（含 `checkbox/radiobutton/radio/groupbox → button` 映射与 `cls = "*.aardio"`），递归收集 `win.ui.ctrl.<name>`；
   - 自动扫描 `loadForm("...")` / `loadcode("...")` 字面量脚本路径；
   - 继续支持 `*LazyMap = { ... }` 声明式懒加载表（如 `gdip`）。
2. **扩展控件缺失 Fail-Fast（[metaProperty.aardio](file:///d:/dit/lib/aardio/win/ui/ctrl/metaProperty.aardio)）**：
   - 对 `canvas`/`custom`/`plus`/`richedit`/`listview`/`vlistview`/`treeview` 等专用扩展控件，若动态加载失败不再静默吞错退化为 `STATIC`，直接抛出明确异常指出缺失控件模块。
3. **打包期动态加载诊断告警**：
   - `dit build` 输出的 JSON 增加 `warnings` 字段，对非常量 `global.import(expr)`、`loadForm(expr)` 或未能解析的 `cls` 给出文件与行号提示。
4. **独立沙箱验收 + `win.ui.agent` 语义审计**：
   - 打包产物脱离开发目录（无外部 `lib/`）验证运行，GUI 窗口同步通过 `win.ui.agent` 校验零越界、零重叠、零控件降级。
