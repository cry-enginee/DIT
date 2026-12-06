/* av.video.kernel 的 C 源码：处理自上而下、步幅 宽×4 的 BGRA 缓冲区（预乘 alpha）的像素内核。
   改完运行同目录 build.aardio 重建 kernel.dll（tcc 编译，32 位，只依赖 msvcrt.dll），再跑 av.video / av.film 的测试。
   库（../kernel.aardio）用 $ 把 kernel.dll 编译进代码并内存加载，运行时不需要 tcc。
   标了 API 的函数才导出；新增导出函数要在 kernel.aardio 里用 api() 声明原型。
   不要用可写的全局变量：多个线程共享同一个 DLL 模块。 */
#define API __declspec(dllexport)
#include <math.h>
#include <string.h>
#include <stdlib.h>
typedef unsigned char u8;
typedef unsigned int u32;

static u32 hash32(u32 x){ x ^= x >> 16; x *= 0x7feb352dU; x ^= x >> 15; x *= 0x846ca68bU; x ^= x >> 16; return x; }
static double hcell(int cx,int cy,u32 sd){ return (hash32((u32)cx * 73856093u ^ (u32)cy * 19349663u ^ sd) & 0xFFFFFF) / 8388608.0 - 1.0; }
/* 粗颗粒：网格值噪声（smoothstep 双线性），[-1,1] */
static double vnoise(double x,double y,double cell,u32 sd){
	double gx = x / cell, gy = y / cell;
	int cx = (int)floor(gx), cy = (int)floor(gy);
	double fx = gx - cx, fy = gy - cy;
	double a = hcell(cx,cy,sd), b = hcell(cx + 1,cy,sd), c = hcell(cx,cy + 1,sd), d = hcell(cx + 1,cy + 1,sd);
	fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
	return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}
static double sstep(double a,double b,double v){ double p = (v - a) / (b - a); if(p < 0) p = 0; if(p > 1) p = 1; return p * p * (3 - 2 * p); }

/* 背景：渐变 + 暗角 + 静态粗颗粒（浮点计算，量化一次）
   type 0 线性（angle 度，0=左→右，90=上→下）；1 径向（cx,cy 为宽高比例，radius 为半对角线比例）
   stops：n 组 {pos,r,g,b}；vignette 暗角强度 0~1；grain 颗粒幅度（8 位色阶），cell 颗粒格子（像素） */
API void v_bg(u8* dst,int w,int h,int type,double angle,double cx,double cy,double radius,int n,const double* st,double vignette,double grain,double cell,int seed){
	u32 sd = (u32)seed * 0x9E3779B9U + 0x632BE5ABU;
	double ux = cos(angle * 3.14159265358979 / 180), uy = sin(angle * 3.14159265358979 / 180);
	double pmin = 1e30, pmax = -1e30, px[4], py[4];
	double ccx = cx * w, ccy = cy * h, R = radius * sqrt((double)w * w + (double)h * h) * 0.5;
	int x, y, k, ic = (int)floor(cell + 0.5), ncx;
	double *fxs, *h0, *h1, *vxs;
	int *cxs;
	if(ic < 1) ic = 1;
	ncx = w / ic + 3;
	fxs = (double*)malloc(sizeof(double) * w); vxs = (double*)malloc(sizeof(double) * w); cxs = (int*)malloc(sizeof(int) * w);
	h0 = (double*)malloc(sizeof(double) * ncx); h1 = (double*)malloc(sizeof(double) * ncx);
	for(x = 0;x < w;x++){
		double f = (x % ic + 0.5) / ic, dx = (x + 0.5 - w * 0.5) / (w * 0.5);
		fxs[x] = f * f * (3 - 2 * f); cxs[x] = x / ic; vxs[x] = dx * dx;
	}
	px[0] = 0; py[0] = 0; px[1] = w; py[1] = 0; px[2] = 0; py[2] = h; px[3] = w; py[3] = h;
	for(k = 0;k < 4;k++){ double p = px[k] * ux + py[k] * uy; if(p < pmin) pmin = p; if(p > pmax) pmax = p; }
	if(R < 1) R = 1;
	for(y = 0;y < h;y++){
		u8* q = dst + (u32)y * w * 4;
		double fy = y + 0.5, sy, dvy;
		int gcy = y / ic;
		{ double f = (y % ic + 0.5) / ic; sy = f * f * (3 - 2 * f); }
		dvy = (fy - h * 0.5) / (h * 0.5); dvy *= dvy;
		if(grain > 0) for(k = 0;k < ncx;k++){ h0[k] = hcell(k,gcy,sd); h1[k] = hcell(k,gcy + 1,sd); }
		for(x = 0;x < w;x++,q += 4){
			double fx = x + 0.5, t, c[3], f = 1, g = 0;
			int i;
			if(type == 0) t = (fx * ux + fy * uy - pmin) / (pmax - pmin);
			else { double dx = fx - ccx, dy = fy - ccy; t = sqrt(dx * dx + dy * dy) / R; }
			if(t < 0) t = 0; if(t > 1) t = 1;
			if(n == 1 || t <= st[0]){ c[0] = st[1]; c[1] = st[2]; c[2] = st[3]; }
			else if(t >= st[(n - 1) * 4]){ c[0] = st[(n - 1) * 4 + 1]; c[1] = st[(n - 1) * 4 + 2]; c[2] = st[(n - 1) * 4 + 3]; }
			else {
				for(i = 1;i < n;i++) if(t <= st[i * 4]) break;
				{ const double* a = st + (i - 1) * 4; const double* b = st + i * 4;
				  double p = (b[0] > a[0]) ? (t - a[0]) / (b[0] - a[0]) : 1;
				  c[0] = a[1] + (b[1] - a[1]) * p; c[1] = a[2] + (b[2] - a[2]) * p; c[2] = a[3] + (b[3] - a[3]) * p; }
			}
			if(vignette > 0) f = 1 - vignette * sstep(0.25,1.05,sqrt((vxs[x] + dvy) * 0.5));
			if(grain > 0){
				int gx = cxs[x]; double sx = fxs[x];
				double a0 = h0[gx] + (h0[gx + 1] - h0[gx]) * sx, a1 = h1[gx] + (h1[gx + 1] - h1[gx]) * sx;
				g = (a0 + (a1 - a0) * sy) * grain;
			}
			for(i = 0;i < 3;i++){
				double v = c[i] * f + g + 0.5;
				int iv = v < 0 ? 0 : (int)v;
				if(iv > 255) iv = 255;
				q[2 - i] = (u8)iv;
			}
			q[3] = 255;
		}
	}
	free(fxs); free(vxs); free(cxs); free(h0); free(h1);
}

/* 给不透明 BGRX 图像加静态粗颗粒：与 v_bg 同一种网格值噪声（smoothstep 双线性）、单色、±grain 色阶、cell 像素一格。
   AI 生成等过于平滑的深色背景图在 8 位 YUV 编码后会出色带，这层颗粒把台阶打散。只用于背景层（内容不加）。 */
