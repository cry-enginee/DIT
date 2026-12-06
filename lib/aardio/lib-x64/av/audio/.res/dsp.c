/* av.audio.dsp 的 C 源码：处理 float32 平面缓冲区的 DSP 内核。
   改完运行同目录 build.aardio 重建 dsp.dll（tcc 编译，32 位，只依赖 msvcrt.dll），再跑 av.audio 的测试。
   库（../dsp.aardio）用 $ 把 dsp.dll 编译进代码并内存加载，运行时不需要 tcc。
   标了 API 的函数才导出；新增导出函数要在 dsp.aardio 里用 api() 声明原型。
   不要用可写的全局变量：多个线程共享同一个 DLL 模块。 */

#include <math.h>
#include <stdlib.h>
#include <string.h>
#include <windows.h>

#define API __declspec(dllexport)

#define PI 3.14159265358979323846
#define TWOPI 6.28318530717958647692
#define ADN 1e-18

typedef unsigned int u32;

static u32 rng_next(u32* s){ u32 x=*s; x^=x<<13; x^=x>>17; x^=x<<5; *s=x; return x; }
static double rng_uni(u32* s){ return (double)(rng_next(s)>>8)*(2.0/16777216.0)-1.0; }
static double rng_01(u32* s){ return (double)(rng_next(s)>>8)*(1.0/16777216.0); }
static u32 rng_seed(int seed){ u32 s=((u32)seed)*2654435761u ^ 0x9E3779B9u; if(!s) s=0x12345678u; rng_next(&s); rng_next(&s); rng_next(&s); return s; }
static double dmax(double a,double b){ return a>b?a:b; }

/* ---------- 基础运算 ---------- */
API void a_fill(float* x,int n,double v){ int i; float f=(float)v; for(i=0;i<n;i++) x[i]=f; }
API void a_scale(float* x,int n,double g){ int i; for(i=0;i<n;i++) x[i]=(float)(x[i]*g); }
API void a_ramp(float* x,int n,double g0,double g1){ int i; double d=(n>1)?(g1-g0)/(n-1):0; for(i=0;i<n;i++) x[i]=(float)(x[i]*(g0+d*i)); }
API void a_mix(float* dst,const float* src,int n,double g){ int i; for(i=0;i<n;i++) dst[i]+=(float)(src[i]*g); }
API void a_mul(float* x,const float* m,int n){ int i; for(i=0;i<n;i++) x[i]*=m[i]; }
API void a_copy(float* dst,const float* src,int n){ memmove(dst,src,(size_t)n*sizeof(float)); }
API void a_reverse(float* x,int n){ int i=0,j=n-1; while(i<j){ float t=x[i]; x[i]=x[j]; x[j]=t; i++; j--; } }
API double a_peak(const float* x,int n){ double m=0; int i; for(i=0;i<n;i++){ double a=fabs(x[i]); if(a>m) m=a; } return m; }
API double a_sumsq(const float* x,int n){ double s=0; int i; for(i=0;i<n;i++) s+=(double)x[i]*x[i]; return s; }
API double a_sum(const float* x,int n){ double s=0; int i; for(i=0;i<n;i++) s+=x[i]; return s; }
API int a_count_over(const float* x,int n,double lim){ int c=0,i; for(i=0;i<n;i++) if(fabs(x[i])>=lim) c++; return c; }
API int a_first_over(const float* x,int n,double lim){ int i; for(i=0;i<n;i++) if(fabs(x[i])>lim) return i; return -1; }
API int a_last_over(const float* x,int n,double lim){ int i; for(i=n-1;i>=0;i--) if(fabs(x[i])>lim) return i; return -1; }

/* 每 hop 个采样求一次平方和（响度、起音检测用） */
API void a_hop_sumsq(const float* x,int n,int hop,double* out,int nb){
	int b,i;
	for(b=0;b<nb;b++){
		double s=0; int s0=b*hop, m=hop;
		if(s0>=n){ out[b]=0; continue; }
		if(s0+m>n) m=n-s0;
		for(i=0;i<m;i++){ double v=x[s0+i]; s+=v*v; }
		out[b]=s;
	}
}

