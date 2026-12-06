# 织影 · 阶段 2：编排影片

## 开工

1. 读项目 HANDOFF.md（简报、分镜、招牌镜头、素材、决定、待定）。涉及核心信息、事实、规格或预算的待定项先问；已确认风格下的版面与动效细节自行判断，不要求用户辨别专业微差。
2. 读 av.film 指南 `~/docs/library/av/film/index.md`（API 以它为准，本文不重复）。
3. 检查 res/ 素材是否齐。分镜里标了 AI 配图的先生成（见「AI 配图」）；缺图先用占位或 draw 顶上，交付时说明。
4. HANDOFF 阶段改为「编排中 v1」。

## 分工：声明元素装内容，自绘做招牌

- **内容型用声明元素**：文字、清单、数字、截图卡片、代码、对话、外部画面（序列帧/MP4）——每支片都一样，一行一个。入场、打字节奏、音效、排版、不抖这些手艺已经在库里，不要再手画一遍。
- **独特型用自绘**：这支片才有的画面（游戏、示意动画、招牌动效）。自绘没有上限：`g` 就是原生 gdip，卡片词给它现成的外框，`e.box` 让它对准声明元素，它自己的事件时刻表是画面和音效的共同来源。
- **每支片至少一处招牌自绘**（策划时已写进 HANDOFF）。不要为省事把招牌镜头降级成预设的堆叠；也不要把内容型画面重新手画。
- 尺子：样板自绘（卡面、打字、透明度……库里已有的）越少越好；招牌自绘不计成本。

## 脚本约定（film.aardio）

- 分镜一行 ↔ 脚本一段，段首注释写分镜编号和时间；时间用全局秒；文案逐字照抄分镜。
- 共享时刻用变量或元素引用（`brand.at`、`ask.done`、`on=logo`）；招牌画面的事件写成一张表（`beats`），画面和 `sfx` 列表都读它。
- 招牌自绘超过一屏就拆到 `res/visuals.aardio`（`loadcodex` 载入，返回画面函数与时刻表），脚本只留编排。
- 没有 CSS/DOM：动画就是时间 t 的函数（关键帧表或 `function(t)`）。

```aardio
//<项目名>：分镜见同目录 HANDOFF.md（#编号对应下面各段）
import av.film;
var film = av.film(1920,1080,{duration=8;theme="midnight";bpm=120;music="tech"});

//#1 0–3 钩子：品牌名砸下，一句需求打进输入框、发送（声明元素：动作和音效都是现成的）
var s1 = film.scene(0,3);
var brand = s1.text("品牌名",{at=1;style="hero";enter="slam"});
film.sfx(brand.at,"riser",{dur=1}); //蓄力，正好结束在落地
s1.chat("一句话需求",{at=1.4;width=900});

//#2 3–6 招牌镜头：这支片才有的画面 → 自绘；时刻写进一张表，画面和音效共用
var beats = {close = 1.2}; //本地秒：光环在这一刻闭合
var s2 = film.scene(3,6,{transition="wipe"});
s2.draw(function(g,t,e){
	var p = e.progress(0.1,beats.close,"easeInOutCubic");
	if(p <= 0) return;
	e.glow(960,470,300,"accent",0.22 * p);
	g.drawArc(e.pen("accent",16,0.14),760,270,400,400,-90,360 * p); //辉光笔：宽的半透明笔垫底
	g.drawArc(e.pen("accent",3),760,270,400,400,-90,360 * p);
	var k = e.progress(beats.close,beats.close + 0.6,"easeOutCubic"); //闭合后一圈冲击波扩散淡出
	var r = 200 + 90 * k;
	if(k > 0 && k < 1) g.drawEllipse(e.pen("accent",3,1 - k),960 - r,470 - r,r * 2,r * 2);
},{at=3;sfx={{beats.close,"impact",gain=-6}}});
s2.text("**一句话**，做成片",{at=3 + beats.close;style="title";pos="bottom"});

//#3 6–8 收尾（这是完整的 8 秒骨架，按正式分镜扩充）
film.scene(6,8,{transition="fade"}).text("行动号召",{at=6.2;style="subtitle"});

return film.render("/artifacts/项目名.mp4");
```

