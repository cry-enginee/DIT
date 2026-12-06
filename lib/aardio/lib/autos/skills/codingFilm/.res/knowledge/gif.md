# 织影 · GIF 动图与表情包

GIF 是织影的另一种逐帧输出格式：画面仍由 `av.film`、`av.video`、gdip 和图片素材编排，最后用 `film.gif(path,opt)` 写成无声 GIF。它和 MP4 共用大部分画面能力，但不是 MP4 的替代品。

## 定位：重点是小图，不是只能做小图

GIF 最有价值的场景仍然是小尺寸、短时长、无声的表情包和聊天动图：文件小、兼容性好、到处都能粘贴。因此默认从 240×240、1~3 秒、10 或 12.5fps 开始。

这只是推荐的主战场，不是硬限制。600×800 的社区动图、软件操作演示、录屏片段，以及在录屏上叠加鼠标点击和键盘按键提示，都可以用同一套能力生成。尺寸、时长、颜色复杂度和每帧变化面积越大，GIF 的体积、编码耗时和 256 色限制越明显；画面持续变化、时长较长或追求高清时，应优先考虑 MP4。

| 项 | 表情包默认 | 说明 |
|---|---|---|
| 尺寸 | 240×240 | 也可按社区或教程要求使用 600×800 等尺寸 |
| 时长 | 1~3 秒 | 一个梗或一个动作；教程 GIF 可按内容适当延长 |
| 帧率 | 12.5 或 10 | 10、12.5、20、25fps 都容易得到稳定的厘秒延时；编码器最高支持 50fps |
| 背景 | 纯色，`grain=false` | 渐变、照片和颗粒会明显增大体积；录屏不必强行改背景 |
| 声音 | 无 | GIF 没有音轨；有声音请输出 MP4 |
| 体积 | 通常几百 KB 很正常 | 普通几百 KB 通常无需再压；超大或用户明确要求时再调用 gifsicle |

单个表情包不必走完整的“策划确认 → 新会话编排”流程：问清文案、形象、动作、尺寸和投放平台，直接做出 GIF 给用户看，再按反馈修改。一整套角色表情才值得建立项目和清单。

## 三种画面来源

1. **一张图 + 织影让它动**（首选）：主体可以来自用户图片、`generate_image` 生成的一张图或自绘图。用图片运动、文字入场、弹跳、摇摆、抖动、星光和点击反馈制作动作；前后帧由时间函数计算，不会因为分别生图而漂移。
2. **纯自绘**：简单表情脸、小人、符号、箭头和操作提示可以直接用 gdip 或 `draw` 画。平涂、颜色少，通常体积很小。
3. **生图模型一次生成分格图**：让模型输出 2×2 或 3×3 的 sprite sheet，再切格轮播。同一张图通常比分别生成多张更容易保持画风一致，但格子可能不等分、主体可能漂移、模型可能画出分隔线；先验证一张，不稳定就退回做法 1。

生图时建议让主体居中、四周留白、纯色背景、平涂粗描边、无文字。文字交给织影绘制，便于修改、动画和保证中文正确。当前 `generate_image` 与 `web.rest.aiImage` 都可以提交多图或多个参考图，但一次生成多张仍可能较慢；分格图适合两三个姿态的循环，不应假设模型能提供自然的逐帧中间态。

## 用 `film.gif` 输出

`film.gif(path,opt)` 与 `film.render` 共用影片编排。它按 GIF 自己的帧率取样，不带音频、不出联系表、不做视频闪烁检测。编码器是 `av.video.gif`，不依赖 soImage 或外部程序。

```aardio
import av.film;

var film = av.film(240,240,{duration=2;theme="light";grain=false;audio={musicMode="none";sfxMode="none"}});
var s = film.scene(0,2,{bg=0xFFFFFF});
s.text("收到!",{at=0.35;size=64;bold=true;enter="slam"});
s.text("马上改",{at=0.9;size=34;enter="pop"});

return film.gif("/artifacts/收到.gif",{fps=12.5});
```

`film.gif` 返回 `{path;width;height;frames;seconds;bytes;kb}`。`frames` 是实际写出的 GIF 帧数，不一定等于取样次数：完全相同的相邻帧会自动并入上一帧的延时，静止停留不会无谓增加体积。`scale` 可按比例缩放输出，例如 `{scale=0.5}`；`colors` 为每帧最多颜色数（2~256），`dither=true` 用于大面积渐变或照片，`loop=false` 表示只播放一次。

## 循环动作

循环动作让画面从第一帧就有主体，运动周期整除片长，不需要额外的 hold 参数。停留只要把影片时长写长，静止帧会自动合并。