/* ---------- 控制曲线 ---------- */
/* pts：npts 组 {t,v,shape,curv}；shape 0 线性/曲率 1 指数 2 保持 3 余弦；out[0] 对应时间 t0 */
API void a_curve(float* out,int n,const double* pts,int npts,double sr,double t0){
	int i,k=0;
	if(npts<=0){ a_fill(out,n,0); return; }
	for(i=0;i<n;i++){
		double t=t0+(double)i/sr, v;
		while(k<npts-1 && t>=pts[(k+1)*4]) k++;
		if(npts==1 || t<pts[0]) v=pts[1];
		else if(k>=npts-1) v=pts[(npts-1)*4+1];
		else{
			const double* a=pts+k*4; const double* b=a+4;
			double span=b[0]-a[0], x=(span>0)?(t-a[0])/span:1.0, c=b[3];
			int shape=(int)b[2];
			if(x<0) x=0; if(x>1) x=1;
			if(shape==2) v=a[1];
			else if(shape==1 && a[1]*b[1]>0) v=a[1]*pow(b[1]/a[1],x);
			else if(shape==3) v=a[1]+(b[1]-a[1])*(0.5-0.5*cos(PI*x));
			else if(c>1e-4 || c<-1e-4) v=a[1]+(b[1]-a[1])*(1.0-exp(c*x))/(1.0-exp(c));
			else v=a[1]+(b[1]-a[1])*x;
		}
		out[i]=(float)v;
	}
}

/* 控制点（每 step 个采样一个）线性插值 */
API void a_interp(float* out,int n,const float* ctl,int nctl,int step){
	int i;
	if(step<1) step=1;
	for(i=0;i<n;i++){
		int k=i/step, k1=k+1; double f=(double)(i-k*step)/step, a, b;
		if(k>=nctl) k=nctl-1; if(k1>=nctl) k1=nctl-1;
		a=ctl[k]; b=ctl[k1];
		out[i]=(float)(a+(b-a)*f);
	}
}

/* ---------- 振荡器 ---------- */
static double blep(double t,double dt){
	if(dt<=0) return 0;
	if(t<dt){ t/=dt; return t+t-t*t-1.0; }
	if(t>1.0-dt){ t=(t-1.0)/dt; return t*t+t+t+1.0; }
	return 0.0;
}

/* wave 0 正弦 1 三角 2 锯齿 3 脉冲（PolyBLEP 抗混叠）；f=(fbuf?fbuf[i]:f0)*fmul；幅度 amp*(abuf?abuf[i]:1)；返回结束相位 */
API double a_osc(float* out,int n,int wave,double f0,const float* fbuf,double fmul,double phase,double pw,double amp,const float* abuf,double sr){
	int i;
	if(pw<0.01) pw=0.01; if(pw>0.99) pw=0.99;
	phase-=floor(phase);
	for(i=0;i<n;i++){
		double f=(fbuf?fbuf[i]:f0)*fmul, dt=f/sr, adt=fabs(dt), v;
		if(adt>0.5) adt=0.5;
		switch(wave){
		case 1: { double p=phase+0.25; p-=floor(p); v=(p<0.5)?(4.0*p-1.0):(3.0-4.0*p); } break;
		case 2: v=2.0*phase-1.0-blep(phase,adt); break;
		case 3: { double p2=phase+1.0-pw; p2-=floor(p2); v=(phase<pw)?1.0:-1.0; v+=blep(phase,adt); v-=blep(p2,adt); v-=(2.0*pw-1.0); } break;
		default: v=sin(TWOPI*phase);
		}
		out[i]+=(float)(v*amp*(abuf?abuf[i]:1.0f));
		phase+=dt; phase-=floor(phase);
	}
	return phase;
}

/* 双算子 FM：sin(2π·φc + idx·sin(2π·φm) + fb·上一输出)，调制器频率 = f·ratio */
API void a_fm(float* out,int n,double f0,const float* fbuf,double ratio,double index,const float* ibuf,double fb,double amp,const float* abuf,double sr){
	int i; double pc=0, pm=0, prev=0;
	for(i=0;i<n;i++){
		double f=fbuf?fbuf[i]:f0, idx=ibuf?ibuf[i]:index, v;
		v=sin(TWOPI*pc + idx*sin(TWOPI*pm) + fb*prev);
		prev=v;
		out[i]+=(float)(v*amp*(abuf?abuf[i]:1.0f));
		pc+=f/sr; pc-=floor(pc);
		pm+=f*ratio/sr; pm-=floor(pm);
	}
}

