<?php
// example/dit/07_php8_jit_bench.php
// PHP 8 + Tier B x64 Loop JIT 综合性能基准测试

function bench(string $name, callable $fn) {
    $t0 = microtime(true);
    $res = $fn();
    $ms = round((microtime(true) - $t0) * 1000.0, 2);
    echo sprintf("  %-26s : %7.2f ms  (result=%s)\n", $name, $ms, (string)$res);
    return $res;
}

echo "=== DIT PHP 8 Tier B x64 Loop JIT Benchmark ===\n";

$r1 = bench("1. int_loop (5M)", function () {
    $s = 0;
    for ($i = 1; $i <= 5000000; $i++) {
        $s += $i;
    }
    return $s;
});
if ($r1 !== 12500002500000) { throw new Exception("int_loop mismatch"); }

$r2 = bench("2. float_leibniz_pi (1M)", function () {
    $pi = 0.0;
    $sign = 1.0;
    for ($i = 0; $i < 1000000; $i++) {
        $pi += $sign / (2.0 * $i + 1.0);
        $sign = -$sign;
    }
    return sprintf("%.6f", $pi * 4.0);
});

$r3 = bench("3. sieve_primes (50K)", function () {
    $n = 50000;
    $comp = [];
    $cnt = 0;
    for ($i = 2; $i <= $n; $i++) {
        if (empty($comp[$i])) {
            $cnt++;
            for ($j = $i * $i; $j <= $n; $j += $i) {
                $comp[$j] = true;
            }
        }
    }
    return $cnt;
});
if ($r3 !== 5133) { throw new Exception("sieve mismatch"); }

echo "=== PHP8_BENCH_OK ===\n";