```aardio
import av.film;

var film = av.film(240,240,{duration=2;theme="light";grain=false;audio={musicMode="none";sfxMode="none"}});
var s = film.scene(0,2,{bg=0xFFFFFF});
s.image("/res/cat.png",{width=170;y=100;enter="none";shadow=false;
	rotate=function(t){ return 6 * math.sin(2 * math.pi * t) }});
s.text("冲鸭",{y=208;size=40;bold=true;enter="none";
	scale=function(t){ return 1 + 0.08 * math.abs(math.sin(2 * math.pi * t)) }});

return film.gif("/artifacts/冲鸭.gif",{fps=10});
```

常用动作可以直接组合：`rotate=function(t){ return 8 * math.sin(2 * math.pi * t / T) }` 摇摆；`y=function(t){ return 110 - 30 * math.abs(math.sin(math.pi * t / T)) }` 弹跳；`scale=function(t){ return 1 + 0.12 * math.sin(2 * math.pi * t / T) ** 8 }` 心跳强调；`s.burst("sparkle",{on=element})` 添加短促点缀。录屏教学则把鼠标光标、点击圆环、`Ctrl + S` 按键卡片等作为普通画面元素画在每一帧上，输出尺寸按原录屏或社区要求设置。

## 分格图轮播

下面的示例把 2×2 素材切成四格，再由织影按时间轮播并叠字。实际生图素材应先检查四格等大、角色位置和画风是否稳定；`split` 的参数是列、行，也可以传上右下左边距裁掉分隔线。

```aardio
import av.film;
import gdip;

var sheet = gdip.bitmap("/res/sheet.png");
var cells = sheet.split(2,2);
var count = #cells;
io.createDir("/res/sprite/");
for(i=1;count){
	cells[i].save("/res/sprite/f" ++ i ++ ".png");
	cells[i].delete();
}
sheet.delete();

var fps,perCell = 10,2;
var film = av.film(240,240,{duration=2.4;theme="light";grain=false;audio={musicMode="none";sfxMode="none"}});
var s = film.scene(0,2.4,{bg=0xFFFFFF});
s.draw(function(g,t,e){
	var i = math.floor(math.round(t * fps) / perCell) % count + 1;
	e.image("/res/sprite/f" ++ i ++ ".png",30,0,180,180);
});
s.text("早安",{at=0.2;y=208;size=40;bold=true;enter="pop"});

return film.gif("/artifacts/早安.gif",{fps=fps});
```

提示词可以从下面开始，再按模型调整：

```text
A 2x2 grid sprite sheet: 4 consecutive animation frames of the SAME character, <action>.
Four equal cells, read left-to-right and top-to-bottom. Identical character design, size and position in every cell; only <body part> changes.
Flat cartoon sticker style, thick outlines, flat colors, pure white background, no grid lines, no borders, no text, no numbers.
```

先定稿主体图，再把它作为参考图提交给分格生成，通常比只用文字更稳定。分格图适合“两三个姿态”的循环；如果模型只给出放下、举起两个极端状态，不要把它当成自然的四帧动画，改用织影对一张图做运动。

## 给已有录屏 GIF 加标注

**读取 GIF 用 gdip，写出用 av.video.gif**。不要把 GIF 当 MP4 直接交给 `s.clip`（它读取视频或 PNG 序列），也不要只取第一帧。下面逐帧回读，保留原尺寸和各帧延时；标注内容、坐标、出现时刻应按真实操作修改。复杂编排可先转成 PNG 帧，再按累计时间选择对应帧绘制。

```aardio
import gdip;
import av.video;
import av.video.gif;

var src = gdip.bitmap("/res/recording.gif");
assert(src,"无法读取录屏 GIF");
var delays = src.getFrameDelays(); //厘秒；不能假设每一帧时长相等
var fr = av.video.frame(src.width,src.height);
var gif = av.video.gif("/artifacts/标注.gif",src.width,src.height);
var pen = gdip.pen(0xFFFF6600,4);
var ink = gdip.solidBrush(0xFF151515);
var paper = gdip.solidBrush(0xFFFFFFFF);
var font = gdip.font("Arial",24,1);
var t = 0;
for(i=1;src.totalFrames){
	src.selectActiveFrame(i);
	fr.clear(0xFFFFFFFF);
	fr.graphics.drawImage(src,0,0,src.width,src.height);
	//示例：在 0.17~0.4 秒的操作片段上叠加点击位置和按键提示
	if(t >= 0.17 && t < 0.4){
		fr.graphics.drawCircle(pen,src.width * 0.7,src.height * 0.45,24);
		fr.graphics.fillRect(paper,16,src.height - 58,160,42);
		fr.graphics.drawString("Ctrl + S",font,26,src.height - 52,ink);
	}
	var seconds = math.max(2,delays[i]) / 100; //不足 2 厘秒按兼容播放器的下限处理
	gif.write(fr,seconds);
	t += seconds;
}
var info = gif.close();
src.delete(); fr.delete(); pen.delete(); ink.delete(); paper.delete(); font.delete();
return info;
```

此例沿用源帧时间点；要在两个源帧之间增加更细腻的点击动画，应重新按目标帧率取样。输出默认循环，源文件只播一遍时可以给写出器指定 `{loop=false}`。