/* 噪声 color 0 白 1 粉红 2 布朗 */
API void a_noise(float* out,int n,int color,int seed,double amp,const float* abuf){
	u32 s=rng_seed(seed); int i;
	double b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0,br=0;
	for(i=0;i<n;i++){
		double w=rng_uni(&s), v;
		if(color==1){
			b0=0.99886*b0+w*0.0555179; b1=0.99332*b1+w*0.0750759; b2=0.96900*b2+w*0.1538520;
			b3=0.86650*b3+w*0.3104856; b4=0.55000*b4+w*0.5329522; b5=-0.7616*b5-w*0.0168980;
			v=(b0+b1+b2+b3+b4+b5+b6+w*0.5362)*0.11; b6=w*0.115926;
		}
		else if(color==2){ br=(br+0.02*w)/1.02; v=br*3.5; }
		else v=w;
		out[i]+=(float)(v*amp*(abuf?abuf[i]:1.0f));
	}
}

/* 随机脉冲（每秒平均 density 个） */
API void a_dust(float* out,int n,double density,int seed,double amp,double sr){
	u32 s=rng_seed(seed); double p=density/sr; int i;
	for(i=0;i<n;i++){ if(rng_01(&s)<p) out[i]+=(float)(amp*rng_uni(&s)); }
}

/* Karplus-Strong 拨弦：decay 为衰减到 -60dB 的秒数，bright 0~1；用分数延迟全通滤波器保证音准 */
API void a_pluck(float* out,int n,double freq,double decay,double bright,int seed,double amp,double sr){
	int L,i,idx=0; float* dl; double D,frac,c,g,S,apx=0,apy=0,prev=0;
	if(freq<20) freq=20; if(freq>sr*0.25) freq=sr*0.25;
	if(bright<0) bright=0; if(bright>1) bright=1;
	if(decay<0.01) decay=0.01;
	S=0.5*(1.0-bright*0.9);
	D=sr/freq-S;
	L=(int)floor(D-0.1); if(L<2) L=2;
	frac=D-L; c=(1.0-frac)/(1.0+frac);
	g=pow(10.0,-3.0/(decay*freq));
	dl=(float*)calloc(L,sizeof(float)); if(!dl) return;
	{
		u32 s=rng_seed(seed); double lp=0, a=0.15+0.85*bright, mean=0, pk=0;
		for(i=0;i<L;i++){ lp+=a*(rng_uni(&s)-lp); dl[i]=(float)lp; mean+=lp; }
		mean/=L;
		for(i=0;i<L;i++){ dl[i]-=(float)mean; if(fabs(dl[i])>pk) pk=fabs(dl[i]); }
		if(pk>0) for(i=0;i<L;i++) dl[i]=(float)(dl[i]/pk);
	}
	for(i=0;i<n;i++){
		double x0=dl[idx], y=(1.0-S)*x0+S*prev, ap;
		prev=x0;
		ap=c*y+apx-c*apy; apx=y; apy=ap;
		dl[idx]=(float)(ap*g+ADN);
		if(++idx>=L) idx=0;
		out[i]+=(float)(x0*amp);
	}
	free(dl);
}

/* 模态合成（钟、木琴、玻璃）：modes 为 count 组 {频率,幅度,T60秒}；从零相位开始，无爆音 */
API void a_modal(float* out,int n,const double* modes,int count,double amp,double sr){
	int m,i;
	for(m=0;m<count;m++){
		double f=modes[m*3], a=modes[m*3+1]*amp, t60=modes[m*3+2], r, w, c, s, re, im;
		if(f<=0 || f>=sr*0.49 || a==0) continue;
		r=(t60>0)?pow(10.0,-3.0/(t60*sr)):0;
		w=TWOPI*f/sr; c=cos(w)*r; s=sin(w)*r; re=a; im=0;
		for(i=0;i<n;i++){
			double nr=re*c-im*s, ni=re*s+im*c; re=nr; im=ni;
			out[i]+=(float)im;
			if((i&1023)==1023 && fabs(re)+fabs(im)<1e-7) break;
		}
	}
}