## 检查循环

1. 首版或大改先看静帧：用 codeReplacement 把最后一行 `return film.render(...);` 换成
   `film.sheet("/artifacts/check.png",{times={4.2;6.5;7.5}}); return film.lint();`（时刻取自分镜；单帧用 `film.frame(t,路径)`）。检查重叠、出界、文案完整和可读性。小改不必重复这一步。
2. **先做声音预检，再做 MP4**：在脚本末尾、`film.render` 之前调用 `autos.skills.codingFilm.audioPreview`，只构建音频，不创建视频：

   ```aardio
   import autos.skills.codingFilm;
   var audioPreview = autos.skills.codingFilm.audioPreview(film,{
       dir="/artifacts/audio-preview";
       segmentSeconds=5;
       bits=16
   });
   if(!audioPreview.audioOk) error("音频预检失败，请先看 " ++ audioPreview.reportPath,2);
   ```

   这一步生成 `soundtrack.wav`、`audio-report.json` 与 `preview-01-intro.wav`、`preview-02-middle.wav`、`preview-03-outro.wav`。先听三段，再决定是否继续整片渲染；报告里的 `audio.bars`、`audio.eventMetrics`、总线 duck 数据用于定位，不替代人工听感。
3. 渲染：`execute_code(code="<项目>/film.aardio")` 返回报告（lint、flicker、audio、sheet、耗时）；确认布局和声音后再整片渲染。联系表不代表所有帧，时间性问题看连续帧或回读 MP4。
4. 在同一对象上改了普通元素/场景字段，先 `film.invalidate()`；通常修改脚本再运行即可。追加元素、切换草稿会自动重建。
5. 几何、颜色、字重这类问题用 `film.frame(t)` 返回的位图 `getPixel` 量，不靠看。视觉模型只作补充：它曾把对准的光环判成偏移、把 3px 的细条判成没有；不要把它的审美偏好当 bug，更不要把一张静帧的评分当整片验收。

## 交付前自检

- lint 无 error；每条 warn 要么修，要么在 HANDOFF 写明保留理由。info 看一眼（阅读时间不足、自动缩小等）。
- flicker 没有未解释的事件。出现事件先看 `*.flicker.png`，按提示定位（如自绘内容突然出现/消失、入场透明度错误）；确属有意急变则记录理由，不为凑零事件乱改效果。零事件也不保证整片完全没有问题。
- 逐行对照分镜：场景齐全，文案逐字一致，命中时刻对，招牌镜头到位。
- 有声混音目标约 -16 LUFS、真峰值上限 -1.5 dBTP；报告测的是编码前 PCM，AAC 编码后峰值可能略升，不能冒充成片回读指标。静音片的 -200 是静音标记，不当故障。
- 机器检查负责可测的错误，AI 负责文案、构图与细节，用户只需判断可读性、节奏、喜好和明显不适。

## 交付与改版

- 回复：MP4 路径、联系表、3~5 句说明（时长、结构、配乐、渲染耗时）；请用户看片后回答简单的问题：哪里太快/太慢、哪句看不清、配乐喜不喜欢、有没有闪一下/抖一下/不舒服的地方。不问技术问题。
- HANDOFF 版本记录写：vN、日期、指标（时长、lint/闪烁、耗时）、用户反馈原话、AI 自查、改动，区分来源。
- 改版：先把上一版产物移到 `artifacts/vN/`，同时复制对应的 film.aardio（及 res/ 里的自绘文件）和 HANDOFF.md（不只留 MP4，否则无法重现）；再小改脚本、重渲染。影响分镜的改动同步分镜表，素材修订用新文件名。
- 渲染失败会报错，旧 MP4 保留，未完成文件另存为 `.rendering.mp4`。先保留证据、修因再重跑，不把残片当交付物。
- 反馈解读：「闪一下/抖一下/不舒服」哪怕用户说不确定，也当真问题——先逐帧测量（flicker 条带、连续几帧 film.frame）定位，别先改动效。「太快」→ 延长停留或减字；「看不清」→ 加大字号、延长停留、查对比度；「太吵/盖住了」→ 调音效 gain 或换配乐风格。用户多用笔记本/手机外放听，听感描述当线索。