API void v_grain(u8* dst,int w,int h,double grain,double cell,int seed){
	u32 sd = (u32)seed * 0x9E3779B9U + 0x632BE5ABU;
	int x, y, i, k, ic = (int)floor(cell + 0.5), ncx;
	double *fxs, *h0, *h1;
	int *cxs;
	if(grain <= 0 || w <= 0 || h <= 0) return;
	if(ic < 1) ic = 1;
	ncx = w / ic + 3;
	fxs = (double*)malloc(sizeof(double) * w); cxs = (int*)malloc(sizeof(int) * w);
	h0 = (double*)malloc(sizeof(double) * ncx); h1 = (double*)malloc(sizeof(double) * ncx);
	if(!fxs || !cxs || !h0 || !h1){ free(fxs); free(cxs); free(h0); free(h1); return; }
	for(x = 0;x < w;x++){ double f = (x % ic + 0.5) / ic; fxs[x] = f * f * (3 - 2 * f); cxs[x] = x / ic; }
	for(y = 0;y < h;y++){
		u8* q = dst + (u32)y * w * 4;
		int gcy = y / ic;
		double sy;
		{ double f = (y % ic + 0.5) / ic; sy = f * f * (3 - 2 * f); }
		for(k = 0;k < ncx;k++){ h0[k] = hcell(k,gcy,sd); h1[k] = hcell(k,gcy + 1,sd); }
		for(x = 0;x < w;x++,q += 4){
			int gx = cxs[x]; double sx = fxs[x];
			double a0 = h0[gx] + (h0[gx + 1] - h0[gx]) * sx, a1 = h1[gx] + (h1[gx + 1] - h1[gx]) * sx;
			double g = (a0 + (a1 - a0) * sy) * grain;
			for(i = 0;i < 3;i++){
				double v = q[i] + g + 0.5;
				int iv = v < 0 ? 0 : (int)v;
				if(iv > 255) iv = 255;
				q[i] = (u8)iv;
			}
		}
	}
	free(fxs); free(cxs); free(h0); free(h1);
}

/* ---------- 重采样：轴对齐缩放 + 平移，可分离两遍，定点权重，按条带处理 ---------- */
static double cubicK(double x,double B,double C){
	x = fabs(x);
	if(x < 1) return ((12 - 9 * B - 6 * C) * x * x * x + (-18 + 12 * B + 6 * C) * x * x + (6 - 2 * B)) / 6;
	if(x < 2) return ((-B - 6 * C) * x * x * x + (6 * B + 30 * C) * x * x + (-12 * B - 48 * C) * x + (8 * B + 24 * C)) / 6;
	return 0;
}
typedef struct { int first; int count; int wofs; int cov; } axisw;
#define WBITS 14
/* 输出像素 o ∈ [o0,o1)：源坐标 u = s0 + (o + 0.5 - d0) / scale；缩小时滤波核按 1/scale 展宽；源像素超出 [lo,hi) 时钳制到边缘 */
static int* buildAxis(int o0,int o1,double d0,double d1,double s0,double s1,int lo,int hi,double B,double C,axisw* ax){
	double scale = (d1 - d0) / (s1 - s0);
	double fs = scale < 1 ? scale : 1;
	double R = 2 / fs;
	int maxTaps = (int)ceil(R * 2) + 2;
	int n = o1 - o0, o, total = 0;
	int* w = (int*)malloc(sizeof(int) * (n * maxTaps + 1));
	double* tmp = (double*)malloc(sizeof(double) * (maxTaps + 1));
	for(o = o0;o < o1;o++){
		axisw* a = ax + (o - o0);
		double u = s0 + (o + 0.5 - d0) / scale;
		int j0 = (int)floor(u - R - 0.5), j1 = (int)ceil(u + R - 0.5), j, cnt = 0, first, isum = 0, last;
		double sum = 0, cv;
		if(j0 < lo) j0 = lo; if(j1 > hi - 1) j1 = hi - 1;
		if(j1 < j0) j1 = j0;
		for(j = j0;j <= j1 && cnt < maxTaps;j++){ double v = cubicK((j + 0.5 - u) * fs,B,C); tmp[cnt++] = v; sum += v; }
		if(sum == 0){ tmp[0] = 1; sum = 1; cnt = 1; }
		first = j0;
		a->first = first; a->count = cnt; a->wofs = total;
		for(j = 0;j < cnt;j++){ int iv = (int)floor(tmp[j] / sum * (1 << WBITS) + 0.5); w[total + j] = iv; isum += iv; }
		/* 误差补到最大权重上，保证和为 1<<WBITS */
		last = 0; for(j = 1;j < cnt;j++) if(w[total + j] > w[total + last]) last = j;
		w[total + last] += (1 << WBITS) - isum;
		total += cnt;
		cv = (o + 1 < d1 ? o + 1 : d1) - (o > d0 ? o : d0);
		if(cv < 0) cv = 0; if(cv > 1) cv = 1;
		a->cov = (int)floor(cv * 256 + 0.5);
	}
	free(tmp);
	return w;
}
/* 水平滤波一行：结果保留 8 位小数（值×256） */
static void hrow(const u8* srow,int nx,const axisw* ax,const int* wx,int* out){
	int x;
	for(x = 0;x < nx;x++){
		int cnt = ax[x].count, k, b = 0, g = 0, r = 0, al = 0;
		const int* w = wx + ax[x].wofs;
		const u32* s = (const u32*)srow + ax[x].first;
		for(k = 0;k < cnt;k++){
			u32 p = s[k]; int wk = w[k];
			b += (int)(p & 255) * wk; g += (int)((p >> 8) & 255) * wk; r += (int)((p >> 16) & 255) * wk; al += (int)(p >> 24) * wk;
		}
		out[0] = b >> 6; out[1] = g >> 6; out[2] = r >> 6; out[3] = al >> 6;
		out += 4;
	}
}
/* 把源图矩形 (sx0,sy0)-(sx1,sy1) 画到目标矩形 (dx0,dy0)-(dx1,dy1)（浮点像素坐标），预乘 alpha 叠加；
   filter 0 = Mitchell（默认，运动中不闪烁），1 = Catmull-Rom（更锐）；裁剪矩形 clip 为整数像素范围
   mode 0 = 叠加，1 = 覆盖（直接写入，用于预缩放）
   radius > 0：目标矩形的圆角半径（目标像素），角上按像素中心到圆弧的距离算覆盖率（运动时圆角也按亚像素平滑移动）
   每个源行只做一次水平滤波（环形缓存），垂直方向逐行累加 */