/* ---------- 滤波器 ---------- */
/* 状态变量滤波器（Simper TPT，可调制截止频率）
   mode 0 低通 1 高通 2 带通(峰值 0dB) 3 陷波 4 峰值EQ 5 全通 6 低架 7 高架；gainDb 用于 4/6/7 */
API void a_svf(float* x,int n,int mode,double fc,const float* fbuf,double q,double gainDb,double sr){
	double ic1=0,ic2=0,g=0,k=0,a1=0,a2=0,a3=0,m0=1,m1=0,m2=0,A=pow(10.0,gainDb/40.0);
	int i;
	if(q<0.05) q=0.05;
	for(i=0;i<n;i++){
		double v0,v1,v2,v3;
		if(i==0 || (fbuf && (i&3)==0)){
			double f=fbuf?fbuf[i]:fc;
			if(f<10) f=10; if(f>sr*0.49) f=sr*0.49;
			g=tan(PI*f/sr); k=1.0/q;
			switch(mode){
			case 1: m0=1; m1=-k; m2=-1; break;
			case 2: m0=0; m1=k; m2=0; break;
			case 3: m0=1; m1=-k; m2=0; break;
			case 4: k=1.0/(q*A); m0=1; m1=k*(A*A-1.0); m2=0; break;
			case 5: m0=1; m1=-2.0*k; m2=0; break;
			case 6: g/=sqrt(A); m0=1; m1=k*(A-1.0); m2=A*A-1.0; break;
			case 7: g*=sqrt(A); m0=A*A; m1=k*(1.0-A)*A; m2=1.0-A*A; break;
			default: m0=0; m1=0; m2=1;
			}
			a1=1.0/(1.0+g*(g+k)); a2=g*a1; a3=g*a2;
		}
		v0=x[i]; v3=v0-ic2; v1=a1*ic1+a2*v3; v2=ic2+a2*ic1+a3*v3;
		ic1=2.0*v1-ic1; ic2=2.0*v2-ic2;
		if(fabs(ic1)<1e-20) ic1=0; if(fabs(ic2)<1e-20) ic2=0;
		x[i]=(float)(m0*v0+m1*v1+m2*v2);
	}
}

/* 双二阶滤波器（系数已按 a0 归一化） */
API void a_biquad(float* x,int n,double b0,double b1,double b2,double a1,double a2){
	double z1=0,z2=0; int i;
	for(i=0;i<n;i++){ double in=x[i], y=b0*in+z1; z1=b1*in-a1*y+z2; z2=b2*in-a2*y; if(fabs(z1)<1e-25) z1=0; if(fabs(z2)<1e-25) z2=0; x[i]=(float)y; }
}

/* ---------- 失真 ---------- */
/* type 0 tanh（输入 1 输出 1） 1 硬削波 2 正弦折叠 3 不对称（偶次谐波）；mix 干湿比 */
API void a_shape(float* x,int n,int type,double drive,double mix){
	int i; double norm, bias=0.25, nb;
	if(drive<0.01) drive=0.01;
	norm=1.0/tanh(drive);
	nb=tanh(bias);
	for(i=0;i<n;i++){
		double d=x[i], v=d*drive, y;
		switch(type){
		case 1: y=(v>1.0)?1.0:((v<-1.0)?-1.0:v); break;
		case 2: y=sin(v*PI*0.5); break;
		case 3: y=(tanh(v+bias)-nb)*norm; break;
		default: y=tanh(v)*norm;
		}
		x[i]=(float)(d+(y-d)*mix);
	}
}

/* 降低位深与采样率（hold 个采样保持一个值） */
API void a_crush(float* x,int n,double bits,int hold){
	int i; double q=pow(2.0,bits-1.0); float h=0;
	if(hold<1) hold=1; if(q<1) q=1;
	for(i=0;i<n;i++){ if(i%hold==0) h=(float)(floor(x[i]*q+0.5)/q); x[i]=h; }
}