## 手艺提示

- 标题 + 短清单/短句：不写 pos，让它们一起居中堆叠（紧凑）；`pos="top"` 留给下面内容很高、或要固定标题栏的场景。
- 小字（代码、说明）在 1080p 下 ≥32px 手机才看得清；代码特写只放 3~5 行并停够时间，长文件摘关键行、行号写原文件的。
- 画面里的数字要能被画面证实（写「30 行」却只显示 8 行，懂行的观众会较真）：摘行时加一个小自绘（缩略条、计数）证明全貌。
- 对话、代码是演绎的业务场景时写 `caption="对话演绎"` 之类的说明，不冒充真实记录；产品界面用真实截图。
- burst 星光默认在同层目标后面爆发，保住 logo/文字主体；大小跟随目标，冲击环和星星避让邻近静态元素。动态/自绘内容仍看静帧核对；`behind=false` 保留前景效果，`radius=像素` 自定大小且不避让。
- 结尾网址/行动号召至少用 subtitle 字号，停留 ≥2 秒。
- 视觉模型评联系表：重叠、出界、看不清要修；配色、风格这类审美建议对照简报和用户意见再定，别照单全收（例如快剪的强调色背景是刻意的）。
- 耗时：20 秒 1080p 约 20~30 秒；33 秒、带序列帧和整场自绘的正式片约 70 秒。全屏图片慢推最贵（逐帧高质量重采样，为了不抖）。

## 自绘菜单

招牌画面由几种基本手法组合而成。下面每条只演示一种手法（都在 4 秒场景 `s` 里跑过），按内容自己组合，不要整块照抄。规则只有几条：按不透明画（整体淡入淡出是引擎的事）；画面只依赖 `t` 和固定种子；`e.brush`/`e.pen` 自动释放，自己 new 的 gdip 对象要 delete；缩放可能为 0 时先 return（GDI+ 的 scale(0) 报错）。

```aardio
//① 光晕 + 辉光笔：先垫柔光，再用宽的半透明笔垫在细线下面
s.draw(function(g,t,e){
	e.glow(960,540,260,"accent",0.25);
	var pts = [[560,640],[760,440],[960,560],[1160,380],[1360,480]];
	g.drawLines(e.pen("accent",14,0.14),pts);
	g.drawLines(e.pen("accent",3),pts);
},{at=0});
```

```aardio
//② 画出来：线条按进度生长（弧用 sweep 角，折线用点数），笔尖带一颗亮点
s.draw(function(g,t,e){
	var p = e.progress(0.2,1.4,"easeInOutCubic");
	if(p <= 0) return;
	g.drawArc(e.pen("accent",4),760,340,400,400,-90,360 * p);
	var a = (-90 + 360 * p) * math.pi / 180;
	g.fillCircle(e.brush("fg"),960 + 200 * math.cos(a),540 + 200 * math.sin(a),6);
},{at=0});
```

```aardio
//③ 火花：解析式（位置是“事件后第几秒”的函数），种子固定 → 任意帧可单独渲染
var hit = 1.0;
s.draw(function(g,t,e){
	var age = t - hit;
	if(age < 0 || age > 0.8) return;
	var fade = 1 - age / 0.8;
	e.glow(960,540,160 * fade,"accent",0.5 * fade); //命中瞬间的闪光
	var pen = e.pen("accent",3,fade);
	for(i=1,24){
		var ang = av.video.random(e.seed,i) * math.pi * 2;
		var d = (40 + av.video.random(e.seed,i + 100) * 220) * (1 - math.exp(-5 * age)); //越来越慢地飞远
		var x,y = 960 + math.cos(ang) * d,540 + math.sin(ang) * d;
		g.drawLine(pen,x,y,x - math.cos(ang) * 20 * fade,y - math.sin(ang) * 20 * fade);
	}
},{at=0;sfx={{hit,"impact"}}});
```