API int v_resample(u8* dst,int dw,int dh,const u8* src,int sw,int sh,
	double sx0,double sy0,double sx1,double sy1,double dx0,double dy0,double dx1,double dy1,
	double opacity,int filter,int clx0,int cly0,int clx1,int cly1,int mode,double radius){
	double B = filter == 1 ? 0 : 1.0 / 3, C = filter == 1 ? 0.5 : 1.0 / 3;
	double rr = 0, rcx0 = 0, rcx1 = 0, rcy0 = 0, rcy1 = 0;
	int ox0, ox1, oy0, oy1, nx, ny, n4, lox, hix, loy, hiy, op, ring, y, x, i;
	axisw *ax, *ay;
	int *wx, *wy, *rows, *rowId, *acc;
	if(dx1 <= dx0 || dy1 <= dy0 || sx1 <= sx0 || sy1 <= sy0 || opacity <= 0) return 0;
	if(radius > 0){
		double hw = (dx1 - dx0) * 0.5, hh = (dy1 - dy0) * 0.5;
		rr = radius; if(rr > hw) rr = hw; if(rr > hh) rr = hh;
		rcx0 = dx0 + rr; rcx1 = dx1 - rr; rcy0 = dy0 + rr; rcy1 = dy1 - rr;
	}
	ox0 = (int)floor(dx0); ox1 = (int)ceil(dx1); oy0 = (int)floor(dy0); oy1 = (int)ceil(dy1);
	if(ox0 < clx0) ox0 = clx0; if(oy0 < cly0) oy0 = cly0; if(ox1 > clx1) ox1 = clx1; if(oy1 > cly1) oy1 = cly1;
	if(ox0 < 0) ox0 = 0; if(oy0 < 0) oy0 = 0; if(ox1 > dw) ox1 = dw; if(oy1 > dh) oy1 = dh;
	if(ox1 <= ox0 || oy1 <= oy0) return 0;
	nx = ox1 - ox0; ny = oy1 - oy0; n4 = nx * 4;
	lox = (int)floor(sx0); hix = (int)ceil(sx1); loy = (int)floor(sy0); hiy = (int)ceil(sy1);
	if(lox < 0) lox = 0; if(loy < 0) loy = 0; if(hix > sw) hix = sw; if(hiy > sh) hiy = sh;
	if(hix <= lox || hiy <= loy) return 0;
	ax = (axisw*)malloc(sizeof(axisw) * nx); ay = (axisw*)malloc(sizeof(axisw) * ny);
	wx = buildAxis(ox0,ox1,dx0,dx1,sx0,sx1,lox,hix,B,C,ax);
	wy = buildAxis(oy0,oy1,dy0,dy1,sy0,sy1,loy,hiy,B,C,ay);
	op = (int)floor(opacity * 256 + 0.5); if(op > 256) op = 256;
	ring = 1; for(y = 0;y < ny;y++) if(ay[y].count > ring) ring = ay[y].count;
	ring += 1;
	rows = (int*)malloc(sizeof(int) * n4 * ring);
	rowId = (int*)malloc(sizeof(int) * ring);
	acc = (int*)malloc(sizeof(int) * n4);
	for(i = 0;i < ring;i++) rowId[i] = -1;
	for(y = 0;y < ny;y++){
		int cnt = ay[y].count, first = ay[y].first, k, covy = ay[y].cov;
		const int* w = wy + ay[y].wofs;
		u8* d = dst + ((u32)(oy0 + y) * dw + ox0) * 4;
		memset(acc,0,sizeof(int) * n4);
		for(k = 0;k < cnt;k++){
			int r = first + k, slot = r % ring, wk = w[k];
			int* t = rows + slot * n4;
			int* a = acc;
			if(rowId[slot] != r){ hrow(src + (u32)r * sw * 4,nx,ax,wx,t); rowId[slot] = r; }
			for(i = 0;i < n4;i++) a[i] += t[i] * wk;
		}
		for(x = 0;x < nx;x++,d += 4){
			int* a = acc + x * 4;
			int c0 = (a[0] + (1 << 21)) >> 22, c1 = (a[1] + (1 << 21)) >> 22, c2 = (a[2] + (1 << 21)) >> 22, c3 = (a[3] + (1 << 21)) >> 22, m;
			if(c3 < 0) c3 = 0; if(c3 > 255) c3 = 255;
			if(c0 < 0) c0 = 0; if(c0 > c3) c0 = c3;
			if(c1 < 0) c1 = 0; if(c1 > c3) c1 = c3;
			if(c2 < 0) c2 = 0; if(c2 > c3) c2 = c3;
			m = (ax[x].cov * covy + 128) >> 8; m = (m * op + 128) >> 8;
			if(rr > 0){
				double px = ox0 + x + 0.5, py = oy0 + y + 0.5, qx = 0, qy = 0;
				if(px < rcx0) qx = rcx0 - px; else if(px > rcx1) qx = px - rcx1;
				if(py < rcy0) qy = rcy0 - py; else if(py > rcy1) qy = py - rcy1;
				if(qx > 0 && qy > 0){
					double cv = rr + 0.5 - sqrt(qx * qx + qy * qy);
					if(cv <= 0) m = 0; else if(cv < 1) m = (int)(m * cv + 0.5);
				}
			}
			if(m < 256){ c0 = (c0 * m + 128) >> 8; c1 = (c1 * m + 128) >> 8; c2 = (c2 * m + 128) >> 8; c3 = (c3 * m + 128) >> 8; }
			if(mode == 1 || c3 >= 255){ d[0] = (u8)c0; d[1] = (u8)c1; d[2] = (u8)c2; d[3] = (u8)c3; }
			else if(c3 > 0){
				int ia = 255 - c3;
				d[0] = (u8)(c0 + (d[0] * ia + 127) / 255); d[1] = (u8)(c1 + (d[1] * ia + 127) / 255);
				d[2] = (u8)(c2 + (d[2] * ia + 127) / 255); d[3] = (u8)(c3 + (d[3] * ia + 127) / 255);
			}
		}
	}
	free(acc); free(rowId); free(rows); free(wx); free(wy); free(ax); free(ay);
	return nx * ny;
}

/* 交叉混合：dst = dst + (src - dst) * a / 256（含 alpha） */
API void v_blend(u8* dst,const u8* src,int n,int a){
	int i; if(a <= 0) return;
	if(a >= 256){ memcpy(dst,src,(size_t)n * 4); return; }
	for(i = 0;i < n * 4;i++) dst[i] = (u8)(dst[i] + (((int)src[i] - dst[i]) * a >> 8));
}

/* 整数偏移复制（不透明，带裁剪） */
API void v_blit(u8* dst,int dw,int dh,const u8* src,int sw,int sh,int dx,int dy){
	int y, x0 = dx < 0 ? -dx : 0, x1 = sw, n;
	if(dx + x1 > dw) x1 = dw - dx;
	n = x1 - x0; if(n <= 0) return;
	for(y = 0;y < sh;y++){
		int ty = y + dy; if(ty < 0 || ty >= dh) continue;
		memcpy(dst + ((u32)ty * dw + dx + x0) * 4,src + ((u32)y * sw + x0) * 4,(size_t)n * 4);
	}
}

/* 故障撕裂（dst 不能与 a、b 相同）：
   - 换画面：画面切成固定的细条（由 layoutSeed 决定，整个转场不变），每条有自己的阈值，阈值 < mix 的条显示 b，
     mix 从 0 到 1 即旧画面逐条、单调地换成新画面（b 为空时全用 a）。条的布局若随时间变，小字只落在两三条里，
     会在“全在/全没”之间来回闪（实测）。
   - 错位：另一套粗条带由 seed 决定（调用方按约 15Hz 换种子，每个状态停留约 2 帧；逐帧乱跳像雪花噪声），
     一部分水平错位，幅度随 amount（0~1）；split 为满幅时错位条带内 RGB 分离占宽度的比例（0 = 不分离）。
   用户评审：整帧满条带的强色散像老式彩电失真、不适；细彩边经 4:2:0 色度抽样会糊成色块 → 转场默认不分离 */