/* ---------- 声像 ---------- */
/* 单声道 src 按声像叠加到 dL/dR：恒定功率，居中时两声道增益均为 1 */
API void a_pan_mix(float* dL,float* dR,const float* src,int n,double pan,const float* pbuf,double gain){
	int i; double gl=0,gr=0,last=1e9;
	for(i=0;i<n;i++){
		double p=pbuf?pbuf[i]:pan;
		if(p!=last){
			double q=(p<-1.0)?-1.0:((p>1.0)?1.0:p), th=(q+1.0)*PI*0.25;
			gl=cos(th)*1.4142135623730951*gain; gr=sin(th)*1.4142135623730951*gain; last=p;
		}
		dL[i]+=(float)(src[i]*gl); dR[i]+=(float)(src[i]*gr);
	}
}

/* 中/侧声道宽度：w=0 单声道，1 不变，>1 更宽 */
API void a_width(float* L,float* R,int n,double w){
	int i;
	for(i=0;i<n;i++){ double m=(L[i]+R[i])*0.5, s=(L[i]-R[i])*0.5*w; L[i]=(float)(m+s); R[i]=(float)(m-s); }
}

/* ---------- 延迟与混响 ---------- */
/* 反馈延迟：R 为 NULL 时单声道；pingpong 时左右交替；damp 0~1 为反馈回路低通 */
API int a_delay(float* L,float* R,int n,int d,double fb,double wet,double damp,int pingpong){
	float *bl,*br=0; int i,idx=0; double lpL=0,lpR=0, c=1.0-damp;
	if(d<1) d=1;
	bl=(float*)calloc(d,sizeof(float)); if(!bl) return -1;
	if(R){ br=(float*)calloc(d,sizeof(float)); if(!br){ free(bl); return -1; } }
	for(i=0;i<n;i++){
		double inL=L[i], oL=bl[idx];
		lpL+=c*(oL-lpL);
		if(R){
			double inR=R[i], oR=br[idx];
			lpR+=c*(oR-lpR);
			if(pingpong){ bl[idx]=(float)((inL+inR)*0.5+lpR*fb+ADN); br[idx]=(float)(lpL*fb+ADN); }
			else { bl[idx]=(float)(inL+lpL*fb+ADN); br[idx]=(float)(inR+lpR*fb+ADN); }
			L[i]=(float)(inL+oL*wet); R[i]=(float)(inR+oR*wet);
		}
		else { bl[idx]=(float)(inL+lpL*fb+ADN); L[i]=(float)(inL+oL*wet); }
		if(++idx>=d) idx=0;
	}
	free(bl); if(br) free(br);
	return 0;
}