```aardio
//④ 运动：弹簧过冲（出现）、衰减振荡（落地挤压）、平滑抖动（受击），都是 t 的纯函数
s.draw(function(g,t,e){
	var V = av.video;
	var sc = V.spring(t - 0.2,2.2,0.35);
	if(sc <= 0.001) return;
	var sq = 1 + 0.15 * V.decay(t - 1.2,3,9);
	var dx = V.wiggle(t,24,10 * e.progress(1.2,1.25) * (1 - e.progress(1.25,1.6)),7);
	g.translate(960 + dx,540);
	g.scale(sc * sq,sc / sq);
	g.fillRoundRect(e.brush("accent"),-120,-120,240,240,36);
},{at=0});
```

```aardio
//⑤ 逐条显露：裁剪成细条，每条按自己的进度擦开（交替方向），连起来就是完整的字
s.draw(function(g,t,e){
	var lay = e.text("织影",960,540,{size=220;bold=true;color="accent";alpha=0.14}); //先垫一层淡字：过程中骨架始终可读
	var x0,y0,bh = 960 - lay.width / 2,540 - lay.height / 2,lay.height / 12;
	for(i=0,11){
		var w = lay.width * e.progress(0.1 + i * 0.05,0.8 + i * 0.05,"easeInOutCubic");
		if(w <= 0) continue;
		var saved = g.save();
		var bx = i % 2 ? x0 + lay.width - w : x0;
		g.setClipRect(bx,y0 + i * bh,w,bh + 0.5,1/*Intersect*/);
		e.text("织影",960,540,{size=220;bold=true;color="accent"});
		g.restore(saved);
		if(w < lay.width) g.fillRectangle(e.brush("fg",0.9),(i % 2 ? bx : bx + w) - 1,y0 + i * bh,2,bh); //擦开的前沿：一道亮线
	}
},{at=0});
```

```aardio
//⑥ 取景：同一个画面函数，整屏画一份，再缩小、平移、时间错开放进小卡片（卡片词给现成的外框与裁剪）
var orbit = function(g,t,e){
	e.glow(500,300,200,"accent",0.3);
	g.fillCircle(e.brush("accent"),500 + 160 * math.sin(t * 2),300,40);
}
s.draw(orbit,{at=0});
s.draw(function(g,t,e){ g.scale(0.4,0.4); g.translate(-250,-100); orbit(g,t + 0.5,e); },{at=0;x=1500;y=800;width=400;height=240;bg=true;border=true});
```

```aardio
//⑦ 叠在声明元素上：e.box 拿到代码片段的位置，标注跟着它（改字号、换位置都不用改自绘）
var code = s.code('var radius = 12;',{at=0.2;size=60;speed=0;enter="fade"}); //目标 fade 入场：e.box 不含它自己的位移
s.draw(function(g,t,e){
	var b = e.box(code,"12");
	var a = e.progress(0.8,1.1);
	g.drawRoundRect(e.pen("accent",3,a),b.x - 10,b.y,b.width + 20,b.height,12);
	e.text("改这里",b.x + b.width / 2,b.y - 40,{size=36;color="accent";alpha=a});
},{at=0.2});
```

```aardio
//⑧ 事件表：画面按表里的时刻画，音效按同一张表配；改节奏只改表
var beats = {hits = {0.6;1.1;1.6};done = 2.4};
var sfx = {};
for(i,h in beats.hits) table.push(sfx,{h;"pop";pitch=i * 3});
table.push(sfx,{beats.done;"success"});
s.draw(function(g,t,e){
	for(i,h in beats.hits){
		var k = e.progress(h,h + 0.4,"easeOutBack");
		if(k > 0) g.fillCircle(e.brush("accent"),760 + i * 100,540,24 * k);
	}
	if(t >= beats.done) e.text("完成",960,660,{size=48;color="accent"});
},{at=0;sfx=sfx});
```

**从轮子学手艺**：引擎自己的卡片、代码面板、对话也是用同样的 gdip 与 `av.video` 工具画的。遇到自绘难题，先读 `~/lib/av/film/_.aardio` 里对应的函数：