API void v_glitch2(u8* dst,const u8* a,const u8* b,int w,int h,double amount,double mix,int seed,int layoutSeed,double split){
	u32 sd = (u32)seed * 0x9E3779B9U + 0x1234567U;
	u32 ls = (u32)layoutSeed * 0x85EBCA6BU + 0x2545F491U;
	int y = 0, band = 0, strip = 0, ys = 0;
	double pShift = 0.35 + 0.4 * amount;
	int sp = (int)floor(amount * w * split + 0.5);
	u8* sel = (u8*)malloc(h);
	if(!sel) return;
	/* 换画面的细条：高 0.5%~2.5%；阈值用黄金分割序列（相邻细条的阈值互相错开，小字也能逐条渐进消失） */
	double th0 = (hash32(ls) & 0xFFFF) / 65536.0;
	while(ys < h){
		u32 hs = hash32(ls + strip * 2654435761u);
		int sh = (int)((0.005 + 0.02 * ((hs & 0xFFFF) / 65535.0)) * h), k, ye;
		double th = th0 + strip * 0.6180339887498949;
		th -= floor(th);
		if(sh < 3) sh = 3;
		ye = ys + sh; if(ye > h) ye = h;
		for(k = ys;k < ye;k++) sel[k] = (b && th < mix) ? 1 : 0;
		ys = ye; strip++;
	}
	/* 错位的粗条带 */
	while(y < h){
		u32 hb = hash32(sd + band * 7919u);
		u32 hc = hash32(hb ^ 0x5bd1e995u);
		int bh = (int)((0.012 + 0.05 * ((hb & 0xFFFF) / 65535.0)) * h);
		int shift = 0, yy, x, y1;
		if(bh < 4) bh = 4;
		y1 = y + bh; if(y1 > h) y1 = h;
		if(((hc & 0xFFFF) / 65535.0) < pShift){
			double mag = 0.02 + 0.07 * (((hc >> 16) & 0xFFFF) / 65535.0);
			shift = (int)floor(mag * w * amount + 0.5);
			if(hb & 0x10000) shift = -shift;
		}
		for(yy = y;yy < y1;yy++){
			u8* d = dst + (u32)yy * w * 4;
			const u8* s = (sel[yy] ? b : a) + (u32)yy * w * 4;
			if(!shift){ memcpy(d,s,(size_t)w * 4); continue; }
			for(x = 0;x < w;x++){
				int xs = x - shift, xr = xs + sp, xb = xs - sp;
				if(xs < 0) xs = 0; if(xs >= w) xs = w - 1;
				if(xr < 0) xr = 0; if(xr >= w) xr = w - 1;
				if(xb < 0) xb = 0; if(xb >= w) xb = w - 1;
				d[x * 4] = s[xb * 4]; d[x * 4 + 1] = s[xs * 4 + 1]; d[x * 4 + 2] = s[xr * 4 + 2]; d[x * 4 + 3] = 255;
			}
		}
		y = y1; band++;
	}
	free(sel);
}

/* 分区亮度统计：cols×rows 格的平均亮度与标准差（Rec.709 整数近似，0~255；stride 为行字节数，可为负）。
   step 为采样步长（行列都隔 step 个像素取一个；格子较大时取 2~4 足够，统计量不变而快几倍） */
API void v_lumaStats(const u8* src,int w,int h,int stride,int cols,int rows,int step,float* mean,float* sd){
	int cx, cy, y;
	int* xs = (int*)malloc(sizeof(int) * (cols + 1));
	unsigned int* s1 = (unsigned int*)malloc(sizeof(unsigned int) * cols);
	double* s2 = (double*)malloc(sizeof(double) * cols);
	if(!xs || !s1 || !s2){ free(xs); free(s1); free(s2); return; }
	if(step < 1) step = 1;
	for(cx = 0;cx <= cols;cx++) xs[cx] = (int)((long long)cx * w / cols);
	for(cy = 0;cy < rows;cy++){
		int y0 = (int)((long long)cy * h / rows), y1 = (int)((long long)(cy + 1) * h / rows), ny = 0;
		for(cx = 0;cx < cols;cx++){ s1[cx] = 0; s2[cx] = 0; }
		for(y = y0;y < y1;y += step){
			const u8* p = src + (long long)y * stride;
			ny++;
			for(cx = 0;cx < cols;cx++){
				const u8* q = p + xs[cx] * 4;
				const u8* qe = p + xs[cx + 1] * 4;
				unsigned int a = 0, b = 0, L;
				int inc = step * 4;
				while(q < qe){
					L = (54u * q[2] + 183u * q[1] + 19u * q[0]) >> 8;
					a += L; b += L * L;
					q += inc;
				}
				s1[cx] += a; s2[cx] += b;
			}
		}
		for(cx = 0;cx < cols;cx++){
			int nx = (xs[cx + 1] - xs[cx] + step - 1) / step, n = nx * ny;
			double m = n ? (double)s1[cx] / n : 0, v = n ? s2[cx] / n - m * m : 0;
			if(mean) mean[cy * cols + cx] = (float)m;
			if(sd) sd[cy * cols + cx] = (float)(v > 0 ? sqrt(v) : 0);
		}
	}
	free(xs); free(s1); free(s2);
}

/* 盒式均值：win×win 窗口（步长 1），输出 (cols-win+1)×(rows-win+1)；积分图，每个窗口 4 次查表 */
API void v_boxMean(const float* g,int cols,int rows,int win,float* out){
	int bw = cols - win + 1, bh = rows - win + 1, x, y, W1 = cols + 1;
	double inv = 1.0 / (win * win);
	double* I = (double*)malloc(sizeof(double) * W1 * (rows + 1));
	if(!I) return;
	for(x = 0;x <= cols;x++) I[x] = 0;
	for(y = 1;y <= rows;y++){
		double row = 0;
		I[y * W1] = 0;
		for(x = 1;x <= cols;x++){
			row += g[(y - 1) * cols + x - 1];
			I[y * W1 + x] = I[(y - 1) * W1 + x] + row;
		}
	}
	for(y = 0;y < bh;y++) for(x = 0;x < bw;x++){
		double s = I[(y + win) * W1 + x + win] - I[y * W1 + x + win] - I[(y + win) * W1 + x] + I[y * W1 + x];
		out[y * bw + x] = (float)(s * inv);
	}
	free(I);
}

/* 单帧闪烁评分：a~e 为连续 5 帧同一 win 的盒式均值，评估中间帧 c。
   窗口值须是局部极值（先升后降或先降后升），且同时偏离左右两侧的线性外推：
   h = min(|c-(2b-a)|, |c-(2d-e)|, |c-b|, |d-c|)（四项同向，否则为 0）。
   mask（cols×rows，非 0 = 排除）覆盖到的窗口跳过。返回 max(h)/thr，*arg 为窗口序号，*sgn 为 +1（突然更强）或 -1（突然更弱） */
API double v_flickerScore(const float* a,const float* b,const float* c,const float* d,const float* e,int cols,int rows,int win,double thr,const u8* mask,int* arg,int* sgn){
	int bw = cols - win + 1, bh = rows - win + 1, x, y, i, j;
	double mx = 0;
	*arg = -1; *sgn = 0;
	if(thr <= 0) thr = 1;
	for(y = 0;y < bh;y++) for(x = 0;x < bw;x++){
		int k = y * bw + x, s;
		double eL, eR, d1, d2, v;
		if(mask){
			int bad = 0;
			for(j = 0;j < win && !bad;j++) for(i = 0;i < win;i++) if(mask[(y + j) * cols + x + i]){ bad = 1; break; }
			if(bad) continue;
		}
		eL = c[k] - (2.0 * b[k] - a[k]); eR = c[k] - (2.0 * d[k] - e[k]);
		d1 = c[k] - b[k]; d2 = d[k] - c[k];
		s = eL > 0 ? 1 : -1;
		if(!(eL * eR > 0 && d1 * s > 0 && d2 * s < 0)) continue;
		v = fabs(eL);
		if(fabs(eR) < v) v = fabs(eR);
		if(fabs(d1) < v) v = fabs(d1);
		if(fabs(d2) < v) v = fabs(d2);
		if(v > mx){ mx = v; *arg = k; *sgn = s; }
	}
	return mx / thr;
}

