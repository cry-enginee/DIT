# DIT 官方小游戏示例集 (`example/games/`)

本目录包含 **10 款**开箱即玩、纯源码编写的 DIT 官方桌面小游戏，统一基于 **`win.ui` + `win.ui.ctrl.d2d`（Direct2D / CoreGraphics GPU 硬件加速）** 编写，零外部素材与零外部 DLL 依赖，涵盖街机射击、键盘打字、休闲益智、棋牌 AI 与经典动作全品类。

## 游戏清单

| 文件 | 名称 | 核心亮点 | 主要操作 |
|---|---|---|---|
| `01_galaga_bee.aardio` | **经典小蜜蜂 (Galaga Arcade)** | 多层视差星空、蜂王/彩蝶/工蜂三阶编队、俯冲突袭 AI、散射/护盾/EMP 炸弹掉落、连击与粒子特效 | `←/→` 或 `A/D` 移动，`Space/↑` 射击，`F` 自动开火，`B/X` 清屏炸弹，`P` 暂停，`R` 重开 |
| `02_typing_master.aardio` | **极速键盘打字 (Typing Master)** | 双模式切换：**星际词雨攻防**（单键/编程词库/高频词）+ **经典指法测速**（实时 WPM/CPM/准确率/连击）+ 底部**交互式分区发光 QWERTY 键盘** | 直接敲击键盘；`F1/F2` 或点击顶栏切模式，`Tab` 切难度/换句段，`Backspace` 修正，`Esc` 重开 |
| `03_snake_neon.aardio` | **霓虹贪吃蛇 (Neon Snake)** | 方向缓冲队列（快速连按转向不误撞）、限时金色加成果实、实墙/穿墙双模式与霓虹粒子 | 方向键 / `WASD` 转向，`G` / `Tab` 切穿墙，`P` / `Space` 暂停，`R` 重开 |
| `04_tetris_blocks.aardio` | **经典俄罗斯方块 (Tetris)** | 7-Bag 公平洗牌、踢墙旋转、落点幽灵投影、`Next` 预览 + `Hold` 暂存槽、消行闪光与连击计分 | `←/→` 移动，`↑/X/Z` 旋转，`↓` 软降，`Space` 硬降，`C` 暂存，`P` 暂停，`R` 重开 |
| `05_breakout_arcade.aardio` | **星际打砖块 (Neon Breakout)** | 鼠标丝滑控板或键盘控板、3 套手工关卡、护甲砖块、道具胶囊（加宽挡板 / 三球分裂 / 生命 +1） | 鼠标滑动或 `←/→` / `A/D` 控板，点击或 `Space` 发球，`P` 暂停，`R` 重开 |
| `06_2048_neon.aardio` | **霓虹 2048 (Neon 2048)** | 4×4 发光方块、合并弹跳动效与飘字加分、支持 **10 步撤销悔棋**、达成 2048 后可继续冲刺高分 | 方向键 / `WASD` 或鼠标拖动滑动，`Z` 悔棋，`R` 重开 |
| `07_minesweeper_pro.aardio` | **经典扫雷 (Minesweeper Pro)** | 初级 (9×9) / 中级 (16×16) / 高级 (24×16) 实时切换、首击保护必开空白区、已翻数字快开（Chord） | 左键翻开（点数字快开周围），右键 / `F` / `Shift+左键` 插旗，`1/2/3` 切难度，`R` 重开 |
| `08_gomoku_ai.aardio` | **五子棋人机对弈 (Gomoku AI)** | 15×15 标准星位棋盘、内置攻防启发式五子棋 AI（识别活四/冲四/活三/双三）、人机/双人切换与五连金线 | 鼠标点击交叉点落子，`Z` 悔棋，`R` 重开 |
| `09_flappy_cyber.aardio` | **赛博飞鸟 (Cyber Flappy)** | 霓虹城市视差剪影、高分段上下微移能量管道、金色能量环 (`+3`) 与勋章结算 | `Space` / `↑` / `W` / 点击鼠标振翅，`P` 暂停，`R` 重开 |
| `10_tank_battle.aardio` | **经典坦克大战 (Tank Battle)** | 可摧毁红砖墙、防弹钢板、老鹰 HQ 核心保卫、三类敌方坦克（标准/高速/重装 2HP）与 3 套战场关卡 | `WASD` / 方向键移动，`Space` / `J` 开火，`P` 暂停，`R` 重开 |

## 运行方式

```powershell
# 1. 命令行运行（支持 x64-jit / x64 / x86）
.\bin\dit.exe run .\example\games\01_galaga_bee.aardio
.\bin\dit.exe run .\example\games\02_typing_master.aardio
.\bin\dit.exe run .\example\games\08_gomoku_ai.aardio

# 2. 零黑窗直接启动（Windows GUI 启动器）
.\launcher.exe .\example\games\10_tank_battle.aardio

# 3. 打包为零解压独立单文件小游戏 EXE
.\bin\dit.exe build .\example\games\06_2048_neon.aardio -o game_2048.exe
```

也可直接在 **DIT Studio** 右侧 `📚 标准库与示例 → 示例 → games/` 中打开阅读源码并一键运行。
