# DIT 官方小游戏示例集 (`example/games/`)

本目录包含 5 款开箱即玩、纯源码编写的 DIT 官方桌面小游戏，统一基于 **`win.ui` + `win.ui.ctrl.d2d`（Direct2D / CoreGraphics GPU 硬件加速）** 编写，零外部素材与零外部 DLL 依赖，兼顾 60 FPS 流畅手感与清晰的示例可读性。

## 游戏清单

| 文件 | 名称 | 核心亮点 | 主要操作 |
|---|---|---|---|
| `01_galaga_bee.aardio` | **经典小蜜蜂 (Galaga Arcade)** | 多层视差星空、蜂王/彩蝶/工蜂三阶编队、俯冲突袭 AI、散射/护盾/EMP 炸弹掉落、连击与粒子特效 | `←/→` 或 `A/D` 移动，`Space/↑` 射击，`F` 切换自动开火，`B/X` 清屏炸弹，`P` 暂停，`R` 重开 |
| `02_typing_master.aardio` | **极速键盘打字 (Typing Master)** | 双模式即时切换：**星际词雨攻防**（单键/编程词库/高频词）+ **经典指法测速**（实时 WPM/CPM/准确率/连击）+ 底部**交互式分区发光 QWERTY 键盘** | 直接敲击键盘输入；`F1/F2` 或点击顶栏切换模式，`Tab` 切难度/换句段，`Backspace` 修正，`Esc` 重开 |
| `03_snake_neon.aardio` | **霓虹贪吃蛇 (Neon Snake)** | 方向缓冲队列（快速连按转向不误撞）、限时金色加成果实、实墙/穿墙双模式与霓虹粒子 | 方向键 / `WASD` 转向，`G` / `Tab` 切换穿墙模式，`P` / `Space` 暂停，`R` 重开 |
| `04_tetris_blocks.aardio` | **经典俄罗斯方块 (Tetris)** | 7-Bag 公平洗牌、踢墙旋转、落点幽灵投影、`Next` 预览 + `Hold` 暂存槽、消行闪光与连击计分 | `←/→` 移动，`↑/X/Z` 旋转，`↓` 软降，`Space` 硬降，`C` 暂存，`P` 暂停，`R` 重开 |
| `05_breakout_arcade.aardio` | **星际打砖块 (Neon Breakout)** | 鼠标丝滑控板或键盘控板、3 套手工关卡、护甲砖块、道具胶囊（加宽挡板 / 三球分裂 / 生命 +1） | 鼠标滑动或 `←/→` / `A/D` 控板，点击或 `Space` 发球，`P` 暂停，`R` 重开 |

## 运行方式

```powershell
# 1. 命令行运行（支持 x64-jit / x64 / x86）
.\bin\dit.exe run .\example\games\01_galaga_bee.aardio
.\bin\dit.exe run .\example\games\02_typing_master.aardio

# 2. 零黑窗直接启动（Windows GUI 启动器）
.\launcher.exe .\example\games\01_galaga_bee.aardio

# 3. 打包为零解压独立单文件小游戏 EXE
.\bin\dit.exe build .\example\games\01_galaga_bee.aardio -o galaga_bee.exe
```

也可直接在 **DIT Studio** 右侧 `📚 标准库与示例 → 示例 → games/` 中打开阅读源码并一键运行。
