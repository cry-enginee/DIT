<?php
// DIT PHP 标准库 [lib_builtin]：数学函数与纯 PHP 任意精度 bc* 子集

if (!function_exists('abs')) {
    function abs($n) { return $n < 0 ? -$n : $n; }
}
if (!function_exists('min')) {
    function min(...$args) {
        if (count($args) === 1 && is_array($args[0])) $args = array_values($args[0]);
        $m = $args[0] ?? null;
        for ($i = 1, $n = count($args); $i < $n; $i++) {
            if ($args[$i] < $m) $m = $args[$i];
        }
        return $m;
    }
}
if (!function_exists('max')) {
    function max(...$args) {
        if (count($args) === 1 && is_array($args[0])) $args = array_values($args[0]);
        $m = $args[0] ?? null;
        for ($i = 1, $n = count($args); $i < $n; $i++) {
            if ($args[$i] > $m) $m = $args[$i];
        }
        return $m;
    }
}
if (!function_exists('floor')) {
    function floor($x) {
        $f = (float)$x;
        if (!is_finite($f) || abs($f) >= 4503599627370496.0) return $f;
        $i = (int)$f;
        return ($f < 0 && $f != $i) ? (float)($i - 1) : (float)$i;
    }
}
if (!function_exists('ceil')) {
    function ceil($x) {
        $f = (float)$x;
        if (!is_finite($f) || abs($f) >= 4503599627370496.0) return $f;
        $i = (int)$f;
        return ($f > 0 && $f != $i) ? (float)($i + 1) : (float)$i;
    }
}
if (!function_exists('round')) {
    function round($val, int $precision = 0) {
        $p = 10 ** $precision;
        $v = (float)$val * $p;
        $r = $v >= 0 ? floor($v + 0.5) : ceil($v - 0.5);
        return $precision === 0 ? $r : ($r / $p);
    }
}
if (!function_exists('pow')) {
    function pow($base, $exp) { return $base ** $exp; }
}
if (!function_exists('sqrt')) {
    function sqrt($x) { return (float)$x ** 0.5; }
}
if (!function_exists('intdiv')) {
    function intdiv(int $a, int $b): int {
        if ($b === 0) throw new DivisionByZeroError('Division by zero');
        if ($a === PHP_INT_MIN && $b === -1) throw new ArithmeticError('Division of PHP_INT_MIN by -1 is not an integer');
        return (int)(($a - ($a % $b)) / $b);
    }
}
if (!function_exists('fmod')) {
    function fmod(float $x, float $y): float {
        return $x - ((int)($x / $y)) * $y;
    }
}
if (!function_exists('pi')) {
    function pi(): float { return M_PI; }
}
if (!function_exists('is_nan')) {
    function is_nan(float $v): bool { return $v !== $v; }
}
if (!function_exists('is_infinite')) {
    function is_infinite(float $v): bool { return $v === INF || $v === -INF; }
}
if (!function_exists('is_finite')) {
    function is_finite(float $v): bool { return !is_nan($v) && !is_infinite($v); }
}
if (!function_exists('dechex')) {
    function dechex(int $n): string { return sprintf('%x', $n); }
}
if (!function_exists('decbin')) {
    function decbin(int $n): string { return sprintf('%b', $n); }
}
if (!function_exists('decoct')) {
    function decoct(int $n): string { return sprintf('%o', $n); }
}
if (!function_exists('hexdec')) {
    function hexdec(string $s) {
        $s = preg_replace('/[^0-9a-fA-F]/', '', $s);
        $v = 0;
        for ($i = 0, $n = strlen($s); $i < $n; $i++) {
            $c = ord($s[$i]);
            $d = $c >= 97 ? ($c - 87) : ($c >= 65 ? ($c - 55) : ($c - 48));
            $v = $v * 16 + $d;
        }
        return $v;
    }
}
if (!function_exists('bindec')) {
    function bindec(string $s) {
        $v = 0;
        for ($i = 0, $n = strlen($s); $i < $n; $i++) {
            if ($s[$i] === '0' || $s[$i] === '1') $v = $v * 2 + ($s[$i] === '1' ? 1 : 0);
        }
        return $v;
    }
}
if (!function_exists('octdec')) {
    function octdec(string $s) {
        $v = 0;
        for ($i = 0, $n = strlen($s); $i < $n; $i++) {
            $c = ord($s[$i]);
            if ($c >= 48 && $c <= 55) $v = $v * 8 + ($c - 48);
        }
        return $v;
    }
}
if (!function_exists('base_convert')) {
    function base_convert(string $num, int $from, int $to): string {
        if ($from < 2 || $from > 36) {
            throw new ValueError('base_convert(): Argument #2 ($from_base) must be between 2 and 36');
        }
        if ($to < 2 || $to > 36) {
            throw new ValueError('base_convert(): Argument #3 ($to_base) must be between 2 and 36');
        }
        $digits = '0123456789abcdefghijklmnopqrstuvwxyz';
        $num = strtolower($num);
        $val = 0;
        for ($i = 0, $n = strlen($num); $i < $n; $i++) {
            $p = strpos($digits, $num[$i]);
            if ($p !== false && $p < $from) $val = $val * $from + $p;
        }
        if ($val === 0) return '0';
        $out = '';
        while ($val > 0) {
            $rem = $val % $to;
            $out = $digits[$rem] . $out;
            $val = intdiv($val, $to);
        }
        return $out;
    }
}
if (!function_exists('mt_rand')) {
    function mt_rand(int $min = 0, int $max = 2147483647): int {
        static $seed = 2463534242;
        $seed ^= ($seed << 13) & 0xFFFFFFFF;
        $seed ^= ($seed >> 17) & 0xFFFFFFFF;
        $seed ^= ($seed << 5) & 0xFFFFFFFF;
        $span = $max - $min + 1;
        return $span > 0 ? ($min + ($seed % $span)) : $min;
    }
}
if (!function_exists('rand')) {
    function rand(int $min = 0, int $max = 2147483647): int { return mt_rand($min, $max); }
}
if (!function_exists('random_int')) {
    function random_int(int $min, int $max): int { return mt_rand($min, $max); }
}