/* Freeverb（Jezar）立体声混响，原地处理；R 为 NULL 时单声道输入、只输出到 L */
typedef struct { float* b; int n; int i; double st; } fv_comb;
typedef struct { float* b; int n; int i; } fv_ap;
static const int fv_ct[8]={1116,1188,1277,1356,1422,1491,1557,1617};
static const int fv_at[4]={556,441,341,225};
API int a_freeverb(float* L,float* R,int n,double room,double damp,double wet,double dry,double width,double sr){
	fv_comb cl[8],cr[8]; fv_ap al[4],ar[4]; int i,j,total=0; float *mem,*p;
	double scale=sr/44100.0, fb=0.28*room+0.7, d1=0.4*damp, d2=1.0-d1;
	double wet1=wet*(width*0.5+0.5), wet2=wet*((1.0-width)*0.5);
	for(j=0;j<8;j++){ cl[j].n=(int)(fv_ct[j]*scale); cr[j].n=(int)((fv_ct[j]+23)*scale); total+=cl[j].n+cr[j].n; }
	for(j=0;j<4;j++){ al[j].n=(int)(fv_at[j]*scale); ar[j].n=(int)((fv_at[j]+23)*scale); total+=al[j].n+ar[j].n; }
	mem=(float*)calloc(total,sizeof(float)); if(!mem) return -1; p=mem;
	for(j=0;j<8;j++){ cl[j].b=p; p+=cl[j].n; cl[j].i=0; cl[j].st=0; cr[j].b=p; p+=cr[j].n; cr[j].i=0; cr[j].st=0; }
	for(j=0;j<4;j++){ al[j].b=p; p+=al[j].n; al[j].i=0; ar[j].b=p; p+=ar[j].n; ar[j].i=0; }
	for(i=0;i<n;i++){
		double inL=L[i], inR=R?R[i]:inL, input=(inL+inR)*0.015, oL=0, oR=0;
		for(j=0;j<8;j++){
			fv_comb* c=&cl[j]; double o=c->b[c->i];
			c->st=o*d2+c->st*d1; c->b[c->i]=(float)(input+c->st*fb+ADN); if(++c->i>=c->n) c->i=0; oL+=o;
			c=&cr[j]; o=c->b[c->i];
			c->st=o*d2+c->st*d1; c->b[c->i]=(float)(input+c->st*fb+ADN); if(++c->i>=c->n) c->i=0; oR+=o;
		}
		for(j=0;j<4;j++){
			fv_ap* a=&al[j]; double bo=a->b[a->i], o=bo-oL;
			a->b[a->i]=(float)(oL+bo*0.5); if(++a->i>=a->n) a->i=0; oL=o;
			a=&ar[j]; bo=a->b[a->i]; o=bo-oR;
			a->b[a->i]=(float)(oR+bo*0.5); if(++a->i>=a->n) a->i=0; oR=o;
		}
		L[i]=(float)(oL*wet1+oR*wet2+inL*dry);
		if(R) R[i]=(float)(oR*wet1+oL*wet2+inR*dry);
	}
	free(mem);
	return 0;
}

/* 立体声合唱（每声道 3 个调制延迟），原地处理 */
API int a_chorus(float* L,float* R,int n,double rate,double depthMs,double baseMs,double mix,double sr){
	int maxd=(int)((baseMs+depthMs)*0.001*sr)+4, i, v, idx=0; float *bl,*br;
	double base=baseMs*0.001*sr, depth=depthMs*0.001*sr, ph=0, inc=rate/sr;
	static const double offL[3]={0.0,1.0/3,2.0/3}, offR[3]={1.0/6,0.5,5.0/6};
	bl=(float*)calloc(maxd,sizeof(float)); br=(float*)calloc(maxd,sizeof(float));
	if(!bl||!br){ free(bl); free(br); return -1; }
	for(i=0;i<n;i++){
		double inL=L[i], inR=R?R[i]:inL, wl=0, wr=0;
		bl[idx]=(float)inL; br[idx]=(float)inR;
		for(v=0;v<3;v++){
			double dL=base+depth*(0.5+0.5*sin(TWOPI*(ph+offL[v]))), dR=base+depth*(0.5+0.5*sin(TWOPI*(ph+offR[v])));
			double pL=idx-dL, pR=idx-dR; int kL,kR; double fL,fR;
			while(pL<0) pL+=maxd; while(pR<0) pR+=maxd;
			kL=(int)pL; fL=pL-kL; kR=(int)pR; fR=pR-kR;
			wl+=bl[kL%maxd]*(1.0-fL)+bl[(kL+1)%maxd]*fL;
			wr+=br[kR%maxd]*(1.0-fR)+br[(kR+1)%maxd]*fR;
		}
		L[i]=(float)(inL+wl/3.0*mix);
		if(R) R[i]=(float)(inR+wr/3.0*mix);
		if(++idx>=maxd) idx=0;
		ph+=inc; ph-=floor(ph);
	}
	free(bl); free(br);
	return 0;
}