/* ---------- 闪烁复核：运动补偿（区分“单帧闪现”与“规则纹理快速平移”） ---------- */
/* 缩略亮度图取样：越界按边缘复制；tbil 为双线性 */
static double tget(const float* g,int cols,int rows,int x,int y){
	if(x < 0) x = 0; else if(x >= cols) x = cols - 1;
	if(y < 0) y = 0; else if(y >= rows) y = rows - 1;
	return g[y * cols + x];
}
static double tbil(const float* g,int cols,int rows,double x,double y){
	int ix = (int)floor(x), iy = (int)floor(y);
	double fx = x - ix, fy = y - iy;
	double a = tget(g,cols,rows,ix,iy), b = tget(g,cols,rows,ix + 1,iy);
	double c = tget(g,cols,rows,ix,iy + 1), d = tget(g,cols,rows,ix + 1,iy + 1);
	return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}
/* 区域 [x0,x1]×[y0,y1]（格，含）内 Σ|C(x) - F(x + sx,y + sy)| */
static double tsad(const float* C,const float* F,int cols,int rows,int x0,int y0,int x1,int y1,double sx,double sy){
	int x, y, ix = (int)floor(sx), iy = (int)floor(sy);
	double s = 0, d;
	if(sx == ix && sy == iy){
		if(x0 + ix >= 0 && x1 + ix < cols && y0 + iy >= 0 && y1 + iy < rows){
			/* 平移后仍在图内：直接寻址 */
			for(y = y0;y <= y1;y++){
				const float* c = C + y * cols;
				const float* f = F + (y + iy) * cols + ix;
				for(x = x0;x <= x1;x++){ d = c[x] - f[x]; s += d < 0 ? -d : d; }
			}
		}
		else for(y = y0;y <= y1;y++) for(x = x0;x <= x1;x++){ d = C[y * cols + x] - tget(F,cols,rows,x + ix,y + iy); s += d < 0 ? -d : d; }
	}
	else {
		for(y = y0;y <= y1;y++) for(x = x0;x <= x1;x++){ d = C[y * cols + x] - tbil(F,cols,rows,x + sx,y + sy); s += d < 0 ? -d : d; }
	}
	return s;
}
/* 在 ±S 格内找让 F 对齐 C 的平移 s（C(x) ≈ F(x + s)）：每隔 gs 格穷举（gs > 1 用于大位移的粗搜，之后在最优点附近逐格补搜）；
   规则纹理平移一个周期也能对上，所以在代价不超过最小值 3% 的平移里取位移最小的；最后做 ±0.5、±0.25 格细化 */
static void tshift(const float* C,const float* F,int cols,int rows,int x0,int y0,int x1,int y1,int S,int gs,double* bx,double* by){
	int dx, dy, k, m, w, n;
	double best = -1, cx = 0, cy = 0, step, lim, r2 = -1;
	double* cost;
	if(gs < 1) gs = 1;
	m = S / gs; w = 2 * m + 1; n = w * w;
	cost = (double*)malloc(sizeof(double) * n);
	if(!cost){ *bx = 0; *by = 0; return; }
	for(dy = -m;dy <= m;dy++) for(dx = -m;dx <= m;dx++){
		double s = tsad(C,F,cols,rows,x0,y0,x1,y1,dx * gs,dy * gs);
		cost[(dy + m) * w + dx + m] = s;
		if(best < 0 || s < best) best = s;
	}
	lim = best * 1.03 + 1e-6;
	for(dy = -m;dy <= m;dy++) for(dx = -m;dx <= m;dx++){
		double s = cost[(dy + m) * w + dx + m];
		int d2 = dx * dx + dy * dy;
		if(s <= lim && (r2 < 0 || d2 < r2 || (d2 == r2 && s < best))){ r2 = d2; cx = dx * gs; cy = dy * gs; best = s; }
	}
	free(cost);
	best = tsad(C,F,cols,rows,x0,y0,x1,y1,cx,cy);
	if(gs > 1){
		double ox = cx, oy = cy;
		for(dy = 1 - gs;dy < gs;dy++) for(dx = 1 - gs;dx < gs;dx++){
			double s;
			if(!dx && !dy) continue;
			s = tsad(C,F,cols,rows,x0,y0,x1,y1,ox + dx,oy + dy);
			if(s < best - 1e-9){ best = s; cx = ox + dx; cy = oy + dy; }
		}
	}
	for(step = 0.5;step > 0.2;step *= 0.5){
		double ox = cx, oy = cy;
		for(k = 0;k < 9;k++){
			double tx = ox + (k % 3 - 1) * step, ty = oy + (k / 3 - 1) * step, s;
			if(k == 4) continue;
			s = tsad(C,F,cols,rows,x0,y0,x1,y1,tx,ty);
			if(s < best - 1e-9){ best = s; cx = tx; cy = ty; }
		}
	}
	*bx = cx; *by = cy;
}
/* P、C、N：连续三帧的缩略亮度图（cols×rows 个 float）。评估中间帧 C 在区域 [x0,x1]×[y0,y1]（格，含）的突变能否用平移解释：
   P→C、C→N 各自找平移（±S 格、每隔 gs 格粗搜后逐格补搜，含亚格细化，允许加减速），再用对齐后的 (P'+N')/2 预测 C。
   out（9 个 double）：[0] E0 = Σ|C-(P+N)/2|（不补偿）；[1] Emc = Σ|C-(P'+N')/2|（补偿后）；
   [2..5] 内容的移动 d1x,d1y（P→C）、d2x,d2y（C→N），格/帧；[6] 补偿后单格最大残差；[7] 不补偿单格最大残差；[8] 区域格数 */
API void v_motionCheck(const float* P,const float* C,const float* N,int cols,int rows,int x0,int y0,int x1,int y1,int S,int gs,double* out){
	int x, y, k;
	double e0 = 0, emc = 0, p0 = 0, pmc = 0, ax = 0, ay = 0, bx = 0, by = 0;
	for(k = 0;k < 9;k++) out[k] = 0;
	if(x0 < 0) x0 = 0;
	if(y0 < 0) y0 = 0;
	if(x1 >= cols) x1 = cols - 1;
	if(y1 >= rows) y1 = rows - 1;
	if(x1 < x0 || y1 < y0) return;
	tshift(C,P,cols,rows,x0,y0,x1,y1,S,gs,&ax,&ay);
	tshift(C,N,cols,rows,x0,y0,x1,y1,S,gs,&bx,&by);
	for(y = y0;y <= y1;y++) for(x = x0;x <= x1;x++){
		double c = C[y * cols + x];
		double d0 = c - (P[y * cols + x] + N[y * cols + x]) * 0.5;
		double dm = c - (tbil(P,cols,rows,x + ax,y + ay) + tbil(N,cols,rows,x + bx,y + by)) * 0.5;
		if(d0 < 0) d0 = -d0;
		if(dm < 0) dm = -dm;
		e0 += d0; emc += dm;
		if(d0 > p0) p0 = d0;
		if(dm > pmc) pmc = dm;
	}
	out[0] = e0; out[1] = emc; out[2] = -ax; out[3] = -ay; out[4] = bx; out[5] = by;
	out[6] = pmc; out[7] = p0; out[8] = (double)(x1 - x0 + 1) * (y1 - y0 + 1);
}