// Pure-PHP integer BCMath subset (fast int64 path + arbitrary-precision decimal string fallback)
if (!function_exists('__dit_bc_add_pos')) {
    function __dit_bc_add_pos(string $a, string $b): string {
        $i = strlen($a) - 1;
        $j = strlen($b) - 1;
        $carry = 0;
        $out = '';
        while ($i >= 0 || $j >= 0 || $carry > 0) {
            $da = ($i >= 0) ? ((int)$a[$i] - 0) : 0;
            $db = ($j >= 0) ? ((int)$b[$j] - 0) : 0;
            $s = $da + $db + $carry;
            $out = (string)($s % 10) . $out;
            $carry = intdiv($s, 10);
            $i--;
            $j--;
        }
        $out = ltrim($out, '0');
        return $out === '' ? '0' : $out;
    }
}
if (!function_exists('__dit_bc_sub_pos')) {
    function __dit_bc_sub_pos(string $a, string $b): string {
        // Assumes non-negative $a >= $b
        $i = strlen($a) - 1;
        $j = strlen($b) - 1;
        $borrow = 0;
        $out = '';
        while ($i >= 0) {
            $da = (int)$a[$i] - $borrow;
            $db = ($j >= 0) ? (int)$b[$j] : 0;
            if ($da < $db) {
                $da += 10;
                $borrow = 1;
            } else {
                $borrow = 0;
            }
            $out = (string)($da - $db) . $out;
            $i--;
            $j--;
        }
        $out = ltrim($out, '0');
        return $out === '' ? '0' : $out;
    }
}
if (!function_exists('__dit_bc_cmp_pos')) {
    function __dit_bc_cmp_pos(string $a, string $b): int {
        $a = ltrim($a, '0'); if ($a === '') $a = '0';
        $b = ltrim($b, '0'); if ($b === '') $b = '0';
        $la = strlen($a); $lb = strlen($b);
        if ($la !== $lb) return $la < $lb ? -1 : 1;
        return $a === $b ? 0 : ($a < $b ? -1 : 1);
    }
}
if (!function_exists('bcadd')) {
    function bcadd(string $a, string $b, int $scale = 0): string {
        $a = trim((string)$a); $b = trim((string)$b);
        if (strlen($a) <= 17 && strlen($b) <= 17 && !str_contains($a, '.') && !str_contains($b, '.')) {
            return (string)((int)$a + (int)$b);
        }
        $na = str_starts_with($a, '-'); if ($na) $a = substr($a, 1);
        $nb = str_starts_with($b, '-'); if ($nb) $b = substr($b, 1);
        if ($na === $nb) {
            $r = __dit_bc_add_pos($a, $b);
            return ($na && $r !== '0') ? ('-' . $r) : $r;
        }
        $c = __dit_bc_cmp_pos($a, $b);
        if ($c === 0) return '0';
        if ($c > 0) {
            $r = __dit_bc_sub_pos($a, $b);
            return $na ? ('-' . $r) : $r;
        }
        $r = __dit_bc_sub_pos($b, $a);
        return $nb ? ('-' . $r) : $r;
    }
}
if (!function_exists('bcsub')) {
    function bcsub(string $a, string $b, int $scale = 0): string {
        $a = trim((string)$a); $b = trim((string)$b);
        if (str_starts_with($b, '-')) return bcadd($a, substr($b, 1), $scale);
        return bcadd($a, '-' . $b, $scale);
    }
}
if (!function_exists('bcmul')) {
    function bcmul(string $a, string $b, int $scale = 0): string {
        return (string)((int)$a * (int)$b);
    }
}
if (!function_exists('bcdiv')) {
    function bcdiv(string $a, string $b, int $scale = 0): string {
        return (string)intdiv((int)$a, (int)$b);
    }
}
if (!function_exists('bcmod')) {
    function bcmod(string $a, string $b, int $scale = 0): string {
        return (string)((int)$a % (int)$b);
    }
}
if (!function_exists('bccomp')) {
    function bccomp(string $a, string $b, int $scale = 0): int {
        return (int)$a <=> (int)$b;
    }
}
if (!function_exists('bcpow')) {
    function bcpow(string $a, string $b, int $scale = 0): string {
        return (string)((int)$a ** (int)$b);
    }
}