| 想学 | 读 |
|---|---|
| 投影只画在卡外（Exclude 裁剪）、内容按圆角裁剪、标题栏 | `cardShadow`、`paintCard`、`paintTitleBar` |
| 逐字打字、光标闪烁、发送键由暗转亮并轻跳 | `paintChat` |
| 代码逐行打字、跟行滚动、选框、旧片段上浮/新片段回弹、长行分条渐隐 | `paintCode`、`paintCodeEdit`、`paintEditBox` |
| 步骤依次点亮（颜色插值 + 轻弹）、圆角小卡 | `drawList`、`paintChip` |
| 整体透明度作用在整组画面（先画到透明图层再合成） | `drawCustom` |
| 运动图片不抖（C 重采样 + 世界变换判断）、卡内推近 | `paintPicture`、`dcMethods.image` |
| 柔光（路径渐变画刷缓存 + 缩放） | `dcMethods.glow` |
| 星光、彩纸（解析粒子） | `~/lib/av/video/particles.aardio` |

## AI 配图（生成与编辑）

- 首选复用 res/ 中合适的图。生成新图用 `generate_image`；编辑用同一个工具的 `originalImages=["源图完整路径"]` 加修改提示词，单张也用数组。可提供多张参考图，实际能力由服务端决定；当前接口不支持编辑时保留原图，改用渐变、自绘或局部裁切，不另造复杂管线。
- `saveDir` 用项目 res/ 的完整目录路径；`fileNames=["bg-intro-v2.png"]` 按输出顺序命名，编辑另存、不覆盖源图。成功始终返回路径数组；`n` 默认 1，需要多个候选时再明确指定，分次生成可能逐次计费，不重试失败请求。`outputFormat="png"`；尺寸按接口支持选择，横屏可从 `1664x928`、竖屏从 `928x1664` 起步，不保证服务端严格按请求尺寸返回。没有可用接口时提示用户配置「AA » 设置 » 生成图像」，不读取或展示密钥。
- 背景提示词：主体、构图、**文字留白位置**、统一色调、细节少；同片共用一段画风描述。背景和概念插画可加 `No text, no letters, no logos, no watermark.`。编辑时写清“只改什么、保留什么”，例如保留主体与构图，只压暗左侧并清除干扰，给标题留白。
- 真实 logo、截图、代码和图表不交给生成模型重画；要准确就用真素材、code 元素或 draw。模型编辑也不能保证精确保留文字/品牌细节。
- 用作背景：`bg={image="/res/bg-intro.png";grain=3}`（深色平滑图防色带的起点，不是所有图片都要加）；插画用 `s.image(...)`。生成/编辑后检查畸形、意外文字与水印，并叠上片中文字看可读性；不为一张背景追求无休止重抽。
- HANDOFF 素材表记录文件、用途、提示词；编辑另记源文件和改动。提示词不能重建同一张图，源图与采用版本都要留存。

## 声音策略

先决定声音策略，再决定画面镜头数量；不要把“镜头很多”直接等同于“音乐要切很多段”：

1. 是普通的较长场景、段落强弱本身就是内容吗？用 `musicMode="sectioned"` + `sfxMode="auto"`，让场景强度驱动配乐。
2. 是短页面/PPT 蒙太奇、页面频繁切换但希望观众感觉仍在同一首音乐里吗？用 `musicMode="continuous"`，再选 `sfxMode="manual"` 或筛选后的显式音效；不要把每个页面分类直接当成音乐段落。
3. 只要命中音效、不要背景床吗？用 `musicMode="none"`；完全不想要脚本音效才用 `sfxMode="none"`。
4. 有配音或真人录音吗？先决定谁是主角：配音优先时用 `duck=false` 或显式 `{amount;voiceAmount}`，先生成 WAV/报告试听，再做整片 MP4。
5. 需要拍点相位吗？写 `beatOffset`，不要通过删掉 `bpm` 隐藏拍点提示；拍点是质量目标，不是强行改镜头的硬约束。