/* ---------- 图层：自绘元素整体淡入淡出（先画到透明图层再按不透明度合成，重叠部分不会互相透出） ---------- */
/* 预乘 alpha 叠加：dst = src*op + dst*(1 - srcA*op)，op 为 0~256；只处理矩形 [x0,x1)×[y0,y1)（公式与 v_resample 叠加一致） */
API void v_over(u8* dst,const u8* src,int w,int h,int x0,int y0,int x1,int y1,int op){
	int x, y;
	if(x0 < 0) x0 = 0; if(y0 < 0) y0 = 0; if(x1 > w) x1 = w; if(y1 > h) y1 = h;
	if(op <= 0 || x1 <= x0 || y1 <= y0) return;
	if(op > 256) op = 256;
	for(y = y0;y < y1;y++){
		const u8* s = src + ((u32)y * w + x0) * 4;
		u8* d = dst + ((u32)y * w + x0) * 4;
		for(x = x0;x < x1;x++,s += 4,d += 4){
			int c0, c1, c2, c3, ia;
			if(!s[3]) continue;
			c0 = (s[0] * op + 128) >> 8; c1 = (s[1] * op + 128) >> 8; c2 = (s[2] * op + 128) >> 8; c3 = (s[3] * op + 128) >> 8;
			if(c3 >= 255){ d[0] = (u8)c0; d[1] = (u8)c1; d[2] = (u8)c2; d[3] = 255; continue; }
			ia = 255 - c3;
			d[0] = (u8)(c0 + (d[0] * ia + 127) / 255); d[1] = (u8)(c1 + (d[1] * ia + 127) / 255);
			d[2] = (u8)(c2 + (d[2] * ia + 127) / 255); d[3] = (u8)(c3 + (d[3] * ia + 127) / 255);
		}
	}
}
/* 非透明像素（alpha>0）的包围盒：返回有内容的行数（0 = 全透明），x1,y1 为开区间 */
API int v_bounds(const u8* src,int w,int h,int* rx0,int* ry0,int* rx1,int* ry1){
	int x, y, x0 = w, y0 = h, x1 = 0, y1 = 0, n = 0;
	for(y = 0;y < h;y++){
		const u32* row = (const u32*)(src + (u32)y * w * 4);
		int first = -1, last = -1;
		for(x = 0;x < w;x++) if(row[x] >> 24){ first = x; break; }
		if(first < 0) continue;
		for(x = w - 1;x >= first;x--) if(row[x] >> 24){ last = x; break; }
		if(first < x0) x0 = first;
		if(last + 1 > x1) x1 = last + 1;
		if(y < y0) y0 = y;
		y1 = y + 1; n++;
	}
	if(!n){ x0 = 0; y0 = 0; x1 = 0; y1 = 0; }
	*rx0 = x0; *ry0 = y0; *rx1 = x1; *ry1 = y1;
	return n;
}
/* 把矩形 [x0,x1)×[y0,y1) 清成全透明 */
API void v_clear(u8* dst,int w,int h,int x0,int y0,int x1,int y1){
	int y;
	if(x0 < 0) x0 = 0; if(y0 < 0) y0 = 0; if(x1 > w) x1 = w; if(y1 > h) y1 = h;
	if(x1 <= x0 || y1 <= y0) return;
	for(y = y0;y < y1;y++) memset(dst + ((u32)y * w + x0) * 4,0,(size_t)(x1 - x0) * 4);
}

/* ---------- GIF 动图：自适应调色板量化 + 帧差 + LZW（av.video.gif 用） ---------- */
/* 颜色距离的通道权重（R,G,B）：人眼对绿最敏感、对蓝最不敏感 */
#define GQ_WR 3
#define GQ_WG 4
#define GQ_WB 2
#define GQ_BINS 32768   /* 直方图：每通道 5 位 */
#define GQ_CACHE 65536  /* 颜色 → 调色板索引缓存（开放寻址，最多填一半） */

typedef struct { int start, len; double w, sr, sg, sb, sq, sse; } gq_box;
typedef struct { u32* key; u8* val; int used; const u8* pal; int n; } gq_cache;

/* 加权平方误差和：sq 为加权平方和，sr/sg/sb 为通道和 */
static double gq_sse(double w,double sr,double sg,double sb,double sq){
	if(w < 0.5) return 0;
	return sq - (GQ_WR * sr * sr + GQ_WG * sg * sg + GQ_WB * sb * sb) / w;
}
static int gq_nearest(const u8* pal,int n,int r,int g,int b){
	int i, best = 0, bd = 0x7FFFFFFF;
	for(i = 0;i < n;i++,pal += 3){
		int dr = r - pal[0], dg = g - pal[1], db = b - pal[2];
		int d = GQ_WR * dr * dr + GQ_WG * dg * dg + GQ_WB * db * db;
		if(d < bd){ bd = d; best = i; if(!d) break; }
	}
	return best;
}
static int gq_map(gq_cache* c,int r,int g,int b){
	u32 k = 0x1000000u | ((u32)r << 16) | ((u32)g << 8) | (u32)b, h = hash32(k) & (GQ_CACHE - 1);
	int v;
	while(c->key[h]){
		if(c->key[h] == k) return c->val[h];
		h = (h + 1) & (GQ_CACHE - 1);
	}
	v = gq_nearest(c->pal,c->n,r,g,b);
	if(c->used < GQ_CACHE / 2){ c->key[h] = k; c->val[h] = (u8)v; c->used++; }
	return v;
}
static int gq_pos(int id,int axis){ return axis == 0 ? (id >> 10) & 31 : (axis == 1 ? (id >> 5) & 31 : id & 31); }
static void gq_sum(gq_box* b,const int* ids,const u32* cnt,const double* acc){
	int i;
	b->w = b->sr = b->sg = b->sb = b->sq = 0;
	for(i = 0;i < b->len;i++){
		int id = ids[b->start + i];
		const double* a = acc + id * 4;
		b->w += cnt[id]; b->sr += a[0]; b->sg += a[1]; b->sb += a[2]; b->sq += a[3];
	}
	b->sse = b->len > 1 ? gq_sse(b->w,b->sr,b->sg,b->sb,b->sq) : 0;
}
/* 方差切分：在三个通道里找使两半误差和最小的切点 */
static int gq_split(gq_box* b,gq_box* o,int* ids,const u32* cnt,const double* acc){
	double bw[32], br[32], bg[32], bb[32], bq[32], best = 1e300;
	int axis, k, i, j, bestAxis = -1, bestK = 0;
	for(axis = 0;axis < 3;axis++){
		double lw = 0, lr = 0, lg = 0, lb = 0, lq = 0;
		memset(bw,0,sizeof(bw)); memset(br,0,sizeof(br)); memset(bg,0,sizeof(bg)); memset(bb,0,sizeof(bb)); memset(bq,0,sizeof(bq));
		for(i = 0;i < b->len;i++){
			int id = ids[b->start + i], p = gq_pos(id,axis);
			const double* a = acc + id * 4;
			bw[p] += cnt[id]; br[p] += a[0]; bg[p] += a[1]; bb[p] += a[2]; bq[p] += a[3];
		}
		for(k = 0;k < 31;k++){
			double s;
			lw += bw[k]; lr += br[k]; lg += bg[k]; lb += bb[k]; lq += bq[k];
			if(lw < 0.5 || b->w - lw < 0.5) continue;
			s = gq_sse(lw,lr,lg,lb,lq) + gq_sse(b->w - lw,b->sr - lr,b->sg - lg,b->sb - lb,b->sq - lq);
			if(s < best){ best = s; bestAxis = axis; bestK = k; }
		}
	}
	if(bestAxis < 0) return 0;
	i = b->start; j = b->start + b->len - 1;
	while(i <= j){
		if(gq_pos(ids[i],bestAxis) <= bestK) i++;
		else { int t = ids[i]; ids[i] = ids[j]; ids[j] = t; j--; }
	}
	o->start = i; o->len = b->start + b->len - i;
	b->len = i - b->start;
	gq_sum(b,ids,cnt,acc); gq_sum(o,ids,cnt,acc);
	return 1;
}

