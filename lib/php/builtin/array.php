<?php
// DIT PHP 标准库 [lib_builtin]：高阶数组操作与排序封装

if (!function_exists('array_map')) {
    function array_map($cb, array $arr, array ...$more): array {
        $res = [];
        if (count($more) === 0) {
            foreach ($arr as $k => $v) {
                $res[$k] = $cb === null ? $v : $cb($v);
            }
            return $res;
        }
        $lists = [array_values($arr)];
        $max = count($lists[0]);
        foreach ($more as $m) {
            $v = array_values($m);
            $lists[] = $v;
            if (count($v) > $max) $max = count($v);
        }
        for ($i = 0; $i < $max; $i++) {
            $args = [];
            foreach ($lists as $l) $args[] = $l[$i] ?? null;
            $res[] = $cb === null ? $args : call_user_func_array($cb, $args);
        }
        return $res;
    }
}

if (!function_exists('array_filter')) {
    function array_filter(array $arr, $cb = null, int $mode = 0): array {
        $res = [];
        foreach ($arr as $k => $v) {
            if ($cb === null) { $keep = (bool)$v; }
            elseif ($mode === ARRAY_FILTER_USE_KEY) { $keep = (bool)$cb($k); }
            elseif ($mode === ARRAY_FILTER_USE_BOTH) { $keep = (bool)$cb($v, $k); }
            else { $keep = (bool)$cb($v); }
            if ($keep) $res[$k] = $v;
        }
        return $res;
    }
}

if (!function_exists('array_reduce')) {
    function array_reduce(array $arr, $cb, $initial = null) {
        $acc = $initial;
        foreach ($arr as $v) $acc = $cb($acc, $v);
        return $acc;
    }
}

if (!function_exists('array_column')) {
    function array_column(array $arr, $col, $idx_key = null): array {
        $res = [];
        foreach ($arr as $row) {
            $val = $col === null ? $row : (is_array($row) ? ($row[$col] ?? null) : ($row->$col ?? null));
            if ($idx_key !== null) {
                $k = is_array($row) ? ($row[$idx_key] ?? null) : ($row->$idx_key ?? null);
                $res[$k] = $val;
            } else {
                $res[] = $val;
            }
        }
        return $res;
    }
}

if (!function_exists('array_combine')) {
    function array_combine(array $keys, array $vals): array {
        $kv = array_values($keys);
        $vv = array_values($vals);
        if (count($kv) !== count($vv)) throw new ValueError('array_combine(): arrays must have same length');
        $res = [];
        for ($i = 0, $n = count($kv); $i < $n; $i++) $res[$kv[$i]] = $vv[$i];
        return $res;
    }
}

if (!function_exists('array_chunk')) {
    function array_chunk(array $arr, int $size, bool $preserve = false): array {
        if ($size < 1) throw new ValueError('array_chunk(): size must be > 0');
        $res = []; $cur = []; $cnt = 0;
        foreach ($arr as $k => $v) {
            if ($preserve) $cur[$k] = $v; else $cur[] = $v;
            if (++$cnt === $size) { $res[] = $cur; $cur = []; $cnt = 0; }
        }
        if ($cnt > 0) $res[] = $cur;
        return $res;
    }
}

if (!function_exists('in_array')) {
    function in_array($needle, array $haystack, bool $strict = false): bool {
        foreach ($haystack as $v) {
            if ($strict ? ($v === $needle) : ($v == $needle)) return true;
        }
        return false;
    }
}

if (!function_exists('array_search')) {
    function array_search($needle, array $haystack, bool $strict = false) {
        foreach ($haystack as $k => $v) {
            if ($strict ? ($v === $needle) : ($v == $needle)) return $k;
        }
        return false;
    }
}

if (!function_exists('array_unique')) {
    function array_unique(array $arr): array {
        $seen = []; $res = [];
        foreach ($arr as $k => $v) {
            $sk = (string)$v;
            if (!array_key_exists($sk, $seen)) { $seen[$sk] = true; $res[$k] = $v; }
        }
        return $res;
    }
}

if (!function_exists('array_diff')) {
    function array_diff(array $a, array ...$others): array {
        $res = [];
        foreach ($a as $k => $v) {
            $found = false;
            foreach ($others as $o) {
                foreach ($o as $ov) { if ((string)$v === (string)$ov) { $found = true; break 2; } }
            }
            if (!$found) $res[$k] = $v;
        }
        return $res;
    }
}