配乐模式确定后，先调用 `autos.skills.codingFilm.audioPreview(film,...)`。试听 `intro / middle / outro` 三段，检查：配乐有没有“换台”、音效是否有因果且听得见、配音是否被盖住、片尾是否自然收束。报告区分 `audio.filmEvents`（影片脚本产生的音效）与 `audio.premixEvents`（加入配乐、配音后的预混事件）；用户只说“音乐不行”时先冻结画面时间线，检查 `audio.buses.music` 的闪避量、`audio.bars` 的每小节响度和 `eventMetrics`，再改声音策略。

## 配音（可选）

分镜写了配音才做。影片只认音频：`s.audio` 能放任何音频文件（TTS 合成的、真人录的、用户给的 mp3）；`autos.skills.codingFilm.tts` 负责把台词变成音频文件。

```aardio
import av.film;
import autos.skills.codingFilm.tts;
var tts = autos.skills.codingFilm.tts;

//角色表：角色名 = 音色 ID，或 {voice;rate=语速倍率;pitch=音高 Hz}
var cast = tts.cast({
	旁白 = "zh-CN-YunxiNeural";
	小美 = {voice="zh-CN-XiaoxiaoNeural";rate=1.1};
	阿龙 = "zh-HK-WanLungNeural"; //粤语
});
var film = av.film(1920,1080,{duration=13;music="tech"});
var s1 = film.scene(0,6);
var q = s1.audio(cast.小美("只用一句话，能做视频吗？"),{at=0.8});
s1.chat(q.text,{at=q.at - 0.3;width=1000;speed=0});           //音画字一体：台词进对话卡
var s2 = film.scene(6,10.6,{transition="wipe"});              //场景边界按 film.report() 里每句的“开口→说完”定
var a = s2.audio(cast.旁白("能。**一句代码**，一支短片。"),{at=6.6});
s2.text(a.text,{at=a.at;style="title";pos="top"});            //** 只影响画面，朗读时去掉
s2.code(`film.render("/demo.mp4")`,{at=a.word("代码")});       //说到“代码”时代码卡弹出
film.scene(10.6,13).text("织影",{at=10.9;style="hero";enter="slam"});
```

- `cast.角色("台词")` 返回 `{path;text;spoken;role;voice;words;cached}`，直接交给 `s.audio`。第一次联网合成（每句 1~3 秒），文件存到 `/res/voice/`，文件名是“角色-台词开头-哈希”；台词、音色、语速都没变就读缓存，再渲染不联网。只改某一句的语速：`cast.小美("真的？",{rate=1.3})`。
- 选音色看下表。要别的语言，或者想核对哪些音色可用，用 `tts.voices("en-US")`。音色 ID 写错时会报错，并列出同一地区可用的音色。
- 时间：`v.at` 是开口，`v.done` 是说完（首尾静音已去掉）。下一句写 `at=v.done+0.3`，画面元素写 `at=v.at` 或 `on=v`。配音时长事先说不准（中文大约每秒 4~5 个字，粤语更慢），所以先写好台词跑一次 `film.report()`，看每句的“开口→说完”，再定场景边界和总时长。同一音色读同一句话，时长每次都一样。
- **音画字一体，不做字幕**：配音、画面、文字一起编排——话说出口的那一刻，它的字作为画面的一部分出现（标题、金句、对话卡、要点），不另配一条字幕。字幕是传统视频改不了画面才有的补救；织影的画面本来就是写出来的，字直接长在画面里。默认每句配音都这样做（笑声、语气词这类不成句的声音可以没有字）。做法：① 台词本身就是标题或金句：`s.text(v.text,{at=v.at;style="title"})`；② 一问一答放进对话卡，提问也可以放进提示词框（chat）；③ 配音说完整的句子，画面只写要点（list、counter、code……），随这句话出现，文字不必逐字相同但要对得上。不要做：贯穿全片的底部字幕条，或把台词逐句放成底部的 caption 小字。配音太长、画面跟不上时，宁可删句，也不要整段没有对应的文字。
- 画面对准某个词：`s.code(code,{at=v.word("代码")})`——说到“代码”时代码卡出现。`v.word("词"[,第几次])` 是说到这个词时的成片秒，同一个词出现多次时用第 2 个参数，可以加减（`v.word("代码") - 0.1` 提前一点）。清单随旁白逐项出现：`var t = v.word("窗口"); s.list({"窗口界面";"网页界面";"自动化"},{at=t;stagger={0;v.word("网页") - t;v.word("自动化") - t}})`。配音助手合成的配音自带每个词的时间，精确到词；真人录音、别的引擎没有词时间时按声音里的停顿与字数估算（lint 记一条 info）。词写错直接报错并列出整句台词。逐词出字（字跟着声音一个词一个词出现）没有现成元素，招牌镜头需要时在 draw 里拿 `e.time` 对照 `v.word(...)`。
- 混音全自动：每句响度对齐；说话时配乐压低约 8dB；音效照常。渲染报告的 `audio.voices` 是配音句数，时间线里列出每句的开口、说完和台词。
- 换引擎：别的 TTS 技能包只要提供实现了 `synthesize(request,{onAudio;onBoundary;onFinish})` 的引擎，写 `tts.engine = 引擎` 或 `tts.cast(角色表,{engine=引擎})` 就能用；也可以直接给音频文件。真人录音同理：`s.audio("/res/rec.mp3",{at=1;text="这段说的话"})`。