/* ---------- 动态 ---------- */
/* 压缩器（前馈、dB 域平滑），sL 为 NULL 时用自身检测；返回最大增益衰减 dB */
API double a_compress(float* L,float* R,int n,const float* sL,const float* sR,double thr,double ratio,double knee,double att,double rel,double makeup,double sr){
	double ca=exp(-1.0/(dmax(att,1e-5)*sr)), cr=exp(-1.0/(dmax(rel,1e-5)*sr)), gs=0, mk=pow(10.0,makeup/20.0), maxgr=0, slope;
	const float* dL=sL?sL:L; const float* dR=sL?sR:R; int i;
	if(ratio<1) ratio=1;
	slope=1.0-1.0/ratio;
	for(i=0;i<n;i++){
		double x=fabs(dL[i]), xdb, over, gr;
		if(dR){ double y=fabs(dR[i]); if(y>x) x=y; }
		xdb=(x>1e-9)?20.0*log10(x):-180.0; over=xdb-thr;
		if(knee>0 && over>-knee*0.5 && over<knee*0.5){ double t=over+knee*0.5; gr=slope*t*t/(2.0*knee); }
		else if(over>0) gr=slope*over; else gr=0;
		gs=(gr>gs)?(ca*gs+(1.0-ca)*gr):(cr*gs+(1.0-cr)*gr);
		if(gs>maxgr) maxgr=gs;
		{ double g=pow(10.0,-gs/20.0)*mk; L[i]=(float)(L[i]*g); if(R) R[i]=(float)(R[i]*g); }
	}
	return maxgr;
}

/* 闪避：侧链峰值包络（attack/release 秒，在 dB 域平滑衰减量）超过 thr dB 后按 range dB 线性增加衰减，最多 amount dB；返回最大衰减 dB */
API double a_duck(float* L,float* R,int n,const float* sL,const float* sR,double thr,double range,double amount,double att,double rel,double sr){
	double ca=exp(-1.0/(dmax(att,1e-5)*sr)), cr=exp(-1.0/(dmax(rel,1e-5)*sr)), gs=0, maxgr=0, lastgs=-1, g=1.0, thrAmp=pow(10.0,thr/20.0);
	int i;
	if(range<0.1) range=0.1;
	for(i=0;i<n;i++){
		double x=fabs(sL[i]), target=0;
		if(sR){ double y=fabs(sR[i]); if(y>x) x=y; }
		if(x>thrAmp){ double t=(20.0*log10(x)-thr)/range; if(t>1) t=1; target=amount*t; }
		gs=(target>gs)?(ca*gs+(1.0-ca)*target):(cr*gs+(1.0-cr)*target);
		if(gs<1e-6) gs=0;
		if(gs>maxgr) maxgr=gs;
		if(gs!=lastgs){ g=pow(10.0,-gs/20.0); lastgs=gs; }
		L[i]=(float)(L[i]*g); if(R) R[i]=(float)(R[i]*g);
	}
	return maxgr;
}

/* 4 倍过采样峰值包络：out[i] = 各声道 max(|x[i]|, 相邻采样之间 3 个插值点)；
   coef 为 3 相 × taps 个系数；局部峰值低于 skipBelow 时不插值 */
API void a_tp_env(const float* L,const float* R,int n,float* out,const double* coef,int taps,double skipBelow){
	int i,p,k,h=taps/2;
	for(i=0;i<n;i++){
		double m=fabs(L[i]), loc;
		if(R){ double r=fabs(R[i]); if(r>m) m=r; }
		loc=m;
		if(i+1<n){ double a=fabs(L[i+1]); if(a>loc) loc=a; if(R){ a=fabs(R[i+1]); if(a>loc) loc=a; } }
		if(loc>=skipBelow){
			for(p=0;p<3;p++){
				const double* c=coef+p*taps; double sl=0,sr=0;
				int j0=i-h+1;
				if(j0>=0 && j0+taps<=n){
					for(k=0;k<taps;k++){ sl+=c[k]*L[j0+k]; if(R) sr+=c[k]*R[j0+k]; }
				}
				else{
					for(k=0;k<taps;k++){ int j=j0+k; if(j<0||j>=n) continue; sl+=c[k]*L[j]; if(R) sr+=c[k]*R[j]; }
				}
				sl=fabs(sl); sr=fabs(sr);
				if(sl>m) m=sl; if(sr>m) m=sr;
			}
		}
		out[i]=(float)m;
	}
}

/* 离线限幅器：检测包络 det（NULL 则用采样峰值）超过 ceiling 时衰减；
   la 个采样的前瞻窗口取最小值后做同长度平滑（保证峰值处完全到位，无过冲），rel 秒释放；返回最小增益 */
