 
#include <complex.h>

__declspec(dllexport) void Add(double _Complex *a,double _Complex *b,double _Complex *result) { 
   *result = *a + *b;
}

__declspec(dllexport) void Sub(double _Complex *a,double _Complex *b,double _Complex *result) { 
   *result = *a - *b;
}

__declspec(dllexport) void Mul(double _Complex *a,double _Complex *b,double _Complex *result) { 
   *result = *a * *b;
}

__declspec(dllexport) void Div(double _Complex *a,double _Complex *b,double _Complex *result) { 
   *result = *a / *b;
}

__declspec(dllexport) double RealD(double _Complex *f) { 
    return creal(*f);
}

__declspec(dllexport) double ImaginaryD(double _Complex *f) { 
    return cimag(*f);
}

__declspec(dllexport) double PhaseD(double _Complex *f) { 
    return carg(*f);
}

__declspec(dllexport) double MagnitudeD(double _Complex *f) { 
    return cabs(*f);
}

__declspec(dllexport) void Conjugate(double _Complex *f, double _Complex *result) {
    *result = conj(*f);
}

__declspec(dllexport) void Acos(double _Complex *f, double _Complex *result) { 
    *result = cacos(*f);
}

__declspec(dllexport) void Asin(double _Complex *f, double _Complex *result) { 
    *result = casin(*f);
}

__declspec(dllexport) void Atan(double _Complex *f, double _Complex *result) { 
    *result = catan(*f);
}

__declspec(dllexport) void Cos(double _Complex *f, double _Complex *result) { 
    *result = ccos(*f);
}

__declspec(dllexport) void Sin(double _Complex *f, double _Complex *result) { 
    *result = csin(*f);
}

__declspec(dllexport) void Tan(double _Complex *f, double _Complex *result) { 
    *result = ctan(*f);
}

__declspec(dllexport) void Acosh(double _Complex *f, double _Complex *result) { 
    *result = cacosh(*f);
}

__declspec(dllexport) void Asinh(double _Complex *f, double _Complex *result) { 
    *result = casinh(*f);
}

__declspec(dllexport) void Atanh(double _Complex *f, double _Complex *result) { 
    *result = catanh(*f);
}

__declspec(dllexport) void Cosh(double _Complex *f, double _Complex *result) { 
    *result = ccosh(*f);
}

__declspec(dllexport) void Sinh(double _Complex *f, double _Complex *result) { 
    *result = csinh(*f);
}

__declspec(dllexport) void Tanh(double _Complex *f, double _Complex *result) { 
    *result = ctanh(*f);
}

__declspec(dllexport) void Exp(double _Complex *f, double _Complex *result) { 
    *result = cexp(*f);
}

__declspec(dllexport) void Log(double _Complex *f, double _Complex *result) { 
    *result = clog(*f);
}

__declspec(dllexport) void Pow(double _Complex *f1, double _Complex *f2, double _Complex *result) { 
    *result = cpow(*f1, *f2);
}

__declspec(dllexport) void Sqrt(double _Complex *f, double _Complex *result) { 
    *result = csqrt(*f);
}

__declspec(dllexport) void Project(double _Complex *f, double _Complex *result) { 
    *result = cproj(*f);
}

__declspec(dllexport) float AddF(float _Complex *a,float _Complex *b,float _Complex *result) { 
   *result = *a + *b;
}

__declspec(dllexport) float SubF(float _Complex *a,float _Complex *b,float _Complex *result) { 
   *result = *a - *b;
}

__declspec(dllexport) float MulF(float _Complex *a,float _Complex *b,float _Complex *result) { 
   *result = *a * *b;
}

__declspec(dllexport) float DivF(float _Complex *a,float _Complex *b,float _Complex *result) { 
   *result = *a / *b;
}

__declspec(dllexport) float RealF(float _Complex *f) { 
    return crealf(*f);
}

__declspec(dllexport) float ImaginaryF(float _Complex *f) { 
    return cimagf(*f);
}

__declspec(dllexport) float PhaseF(float _Complex *f) { 
    return cargf(*f);
}

__declspec(dllexport) float MagnitudeF(float _Complex *f) { 
    return cabsf(*f);
}

__declspec(dllexport) void ConjugateF(float _Complex *f, float _Complex *result) {
    *result = conjf(*f);
}

__declspec(dllexport) void AcosF(float _Complex *f, float _Complex *result) { 
    *result = cacosf(*f);
}

__declspec(dllexport) void AsinF(float _Complex *f, float _Complex *result) { 
    *result = casinf(*f);
}

__declspec(dllexport) void AtanF(float _Complex *f, float _Complex *result) { 
    *result = catanf(*f);
}

__declspec(dllexport) void CosF(float _Complex *f, float _Complex *result) { 
    *result = ccosf(*f);
}

__declspec(dllexport) void SinF(float _Complex *f, float _Complex *result) { 
    *result = csinf(*f);
}

__declspec(dllexport) void TanF(float _Complex *f, float _Complex *result) { 
    *result = ctanf(*f);
}

__declspec(dllexport) void AcoshF(float _Complex *f, float _Complex *result) { 
    *result = cacoshf(*f);
}

__declspec(dllexport) void AsinhF(float _Complex *f, float _Complex *result) { 
    *result = casinhf(*f);
}

__declspec(dllexport) void AtanhF(float _Complex *f, float _Complex *result) { 
    *result = catanhf(*f);
}

__declspec(dllexport) void CoshF(float _Complex *f, float _Complex *result) { 
    *result = ccoshf(*f);
}

__declspec(dllexport) void SinhF(float _Complex *f, float _Complex *result) { 
    *result = csinhf(*f);
}

__declspec(dllexport) void TanhF(float _Complex *f, float _Complex *result) { 
    *result = ctanhf(*f);
}

__declspec(dllexport) void ExpF(float _Complex *f, float _Complex *result) { 
    *result = cexpf(*f);
}

__declspec(dllexport) void LogF(float _Complex *f, float _Complex *result) { 
    *result = clogf(*f);
}

__declspec(dllexport) void PowF(float _Complex *f1, float _Complex *f2, float _Complex *result) { 
    *result = cpowf(*f1, *f2);
}

__declspec(dllexport) void SqrtF(float _Complex *f, float _Complex *result) { 
    *result = csqrtf(*f);
}

__declspec(dllexport) void ProjectF(float _Complex *f, float _Complex *result) { 
    *result = cprojf(*f);
}