| 音色 ID | 声音 | 适合 |
|---|---|---|
| zh-CN-YunxiNeural | 男，阳光活泼 | 旁白（首选） |
| zh-CN-YunyangNeural | 男，新闻播音腔 | 正式、发布会 |
| zh-CN-YunjianNeural | 男，激情 | 体育、强节奏 |
| zh-CN-XiaoxiaoNeural | 女，温暖 | 旁白、提问 |
| zh-CN-XiaoyiNeural | 女，活泼 | 卡通、轻松 |
| zh-CN-YunxiaNeural | 男，童声 | 可爱 |
| zh-HK-WanLungNeural、zh-HK-HiuGaaiNeural、zh-HK-HiuMaanNeural | 粤语，男、女、女 | 广东、香港 |
| zh-CN-shaanxi-XiaoniNeural | 陕西话，女 | 方言、地域趣味 |
| zh-CN-liaoning-XiaobeiNeural | 东北话，女，幽默 | 方言、搞笑 |
| zh-TW-YunJheNeural、zh-TW-HsiaoChenNeural、zh-TW-HsiaoYuNeural | 台湾普通话，男、女、女 | 台湾 |

## 常见坑

- 可选数值不要写 `v : 默认值`（v 为 0 时失效），用 `if(v === null) v = 默认值`。
- 自动排版：同一区域（上沿/中间/下沿）时间重叠的元素自动从上到下堆叠；要左右并排用 `pos="left"`/`"right"`；给了 `y` 的元素不参与排版（自己负责不重叠）。卡片的显式 `y` 是卡片中心，说明文字在卡片下面另占位置。
- draw 回调按不透明画，不要自己乘整体透明度；整屏自绘的坐标就是画面坐标，方框自绘从框左上角算（有 title 时从内容区左上角算）。
- `e.box` 取的是排版位置，不含目标自己的入场位移：要贴着目标一起出现，目标用 `enter="fade"`，或等它入场结束再画。
- counter 默认 hero 样式（粗体、光晕、微呼吸），界面里的小号计数写 `style="body"`；要右对齐写 `x` + `align="right"`。
- code 的行太宽时右端淡出并报 warn：是刻意的编辑器视口就在 HANDOFF 记一笔，否则加宽卡片或减字号。edits 的片段必须在源码里唯一。
- 写错的选项名 lint 报 warn（附近似名），别忽略：它意味着这个选项没有生效。
- 图片：logo 用带透明的 PNG（四角透明时默认不投影）；全屏图宽度 ≥ 画面宽度；找不到图片时 lint 报 error（draw 里的 `e.image` 直接报错）。
- `split="word"` 按系统分词，品牌名被拆开时在文本里用 `|` 手动分词。
