<?php
// DIT PHP 标准库 [lib_builtin]：哈希别名、二进制编码、路径、ctype 与调试工具

if (!function_exists('md5')) {
    function md5(string $s, bool $binary = false): string { return hash('md5', $s, $binary); }
}
if (!function_exists('sha1')) {
    function sha1(string $s, bool $binary = false): string { return hash('sha1', $s, $binary); }
}
if (!function_exists('hash_equals')) {
    function hash_equals(string $known, string $user): bool {
        $kl = strlen($known);
        if ($kl !== strlen($user)) return false;
        $diff = 0;
        for ($i = 0; $i < $kl; $i++) $diff |= ord($known[$i]) ^ ord($user[$i]);
        return $diff === 0;
    }
}
if (!function_exists('bin2hex')) {
    function bin2hex(string $s): string {
        $out = '';
        for ($i = 0, $n = strlen($s); $i < $n; $i++) $out .= sprintf('%02x', ord($s[$i]));
        return $out;
    }
}
if (!function_exists('hex2bin')) {
    function hex2bin(string $s) {
        $n = strlen($s);
        if (($n & 1) !== 0) return false;
        if ($n > 0 && !ctype_xdigit($s)) return false;
        $out = '';
        for ($i = 0; $i < $n; $i += 2) $out .= chr((int)hexdec(substr($s, $i, 2)));
        return $out;
    }
}
if (!function_exists('pathinfo')) {
    function pathinfo(string $path, int $flags = 15) {
        $dir = dirname($path);
        $base = basename($path);
        $dot = strrpos($base, '.');
        $ext = ($dot !== false && $dot > 0) ? substr($base, $dot + 1) : '';
        $fname = ($dot !== false && $dot > 0) ? substr($base, 0, $dot) : $base;
        if ($flags === PATHINFO_DIRNAME) return $dir;
        if ($flags === PATHINFO_BASENAME) return $base;
        if ($flags === PATHINFO_EXTENSION) return $ext;
        if ($flags === PATHINFO_FILENAME) return $fname;
        $res = ['dirname' => $dir, 'basename' => $base];
        if ($ext !== '') $res['extension'] = $ext;
        $res['filename'] = $fname;
        return $res;
    }
}
if (!function_exists('ctype_digit')) {
    function ctype_digit($s): bool { return is_string($s) && $s !== '' && preg_match('/^[0-9]+$/', $s) === 1; }
}
if (!function_exists('ctype_alpha')) {
    function ctype_alpha($s): bool { return is_string($s) && $s !== '' && preg_match('/^[a-zA-Z]+$/', $s) === 1; }
}
if (!function_exists('ctype_alnum')) {
    function ctype_alnum($s): bool { return is_string($s) && $s !== '' && preg_match('/^[a-zA-Z0-9]+$/', $s) === 1; }
}
if (!function_exists('ctype_xdigit')) {
    function ctype_xdigit($s): bool { return is_string($s) && $s !== '' && preg_match('/^[0-9a-fA-F]+$/', $s) === 1; }
}
if (!function_exists('ctype_space')) {
    function ctype_space($s): bool { return is_string($s) && $s !== '' && preg_match('/^[\s]+$/', $s) === 1; }
}
if (!function_exists('ctype_lower')) {
    function ctype_lower($s): bool { return is_string($s) && $s !== '' && preg_match('/^[a-z]+$/', $s) === 1; }
}
if (!function_exists('ctype_upper')) {
    function ctype_upper($s): bool { return is_string($s) && $s !== '' && preg_match('/^[A-Z]+$/', $s) === 1; }
}
if (!function_exists('print_r')) {
    function print_r($val, bool $return = false) {
        $s = json_encode($val, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        if ($return) return $s;
        echo $s;
        return true;
    }
}
if (!function_exists('var_export')) {
    function var_export($val, bool $return = false) {
        $s = is_string($val) ? ("'" . addslashes($val) . "'") : json_encode($val, JSON_UNESCAPED_SLASHES);
        if ($return) return $s;
        echo $s;
        return null;
    }
}
if (!function_exists('str_getcsv')) {
    function str_getcsv(string $s, string $sep = ',', string $enc = '"'): array {
        $out = []; $cur = ''; $in_q = false; $n = strlen($s);
        for ($i = 0; $i < $n; $i++) {
            $c = $s[$i];
            if ($in_q) {
                if ($c === $enc) {
                    if ($i + 1 < $n && $s[$i + 1] === $enc) { $cur .= $enc; $i++; }
                    else { $in_q = false; }
                } else { $cur .= $c; }
            } else {
                if ($c === $enc) { $in_q = true; }
                elseif ($c === $sep) { $out[] = $cur; $cur = ''; }
                else { $cur .= $c; }
            }
        }
        $out[] = $cur;
        return $out;
    }
}
if (!function_exists('uniqid')) {
    function uniqid(string $prefix = '', bool $more_entropy = false): string {
        $u = sprintf('%08x%05x', time(), mt_rand(0, 0xFFFFF));
        return $prefix . ($more_entropy ? ($u . '.' . sprintf('%08d', mt_rand(0, 99999999))) : $u);
    }
}
if (!function_exists('assert')) {
    function assert($assertion, $desc = null): bool {
        if (!$assertion) {
            throw new Error(is_string($desc) ? $desc : 'Assertion failed');
        }
        return true;
    }
}

// Register default lazy autoloader for lib/php/ext/*.php
spl_autoload_register(function (string $class): void {
    $extDir = dirname(__DIR__) . '/ext/';
    $key = strtolower(ltrim($class, '\\'));
    $map = [
        'datetimeinterface' => 'DateTime.php',
        'datetime'          => 'DateTime.php',
        'datetimeimmutable' => 'DateTime.php',
        'dateinterval'      => 'DateTime.php',
        'datetimezone'      => 'DateTime.php',
        'arrayobject'       => 'SplContainers.php',
        'splstack'          => 'SplContainers.php',
        'splqueue'          => 'SplContainers.php',
    ];
    if (isset($map[$key]) && file_exists($extDir . $map[$key])) {
        require_once $extDir . $map[$key];
    }
});