## 体积与 `process.gifsicle`

当前 C 编码器已经做了每帧自适应调色板、变化区域裁剪、相邻相同帧合并和 LZW 压缩。平涂文字与静止背景尤其容易得到很小的文件；在同样的 240×240、约 2 秒、25 帧条件下，实测白底文字约 73KB、渐变加颗粒约 132KB、界面截图摇摆约 310KB，通常不需要额外压缩。几百 KB 在现代网络环境下通常是可接受的，不要为了追求更小而默认损伤画质。

但是**对 GIF 过度要求画质也没有实际意义，边界是尽量不要大于 5MB**；更大的 GIF 如果已经接近视频，通常不如用 MP4。在公众号粘贴或插入超过 5MB 的 GIF 会报错`图像载入失败，来源信息无法识别`，可见太大的 GIF 传播兼容性较差。

当 GIF 明显过大，或用户明确要求压缩时，可调用标准库 `process.gifsicle`。例如：

`import process.gifsicle; var result,err,exitCode = process.gifsicle.get("/input.gif","/output.gif","--optimize=3 --lossy=20")`

`--optimize=3` 通常是低风险的结构优化；`--lossy=20` 会进一步缩小截图类 GIF，但会增加视觉误差（对观感的影响通常可以忽略）。体积太大时可尝试 `--lossy=80` ，对一些图像来说这种误差也许是可容忍的。需要更小文件时可以再考虑 `--colors 256` ，这是限制全片最多 256 色的全局调色板量化，会消除单帧本地调色板并显著减小体积，但它可能损伤插画和渐变，不应默认添加。`--colors 128` 进一步降低颜色预算，可能明显损伤画质。

可用 `--color-info` 检查检查帧的 local color table，但一般无此必要别去浪费 token 。

透明色等高级处理也交给 gifsicle，例如 `process.gifsicle.get("input.gif","output.gif",'-t "#ffffff"')`。新版已把选项放在输入、输出文件之前；需要完全控制顺序时，使用 `process.gifsicle(["-t","#ffffff","input.gif","-o","output.gif"])` 返回进程，再调用 `readAll()`（process.gifsicle  是 process.popen 对象）。`process.gifsicle.workDir` 默认是应用基准目录，相对路径可直接使用，无需先转绝对路径。设透明色不是智能抠图：主体中的同色也受影响，近白边缘不会自动去掉；已有差分帧动画还须检查处置方式和残影，不能保证仅改透明色就得到正确的透明动画。

`get` 的返回值依次是输出文本、错误输出、退出代码；警告可能出现在错误输出中，不能把第二个返回值当退出代码。优先另存，检查退出代码为 0、文件可解码、时长正确、体积有收益，再回看关键帧；确认合适才替换原件，避免失败或无收益的处理覆盖原图。

> 如果旧版 process.gifsicle 出错，请删除 `~/lib/process/gifsicle/_.aardio` 后运行 `import process.gifsicle`重装新版。

## 颜色、透明和常见边界

- 每帧颜色预算最高 256 色；`colors` 越低越省空间，也越容易损失渐变和插画细节。
- `dither=true` 可缓解渐变色带，但会增加细小变化，文件未必更小。
- 编码器最高支持 50fps；很多播放器会把小于 2 厘秒的延时改成 10 厘秒，实际观感可能变慢。
- GIF 没有音轨；有配乐、旁白或复杂长动画应输出 MP4。
- 当前 `av.video.gif` 暂不输出透明背景 GIF。输入位图的半透明像素会按 `matte` 铺成不透明颜色；这不是 GIF 格式完全做不到透明，而是当前编码器保持减法后的明确边界。需要处理透明色等特殊情况时，交给 gifsicle 后处理。
- “只写变化区域”使用 GIF 帧内部的透明索引保存上一帧，并不代表输出拥有透明背景。
- 某些平台用首帧当静态预览。需要首帧可读时，不要让第一帧完全空白。
- 录屏、大尺寸或整屏持续变化的 GIF 可以生成，但应在交付前检查体积；若内容已经接近视频，MP4 通常更合适。

## 检查与交付

先用 `film.lint()` 检查素材、布局和文字，再用 `film.frame(t)` 看首帧、动作中段和尾帧。GIF 交付至少检查：尺寸、总时长、首帧预览、关键动作是否丢帧、文件体积和目标平台限制。视觉模型看单帧只作补充，颜色、位置和尺寸优先用位图或 GIF 回读确定性检查。

## 可选：复制与输出 GIF

复制 GIF 动图与文件：

```aardio 
import win.clip.gif;
win.clip.gif.write(gifFilePath)
```

可解决很多应用粘贴 GIF 异常的问题，也是流行软件 Gif123 的关键代码。

你在 Autos 对话界面可用 `[打开动图](gif-file-path)` 格式输出琏接（可用 HostPath ），以方便用户通过点击、右键菜单快捷打开或复制 GIF。