API double a_limit(float* L,float* R,int n,const float* det,double ceiling,int la,double rel,double sr){
	float *req,*hold; int *dq; int i,head=0,tail=0; double cur=1.0,ming=1.0,cr,sum=0;
	if(n<=0) return 1.0;
	if(la<1) la=1; if(la>n) la=n;
	req=(float*)malloc(n*sizeof(float)); hold=(float*)malloc(n*sizeof(float)); dq=(int*)malloc(n*sizeof(int));
	if(!req||!hold||!dq){ free(req); free(hold); free(dq); return -1; }
	for(i=0;i<n;i++){
		double x;
		if(det) x=det[i];
		else { x=fabs(L[i]); if(R){ double y=fabs(R[i]); if(y>x) x=y; } }
		req[i]=(float)((x>ceiling)?ceiling/x:1.0);
	}
	for(i=0;i<n;i++){
		while(tail>head && req[dq[tail-1]]>=req[i]) tail--;
		dq[tail++]=i;
		if(dq[head]<=i-la) head++;
		if(i-la+1>=0) hold[i-la+1]=req[dq[head]];
	}
	{ double m=1.0; for(i=n-1;i>=0 && i>n-la;i--){ if(req[i]<m) m=req[i]; hold[i]=(float)m; } }
	cr=1.0-exp(-1.0/(dmax(rel,1e-4)*sr));
	for(i=0;i<n;i++){
		double s;
		sum+=hold[i]; if(i>=la) sum-=hold[i-la];
		s=sum/((i<la)?(i+1):la);
		if(s>1.0) s=1.0;
		if(s<cur) cur=s; else cur+=(s-cur)*cr;
		if(cur<ming) ming=cur;
		L[i]=(float)(L[i]*cur); if(R) R[i]=(float)(R[i]*cur);
	}
	free(req); free(hold); free(dq);
	return ming;
}

/* ---------- PCM 转换 ---------- */
API void a_to_pcm16(const float* L,const float* R,int n,short* out,int ch,int dither,int seed){
	u32 s=rng_seed(seed); int i;
	for(i=0;i<n;i++){
		double l=L[i]*32768.0, r=(R?R[i]:L[i])*32768.0;
		if(dither){ l+=(rng_uni(&s)+rng_uni(&s))*0.5; r+=(rng_uni(&s)+rng_uni(&s))*0.5; }
		l=floor(l+0.5); r=floor(r+0.5);
		if(l>32767) l=32767; if(l<-32768) l=-32768;
		if(r>32767) r=32767; if(r<-32768) r=-32768;
		if(ch==1) out[i]=(short)l; else { out[2*i]=(short)l; out[2*i+1]=(short)r; }
	}
}
API void a_to_f32(const float* L,const float* R,int n,float* out,int ch){
	int i; for(i=0;i<n;i++){ if(ch==1) out[i]=L[i]; else { out[2*i]=L[i]; out[2*i+1]=R?R[i]:L[i]; } }
}
/* 交错 PCM 转平面 float：fmt 1 int16 2 int24 3 int32 4 float32 5 uint8；ch 为文件声道数，只取前两个声道 */
API void a_from_pcm(const unsigned char* in,int n,int ch,int fmt,float* L,float* R){
	int i, bps=(fmt==1)?2:((fmt==2)?3:((fmt==5)?1:4)), stride=bps*ch;
	for(i=0;i<n;i++){
		int c; for(c=0;c<2 && c<ch;c++){
			const unsigned char* p=in+(size_t)i*stride+c*bps; double v;
			switch(fmt){
			case 1: v=(short)(p[0]|(p[1]<<8))/32768.0; break;
			case 2: { int t=(p[0]|(p[1]<<8)|(p[2]<<16)); if(t&0x800000) t|=~0xFFFFFF; v=t/8388608.0; } break;
			case 3: { int t=(int)(p[0]|(p[1]<<8)|(p[2]<<16)|((u32)p[3]<<24)); v=t/2147483648.0; } break;
			case 4: { float f; memcpy(&f,p,4); v=f; } break;
			default: v=(p[0]-128)/128.0;
			}
			if(c==0) L[i]=(float)v; else if(R) R[i]=(float)v;
		}
		if(ch==1 && R) R[i]=L[i];
	}
}