if (!function_exists('array_diff_key')) {
    function array_diff_key(array $a, array ...$others): array {
        $res = [];
        foreach ($a as $k => $v) {
            $found = false;
            foreach ($others as $o) { if (array_key_exists($k, $o)) { $found = true; break; } }
            if (!$found) $res[$k] = $v;
        }
        return $res;
    }
}

if (!function_exists('array_intersect')) {
    function array_intersect(array $a, array ...$others): array {
        $res = [];
        foreach ($a as $k => $v) {
            $all = true;
            foreach ($others as $o) {
                $hit = false;
                foreach ($o as $ov) { if ((string)$v === (string)$ov) { $hit = true; break; } }
                if (!$hit) { $all = false; break; }
            }
            if ($all) $res[$k] = $v;
        }
        return $res;
    }
}

if (!function_exists('array_intersect_key')) {
    function array_intersect_key(array $a, array ...$others): array {
        $res = [];
        foreach ($a as $k => $v) {
            $all = true;
            foreach ($others as $o) { if (!array_key_exists($k, $o)) { $all = false; break; } }
            if ($all) $res[$k] = $v;
        }
        return $res;
    }
}

if (!function_exists('array_flip')) {
    function array_flip(array $arr): array {
        $res = [];
        foreach ($arr as $k => $v) $res[$v] = $k;
        return $res;
    }
}

if (!function_exists('array_reverse')) {
    function array_reverse(array $arr, bool $preserve = false): array {
        $ks = array_keys($arr); $vs = array_values($arr);
        $res = [];
        for ($i = count($ks) - 1; $i >= 0; $i--) {
            if ($preserve || is_string($ks[$i])) $res[$ks[$i]] = $vs[$i];
            else $res[] = $vs[$i];
        }
        return $res;
    }
}

if (!function_exists('array_pad')) {
    function array_pad(array $arr, int $size, $val): array {
        $n = count($arr);
        $need = abs($size) - $n;
        if ($need <= 0) return $arr;
        $pads = array_fill(0, $need, $val);
        return $size > 0 ? array_merge($arr, $pads) : array_merge($pads, $arr);
    }
}

if (!function_exists('array_fill')) {
    function array_fill(int $start, int $count, $val): array {
        $res = [];
        if ($count <= 0) return $res;
        $res[$start] = $val;
        $k = $start < 0 ? 0 : ($start + 1);
        for ($i = 1; $i < $count; $i++) $res[$k++] = $val;
        return $res;
    }
}

if (!function_exists('array_fill_keys')) {
    function array_fill_keys(array $keys, $val): array {
        $res = [];
        foreach ($keys as $k) $res[$k] = $val;
        return $res;
    }
}

if (!function_exists('array_sum')) {
    function array_sum(array $arr) {
        $s = 0;
        foreach ($arr as $v) $s += $v;
        return $s;
    }
}

if (!function_exists('array_product')) {
    function array_product(array $arr) {
        $p = 1;
        foreach ($arr as $v) $p *= $v;
        return $p;
    }
}

if (!function_exists('array_key_first')) {
    function array_key_first(array $arr) {
        foreach ($arr as $k => $_) return $k;
        return null;
    }
}

if (!function_exists('array_key_last')) {
    function array_key_last(array $arr) {
        $ks = array_keys($arr);
        return count($ks) > 0 ? $ks[count($ks) - 1] : null;
    }
}

if (!function_exists('array_replace')) {
    function array_replace(array $base, array ...$reps): array {
        $res = $base;
        foreach ($reps as $r) {
            foreach ($r as $k => $v) $res[$k] = $v;
        }
        return $res;
    }
}

if (!function_exists('array_replace_recursive')) {
    function array_replace_recursive(array $base, array ...$reps): array {
        $fn = function (array $b, array $rs, int $depth) use (&$fn): array {
            if ($depth > 128) throw new ValueError('array_replace_recursive(): maximum recursion depth exceeded');
            $res = $b;
            foreach ($rs as $r) {
                foreach ($r as $k => $v) {
                    if (isset($res[$k]) && is_array($res[$k]) && is_array($v)) {
                        $res[$k] = $fn($res[$k], [$v], $depth + 1);
                    } else {
                        $res[$k] = $v;
                    }
                }
            }
            return $res;
        };
        return $fn($base, $reps, 0);
    }
}