/* GIF 帧量化。src：BGRA 预乘（步幅 w*4），半透明处按 matte（0xRRGGBB）铺底；
   ref：w*h 个 u32，记录各像素上次写出时的源颜色（first=1 时全部写出并初始化）。
   与 ref 各通道差都不超过 tol 的像素视为未变：记为透明、不更新 ref。
   变化区域的颜色不超过预算时调色板就是这些颜色（无损），否则方差切分 + k-means 精修；dither=1 用蛇形 Floyd-Steinberg。
   pal 输出 RGB 调色板（至少 768 字节）；idx 输出变化矩形内的索引（行优先，至少 w*h 字节）；
   输出矩形 x,y,宽,高、颜色数（含透明色）、透明色索引（-1 = 没有）。返回矩形像素数，0 = 与上次写出的相同 */
API int v_gifQuant(const u8* src,int w,int h,u32* ref,int first,int matte,int maxColors,int tol,int dither,u8* pal,u8* idx,
	int* ox,int* oy,int* ow,int* oh,int* oncol,int* otrans){
	int npx = w * h, x, y, k, x0 = w, y0 = h, x1 = -1, y1 = -1, rw, rh, n = 0, budget, ncol = 0, trans = -1, exact = 0;
	int mr = (matte >> 16) & 0xFF, mg = (matte >> 8) & 0xFF, mb = matte & 0xFF;
	u32* cur; u8* chg;
	*ox = 0; *oy = 0; *ow = 0; *oh = 0; *oncol = 0; *otrans = -1;
	if(w <= 0 || h <= 0) return 0;
	if(maxColors > 256) maxColors = 256;
	if(maxColors < 2) maxColors = 2;
	if(tol < 0) tol = 0;
	cur = (u32*)malloc(sizeof(u32) * npx); chg = (u8*)malloc(npx);
	for(y = 0;y < h;y++){
		const u8* s = src + (u32)y * w * 4;
		for(x = 0;x < w;x++,s += 4){
			int a = s[3], r = s[2], g = s[1], b = s[0], c;
			k = y * w + x;
			if(a < 255){
				int ia = 255 - a;
				r += (mr * ia + 127) / 255; g += (mg * ia + 127) / 255; b += (mb * ia + 127) / 255;
				if(r > 255) r = 255; if(g > 255) g = 255; if(b > 255) b = 255;
			}
			cur[k] = ((u32)r << 16) | ((u32)g << 8) | (u32)b;
			if(first) c = 1;
			else {
				u32 o = ref[k];
				int dr = (int)((o >> 16) & 0xFF) - r, dg = (int)((o >> 8) & 0xFF) - g, db = (int)(o & 0xFF) - b;
				if(dr < 0) dr = -dr; if(dg < 0) dg = -dg; if(db < 0) db = -db;
				c = dr > tol || dg > tol || db > tol;
			}
			chg[k] = (u8)c;
			if(c){ n++; if(x < x0) x0 = x; if(x > x1) x1 = x; if(y < y0) y0 = y; if(y > y1) y1 = y; }
		}
	}
	if(!n){ free(cur); free(chg); return 0; }
	rw = x1 - x0 + 1; rh = y1 - y0 + 1;
	budget = maxColors - (n < rw * rh ? 1 : 0);
	/* 颜色不超过预算：调色板就是这些颜色 */
	{
		u32 hk[1024]; u8 hv[1024];
		int over = 0;
		memset(hk,0,sizeof(hk));
		for(y = y0;y <= y1 && !over;y++) for(x = x0;x <= x1;x++){
			u32 c, kk, hh;
			k = y * w + x;
			if(!chg[k]) continue;
			c = cur[k]; kk = c | 0x1000000u; hh = hash32(kk) & 1023;
			while(hk[hh] && hk[hh] != kk) hh = (hh + 1) & 1023;
			if(!hk[hh]){
				if(ncol >= budget){ over = 1; break; }
				hk[hh] = kk; hv[hh] = (u8)ncol;
				pal[ncol * 3] = (u8)(c >> 16); pal[ncol * 3 + 1] = (u8)(c >> 8); pal[ncol * 3 + 2] = (u8)c;
				ncol++;
			}
		}
		if(!over){
			exact = 1;
			trans = n < rw * rh ? ncol : -1;
			for(y = y0;y <= y1;y++) for(x = x0;x <= x1;x++){
				u8* o = idx + (y - y0) * rw + (x - x0);
				u32 kk, hh;
				k = y * w + x;
				if(!chg[k]){ *o = (u8)trans; continue; }
				kk = cur[k] | 0x1000000u; hh = hash32(kk) & 1023;
				while(hk[hh] != kk) hh = (hh + 1) & 1023;
				*o = hv[hh];
			}
		}
	}
	if(!exact){
		u32* cnt = (u32*)calloc(GQ_BINS,sizeof(u32));
		double* acc = (double*)calloc(GQ_BINS * 4,sizeof(double));
		gq_box* bx = (gq_box*)malloc(sizeof(gq_box) * 256);
		double* ks = (double*)malloc(sizeof(double) * 4 * 256);
		int* ids; int m = 0, nb = 1, i, it;
		gq_cache cc;
		for(y = y0;y <= y1;y++) for(x = x0;x <= x1;x++){
			u32 c; int r, g, b, id; double* a;
			k = y * w + x;
			if(!chg[k]) continue;
			c = cur[k]; r = (c >> 16) & 0xFF; g = (c >> 8) & 0xFF; b = c & 0xFF;
			id = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
			a = acc + id * 4;
			if(!cnt[id]) m++;
			cnt[id]++; a[0] += r; a[1] += g; a[2] += b; a[3] += GQ_WR * r * r + GQ_WG * g * g + GQ_WB * b * b;
		}
		ids = (int*)malloc(sizeof(int) * m);
		for(i = 0,m = 0;i < GQ_BINS;i++) if(cnt[i]) ids[m++] = i;
		bx[0].start = 0; bx[0].len = m; gq_sum(&bx[0],ids,cnt,acc);
		while(nb < budget){
			int bi = -1; double bs = 0;
			for(i = 0;i < nb;i++) if(bx[i].len > 1 && bx[i].sse > bs){ bs = bx[i].sse; bi = i; }
			if(bi < 0) break;
			if(!gq_split(&bx[bi],&bx[nb],ids,cnt,acc)){ bx[bi].sse = 0; continue; }
			nb++;
		}
		ncol = nb;
		for(i = 0;i < nb;i++){
			pal[i * 3] = (u8)(bx[i].sr / bx[i].w + 0.5); pal[i * 3 + 1] = (u8)(bx[i].sg / bx[i].w + 0.5); pal[i * 3 + 2] = (u8)(bx[i].sb / bx[i].w + 0.5);
		}
		/* k-means 精修：点为直方图格子的均值，权重为像素数 */
		for(it = 0;it < 3;it++){
			memset(ks,0,sizeof(double) * 4 * 256);
			for(i = 0;i < m;i++){
				int id = ids[i], j;
				const double* a = acc + id * 4;
				double cw = cnt[id];
				j = gq_nearest(pal,ncol,(int)(a[0] / cw + 0.5),(int)(a[1] / cw + 0.5),(int)(a[2] / cw + 0.5));
				ks[j * 4] += a[0]; ks[j * 4 + 1] += a[1]; ks[j * 4 + 2] += a[2]; ks[j * 4 + 3] += cw;
			}
			for(i = 0;i < ncol;i++) if(ks[i * 4 + 3] > 0){
				double cw = ks[i * 4 + 3];
				pal[i * 3] = (u8)(ks[i * 4] / cw + 0.5); pal[i * 3 + 1] = (u8)(ks[i * 4 + 1] / cw + 0.5); pal[i * 3 + 2] = (u8)(ks[i * 4 + 2] / cw + 0.5);
			}
		}
		free(cnt); free(acc); free(ids); free(bx); free(ks);
		trans = n < rw * rh ? ncol : -1;
		cc.key = (u32*)calloc(GQ_CACHE,sizeof(u32)); cc.val = (u8*)malloc(GQ_CACHE); cc.used = 0; cc.pal = pal; cc.n = ncol;
		if(!dither){
			for(y = y0;y <= y1;y++) for(x = x0;x <= x1;x++){
				u8* o = idx + (y - y0) * rw + (x - x0);
				u32 c;
				k = y * w + x;
				if(!chg[k]){ *o = (u8)trans; continue; }
				c = cur[k];
				*o = (u8)gq_map(&cc,(c >> 16) & 0xFF,(c >> 8) & 0xFF,c & 0xFF);
			}
		}
		else {
			/* 蛇形 Floyd-Steinberg，误差 ×16 存放；误差只在变化的像素间传递 */
			int* e0 = (int*)calloc((rw + 2) * 3,sizeof(int));
			int* e1 = (int*)calloc((rw + 2) * 3,sizeof(int));
			for(y = 0;y < rh;y++){
				int dir = (y & 1) ? -1 : 1, i2;
				int* t;
				memset(e1,0,sizeof(int) * (rw + 2) * 3);
				for(i2 = 0;i2 < rw;i2++){
					int xx = dir > 0 ? i2 : rw - 1 - i2, j, r, g, b, er, eg, eb;
					int* ec = e0 + (xx + 1) * 3;
					int *nx, *bl, *bd, *bf;
					u32 c;
					k = (y0 + y) * w + x0 + xx;
					if(!chg[k]){ idx[y * rw + xx] = (u8)trans; continue; }
					c = cur[k];
					r = (int)((c >> 16) & 0xFF) + ec[0] / 16; g = (int)((c >> 8) & 0xFF) + ec[1] / 16; b = (int)(c & 0xFF) + ec[2] / 16;
					if(r < 0) r = 0; if(r > 255) r = 255; if(g < 0) g = 0; if(g > 255) g = 255; if(b < 0) b = 0; if(b > 255) b = 255;
					j = gq_map(&cc,r,g,b);
					idx[y * rw + xx] = (u8)j;
					er = r - pal[j * 3]; eg = g - pal[j * 3 + 1]; eb = b - pal[j * 3 + 2];
					nx = e0 + (xx + 1 + dir) * 3; bl = e1 + (xx + 1 - dir) * 3; bd = e1 + (xx + 1) * 3; bf = e1 + (xx + 1 + dir) * 3;
					nx[0] += er * 7; nx[1] += eg * 7; nx[2] += eb * 7;
					bl[0] += er * 3; bl[1] += eg * 3; bl[2] += eb * 3;
					bd[0] += er * 5; bd[1] += eg * 5; bd[2] += eb * 5;
					bf[0] += er; bf[1] += eg; bf[2] += eb;
				}
				t = e0; e0 = e1; e1 = t;
			}
			free(e0); free(e1);
		}
		free(cc.key); free(cc.val);
	}
	if(trans >= 0){ pal[trans * 3] = (u8)mr; pal[trans * 3 + 1] = (u8)mg; pal[trans * 3 + 2] = (u8)mb; }
	for(k = 0;k < npx;k++) if(chg[k]) ref[k] = cur[k];
	*ox = x0; *oy = y0; *ow = rw; *oh = rh; *oncol = ncol + (trans >= 0 ? 1 : 0); *otrans = trans;
	free(cur); free(chg);
	return rw * rh;
}

