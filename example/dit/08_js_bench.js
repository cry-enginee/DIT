// example/dit/08_js_bench.js
// DIT 精简 JavaScript (ES5/ES6) 性能基准测试

function bench(name, fn) {
  const t0 = Date.now();
  const res = fn();
  const ms = Date.now() - t0;
  console.log("  " + name + " : " + ms + " ms  (result=" + res + ")");
  return res;
}

console.log("=== DIT JavaScript Performance Benchmark ===");

const r1 = bench("1. int_loop (500K)       ", () => {
  let s = 0;
  for (let i = 1; i <= 500000; i++) s += i;
  return s;
});
if (r1 !== 125000250000) throw new Error("int_loop mismatch: " + r1);

const r2 = bench("2. array_sum (100K)      ", () => {
  const arr = [];
  for (let i = 1; i <= 100000; i++) arr.push(i);
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += arr[i];
  return s;
});
if (r2 !== 5000050000) throw new Error("array_sum mismatch: " + r2);

const r3 = bench("3. sieve_primes (20K)    ", () => {
  const n = 20000;
  const comp = new Array(n + 1);
  let cnt = 0;
  for (let i = 2; i <= n; i++) {
    if (!comp[i]) {
      cnt++;
      for (let j = i * i; j <= n; j += i) comp[j] = true;
    }
  }
  return cnt;
});
if (r3 !== 2262) throw new Error("sieve mismatch: " + r3);

console.log("=== JS_BENCH_OK ===");