if (!function_exists('array_merge_recursive')) {
    function array_merge_recursive(array ...$arrays): array {
        $fn = function (array $arrs, int $depth) use (&$fn): array {
            if ($depth > 128) throw new ValueError('array_merge_recursive(): maximum recursion depth exceeded');
            $res = [];
            foreach ($arrs as $a) {
                foreach ($a as $k => $v) {
                    if (is_int($k)) { $res[] = $v; }
                    elseif (isset($res[$k]) && is_array($res[$k]) && is_array($v)) { $res[$k] = $fn([$res[$k], $v], $depth + 1); }
                    elseif (isset($res[$k])) { $res[$k] = is_array($res[$k]) ? array_merge($res[$k], [$v]) : [$res[$k], $v]; }
                    else { $res[$k] = $v; }
                }
            }
            return $res;
        };
        return $fn($arrays, 0);
    }
}

if (!function_exists('array_change_key_case')) {
    function array_change_key_case(array $arr, int $case = CASE_LOWER): array {
        $res = [];
        foreach ($arr as $k => $v) {
            $nk = is_string($k) ? ($case === CASE_UPPER ? strtoupper($k) : strtolower($k)) : $k;
            $res[$nk] = $v;
        }
        return $res;
    }
}

if (!function_exists('array_count_values')) {
    function array_count_values(array $arr): array {
        $res = [];
        foreach ($arr as $v) $res[$v] = ($res[$v] ?? 0) + 1;
        return $res;
    }
}

if (!function_exists('array_walk')) {
    function array_walk(array &$arr, $cb, $arg = null): bool {
        foreach ($arr as $k => &$v) $cb($v, $k, $arg);
        return true;
    }
}

if (!function_exists('range')) {
    function range($start, $end, $step = 1): array {
        $res = [];
        if ($step == 0) {
            throw new ValueError('range(): Argument #3 ($step) cannot be 0');
        }
        if (is_string($start) && is_string($end) && strlen($start) === 1 && strlen($end) === 1 && !is_numeric($start) && !is_numeric($end)) {
            $a = ord($start); $b = ord($end); $st = abs((int)$step);
            if ($st <= 0) {
                throw new ValueError('range(): Argument #3 ($step) must be >= 1 for character ranges');
            }
            if ($a <= $b) { for ($c = $a; $c <= $b; $c += $st) $res[] = chr($c); }
            else { for ($c = $a; $c >= $b; $c -= $st) $res[] = chr($c); }
            return $res;
        }
        $st = abs($step);
        if (!($st > 0)) {
            throw new ValueError('range(): Argument #3 ($step) must be positive');
        }
        if ($start <= $end) { for ($v = $start; $v <= $end; $v += $st) $res[] = $v; }
        else { for ($v = $start; $v >= $end; $v -= $st) $res[] = $v; }
        return $res;
    }
}

if (!function_exists('sort')) {
    function sort(array &$arr, int $flags = SORT_REGULAR): bool {
        return usort($arr, $flags === SORT_STRING ? fn($a, $b) => strcmp((string)$a, (string)$b) : fn($a, $b) => $a <=> $b);
    }
}
if (!function_exists('rsort')) {
    function rsort(array &$arr, int $flags = SORT_REGULAR): bool {
        return usort($arr, fn($a, $b) => $b <=> $a);
    }
}
if (!function_exists('asort')) {
    function asort(array &$arr, int $flags = SORT_REGULAR): bool {
        return uasort($arr, fn($a, $b) => $a <=> $b);
    }
}
if (!function_exists('arsort')) {
    function arsort(array &$arr, int $flags = SORT_REGULAR): bool {
        return uasort($arr, fn($a, $b) => $b <=> $a);
    }
}
if (!function_exists('ksort')) {
    function ksort(array &$arr, int $flags = SORT_REGULAR): bool {
        return uksort($arr, fn($a, $b) => $a <=> $b);
    }
}
if (!function_exists('krsort')) {
    function krsort(array &$arr, int $flags = SORT_REGULAR): bool {
        return uksort($arr, fn($a, $b) => $b <=> $a);
    }
}
