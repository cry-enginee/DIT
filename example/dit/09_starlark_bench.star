# example/dit/09_starlark_bench.star
# DIT Starlark 性能基准测试（整数累加、列表推导、埃氏素数筛）

def int_loop(n):
    s = 0
    for i in range(1, n + 1):
        s += i
    return s

def list_comp(n):
    xs = [i * 2 + 1 for i in range(n)]
    s = 0
    for v in xs:
        s += v
    return s

def sieve_primes(limit):
    sieve = [True] * (limit + 1)
    cnt = 0
    for i in range(2, limit + 1):
        if sieve[i]:
            cnt += 1
            for j in range(i * i, limit + 1, i):
                sieve[j] = False
    return cnt

print("=== DIT Starlark Performance Benchmark ===")
r1 = int_loop(100000)
print("  1. int_loop (100K)       :", r1)
r2 = list_comp(50000)
print("  2. list_comp (50K)       :", r2)
r3 = sieve_primes(10000)
print("  3. sieve_primes (10K)    :", r3)
if r1 != 5000050000 or r2 != 2500000000 or r3 != 1229:
    fail("starlark bench verification failed")
print("=== STARLARK_BENCH_OK ===")