/* GIF LZW：位流按 255 字节分子块 */
typedef struct { u8* out; int cap, pos, blen, nbits, err; u32 acc; u8 blk[256]; } gw_t;
static void gw_block(gw_t* s){
	if(!s->blen) return;
	if(s->pos + s->blen + 1 > s->cap){ s->err = 1; s->blen = 0; return; }
	s->out[s->pos++] = (u8)s->blen;
	memcpy(s->out + s->pos,s->blk,s->blen);
	s->pos += s->blen; s->blen = 0;
}
static void gw_code(gw_t* s,int code,int size){
	s->acc |= (u32)code << s->nbits; s->nbits += size;
	while(s->nbits >= 8){
		s->blk[s->blen++] = (u8)(s->acc & 0xFF);
		s->acc >>= 8; s->nbits -= 8;
		if(s->blen == 255) gw_block(s);
	}
}
/* LZW 压缩 n 个索引（都小于 2^minCode，minCode 2~8），输出 GIF 图像数据：最小码长字节 + 子块 + 0 结尾。
   返回字节数；out 容量不够返回 -1（容量取 n*2+1024 一定够） */
API int v_gifLzw(const u8* idx,int n,int minCode,u8* out,int cap){
	int clear, eoi, maxCode, size, cur, i;
	int* hk; short* hv;
	gw_t s;
	if(minCode < 2) minCode = 2;
	if(minCode > 8) minCode = 8;
	if(cap < 4) return -1;
	clear = 1 << minCode; eoi = clear + 1; maxCode = clear + 1; size = minCode + 1;
	memset(&s,0,sizeof(s));
	s.out = out; s.cap = cap;
	out[s.pos++] = (u8)minCode;
	hk = (int*)malloc(sizeof(int) * 8192); hv = (short*)malloc(sizeof(short) * 8192);
	memset(hk,0xFF,sizeof(int) * 8192);
	gw_code(&s,clear,size);
	if(n > 0){
		cur = idx[0];
		for(i = 1;i < n;i++){
			int c = idx[i], key = (cur << 8) | c;
			u32 h = hash32((u32)key) & 8191;
			while(hk[h] != -1 && hk[h] != key) h = (h + 1) & 8191;
			if(hk[h] == key){ cur = hv[h]; continue; }
			gw_code(&s,cur,size);
			maxCode++;
			hk[h] = key; hv[h] = (short)maxCode;
			if(maxCode >= (1 << size)) size++;
			if(maxCode == 4095){
				gw_code(&s,clear,size);
				memset(hk,0xFF,sizeof(int) * 8192);
				size = minCode + 1; maxCode = clear + 1;
			}
			cur = c;
		}
		gw_code(&s,cur,size);
	}
	gw_code(&s,eoi,size);
	if(s.nbits > 0){ s.blk[s.blen++] = (u8)(s.acc & 0xFF); s.nbits = 0; if(s.blen == 255) gw_block(&s); }
	gw_block(&s);
	free(hk); free(hv);
	if(s.err || s.pos + 1 > cap) return -1;
	out[s.pos++] = 0;
	return s.pos;
}
