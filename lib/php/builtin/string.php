<?php
// DIT PHP 标准库 [lib_builtin]：高频字符串、HTML、URL 与 UTF-8 mb_* 子集

if (!function_exists('explode')) {
    function explode(string $sep, string $str, int $limit = PHP_INT_MAX): array {
        if ($sep === '') throw new ValueError('explode(): Argument #1 ($separator) cannot be empty');
        $out = [];
        $slen = strlen($sep);
        $len = strlen($str);
        $pos = 0;
        if ($limit === 0) $limit = 1;
        while ($pos <= $len) {
            if ($limit > 0 && count($out) + 1 >= $limit) {
                $out[] = substr($str, $pos);
                return $out;
            }
            $idx = strpos($str, $sep, $pos);
            if ($idx === false) {
                $out[] = substr($str, $pos);
                break;
            }
            $out[] = substr($str, $pos, $idx - $pos);
            $pos = $idx + $slen;
        }
        if ($limit < 0) {
            $keep = count($out) + $limit;
            return $keep > 0 ? array_slice($out, 0, $keep) : [];
        }
        return $out;
    }
}

if (!function_exists('implode')) {
    function implode($sep, $arr = null): string {
        if ($arr === null && is_array($sep)) { $arr = $sep; $sep = ''; }
        $s = (string)$sep;
        $out = '';
        $first = true;
        foreach ($arr as $v) {
            if (!$first) $out .= $s;
            $first = false;
            $out .= (string)$v;
        }
        return $out;
    }
}
if (!function_exists('join')) {
    function join($sep, $arr = null): string { return implode($sep, $arr); }
}

if (!function_exists('ltrim')) {
    function ltrim(string $s, string $chars = " \n\r\t\v\x00"): string {
        $i = 0; $n = strlen($s);
        while ($i < $n && strpos($chars, $s[$i]) !== false) $i++;
        return $i === 0 ? $s : substr($s, $i);
    }
}
if (!function_exists('rtrim')) {
    function rtrim(string $s, string $chars = " \n\r\t\v\x00"): string {
        $n = strlen($s);
        while ($n > 0 && strpos($chars, $s[$n - 1]) !== false) $n--;
        return $n === strlen($s) ? $s : substr($s, 0, $n);
    }
}
if (!function_exists('chop')) {
    function chop(string $s, string $chars = " \n\r\t\v\x00"): string { return rtrim($s, $chars); }
}
if (!function_exists('trim')) {
    function trim(string $s, string $chars = " \n\r\t\v\x00"): string {
        return rtrim(ltrim($s, $chars), $chars);
    }
}

if (!function_exists('str_starts_with')) {
    function str_starts_with(string $h, string $n): bool {
        $nl = strlen($n);
        return $nl === 0 || substr($h, 0, $nl) === $n;
    }
}
if (!function_exists('str_ends_with')) {
    function str_ends_with(string $h, string $n): bool {
        $nl = strlen($n);
        if ($nl === 0) return true;
        return strlen($h) >= $nl && substr($h, -$nl) === $n;
    }
}
if (!function_exists('str_contains')) {
    function str_contains(string $h, string $n): bool {
        return $n === '' || strpos($h, $n) !== false;
    }
}

if (!function_exists('strtolower')) {
    function strtolower(string $s): string {
        $out = '';
        for ($i = 0, $n = strlen($s); $i < $n; $i++) {
            $c = ord($s[$i]);
            $out .= ($c >= 65 && $c <= 90) ? chr($c + 32) : $s[$i];
        }
        return $out;
    }
}
if (!function_exists('strtoupper')) {
    function strtoupper(string $s): string {
        $out = '';
        for ($i = 0, $n = strlen($s); $i < $n; $i++) {
            $c = ord($s[$i]);
            $out .= ($c >= 97 && $c <= 122) ? chr($c - 32) : $s[$i];
        }
        return $out;
    }
}
if (!function_exists('ucfirst')) {
    function ucfirst(string $s): string {
        return $s === '' ? '' : strtoupper($s[0]) . substr($s, 1);
    }
}
if (!function_exists('lcfirst')) {
    function lcfirst(string $s): string {
        return $s === '' ? '' : strtolower($s[0]) . substr($s, 1);
    }
}
if (!function_exists('ucwords')) {
    function ucwords(string $s, string $delims = " \t\r\n\f\v"): string {
        $out = ''; $cap = true;
        for ($i = 0, $n = strlen($s); $i < $n; $i++) {
            $ch = $s[$i];
            if (strpos($delims, $ch) !== false) { $out .= $ch; $cap = true; }
            else { $out .= $cap ? strtoupper($ch) : $ch; $cap = false; }
        }
        return $out;
    }
}

if (!function_exists('str_repeat')) {
    function str_repeat(string $s, int $times): string {
        if ($times <= 0 || $s === '') return '';
        $out = '';
        while ($times > 0) {
            if ($times & 1) $out .= $s;
            $times >>= 1;
            if ($times > 0) $s .= $s;
        }
        return $out;
    }
}
if (!function_exists('str_pad')) {
    function str_pad(string $s, int $len, string $pad = ' ', int $type = STR_PAD_RIGHT): string {
        $need = $len - strlen($s);
        if ($need <= 0 || $pad === '') return $s;
        $full = substr(str_repeat($pad, (int)ceil($need / strlen($pad))), 0, $need);
        if ($type === STR_PAD_LEFT) return $full . $s;
        if ($type === STR_PAD_BOTH) {
            $left = intdiv($need, 2);
            return substr($full, 0, $left) . $s . substr($full, $left);
        }
        return $s . $full;
    }
}
if (!function_exists('str_split')) {
    function str_split(string $s, int $len = 1): array {
        if ($len < 1) throw new ValueError('str_split(): length must be > 0');
        $n = strlen($s);
        if ($n === 0) return [];
        $out = [];
        for ($i = 0; $i < $n; $i += $len) $out[] = substr($s, $i, $len);
        return $out;
    }
}
if (!function_exists('strrev')) {
    function strrev(string $s): string {
        $out = '';
        for ($i = strlen($s) - 1; $i >= 0; $i--) $out .= $s[$i];
        return $out;
    }
}
if (!function_exists('stripos')) {
    function stripos(string $h, string $n, int $off = 0) {
        return strpos(strtolower($h), strtolower($n), $off);
    }
}
if (!function_exists('strrpos')) {
    function strrpos(string $h, string $n, int $off = 0) {
        $hlen = strlen($h); $nlen = strlen($n);
        if ($off < 0) {
            $max = $hlen + $off;
            $min = 0;
        } else {
            $min = $off;
            $max = $hlen - $nlen;
        }
        for ($i = min($max, $hlen - $nlen); $i >= $min; $i--) {
            if (substr($h, $i, $nlen) === $n) return $i;
        }
        return false;
    }
}
if (!function_exists('strripos')) {
    function strripos(string $h, string $n, int $off = 0) {
        return strrpos(strtolower($h), strtolower($n), $off);
    }
}
if (!function_exists('str_ireplace')) {
    function str_ireplace($search, $replace, $subject, &$count = null) {
        $cnt = 0;
        $s_arr = is_array($search) ? array_values($search) : [$search];
        $r_arr = is_array($replace) ? array_values($replace) : null;
        $cur = (string)$subject;
        foreach ($s_arr as $idx => $f) {
            $fs = (string)$f;
            if ($fs === '') continue;
            $rs = $r_arr !== null ? (string)($r_arr[$idx] ?? '') : (string)$replace;
            $cur = preg_replace('/' . preg_quote($fs, '/') . '/i', str_replace(['\\', '$'], ['\\\\', '\\$'], $rs), $cur, -1, $c);
            $cnt += $c;
        }
        $count = $cnt;
        return $cur;
    }
}
if (!function_exists('strtr')) {
    function strtr(string $s, $from, $to = null): string {
        if (is_array($from)) {
            $keys = array_keys($from);
            usort($keys, fn($a, $b) => strlen((string)$b) <=> strlen((string)$a));
            $out = ''; $i = 0; $n = strlen($s);
            while ($i < $n) {
                $hit = false;
                foreach ($keys as $k) {
                    $ks = (string)$k; $kl = strlen($ks);
                    if ($kl > 0 && substr($s, $i, $kl) === $ks) {
                        $out .= (string)$from[$k];
                        $i += $kl; $hit = true; break;
                    }
                }
                if (!$hit) $out .= $s[$i++];
            }
            return $out;
        }
        $fl = strlen((string)$from); $tl = strlen((string)$to);
        $ml = min($fl, $tl);
        $map = [];
        for ($i = 0; $i < $ml; $i++) $map[$from[$i]] = $to[$i];
        $out = '';
        for ($i = 0, $n = strlen($s); $i < $n; $i++) {
            $c = $s[$i];
            $out .= $map[$c] ?? $c;
        }
        return $out;
    }
}
if (!function_exists('substr_count')) {
    function substr_count(string $h, string $n, int $off = 0, ?int $len = null): int {
        if ($n === '') return 0;
        $sub = $len === null ? substr($h, $off) : substr($h, $off, $len);
        $cnt = 0; $p = 0; $nl = strlen($n);
        while (($idx = strpos($sub, $n, $p)) !== false) { $cnt++; $p = $idx + $nl; }
        return $cnt;
    }
}
if (!function_exists('substr_replace')) {
    function substr_replace(string $s, string $rep, int $start, ?int $len = null): string {
        $n = strlen($s);
        if ($start < 0) $start = max(0, $n + $start);
        if ($start > $n) $start = $n;
        $end = $len === null ? $n : ($len < 0 ? max($start, $n + $len) : min($n, $start + $len));
        return substr($s, 0, $start) . $rep . substr($s, $end);
    }
}
if (!function_exists('strstr')) {
    function strstr(string $h, string $n, bool $before = false) {
        $p = strpos($h, $n);
        if ($p === false) return false;
        return $before ? substr($h, 0, $p) : substr($h, $p);
    }
}
if (!function_exists('strchr')) {
    function strchr(string $h, string $n, bool $before = false) { return strstr($h, $n, $before); }
}
if (!function_exists('stristr')) {
    function stristr(string $h, string $n, bool $before = false) {
        $p = stripos($h, $n);
        if ($p === false) return false;
        return $before ? substr($h, 0, $p) : substr($h, $p);
    }
}
if (!function_exists('strspn')) {
    function strspn(string $s, string $mask, int $off = 0, ?int $len = null): int {
        $sub = $len === null ? substr($s, $off) : substr($s, $off, $len);
        $i = 0; $n = strlen($sub);
        while ($i < $n && strpos($mask, $sub[$i]) !== false) $i++;
        return $i;
    }
}
if (!function_exists('strcspn')) {
    function strcspn(string $s, string $mask, int $off = 0, ?int $len = null): int {
        $sub = $len === null ? substr($s, $off) : substr($s, $off, $len);
        $i = 0; $n = strlen($sub);
        while ($i < $n && strpos($mask, $sub[$i]) === false) $i++;
        return $i;
    }
}
if (!function_exists('strpbrk')) {
    function strpbrk(string $s, string $chars) {
        $p = strcspn($s, $chars);
        return $p < strlen($s) ? substr($s, $p) : false;
    }
}
if (!function_exists('strcmp')) {
    function strcmp(string $a, string $b): int { return $a === $b ? 0 : ($a < $b ? -1 : 1); }
}
if (!function_exists('strcasecmp')) {
    function strcasecmp(string $a, string $b): int { return strcmp(strtolower($a), strtolower($b)); }
}
if (!function_exists('strncmp')) {
    function strncmp(string $a, string $b, int $n): int { return strcmp(substr($a, 0, $n), substr($b, 0, $n)); }
}
if (!function_exists('strncasecmp')) {
    function strncasecmp(string $a, string $b, int $n): int { return strcasecmp(substr($a, 0, $n), substr($b, 0, $n)); }
}

if (!function_exists('htmlspecialchars')) {
    function htmlspecialchars(string $s, int $flags = ENT_QUOTES, string $enc = 'UTF-8', bool $double_encode = true): string {
        if ($double_encode) {
            $s = str_replace('&', '&amp;', $s);
        } else {
            $s = preg_replace('/&(?!(?:#\d+|#x[0-9a-fA-F]+|[a-zA-Z]+);)/', '&amp;', $s);
        }
        $s = str_replace(['<', '>'], ['&lt;', '&gt;'], $s);
        if (($flags & 2) !== 0) $s = str_replace('"', '&quot;', $s);
        if (($flags & 1) !== 0) $s = str_replace("'", '&#039;', $s);
        return $s;
    }
}
if (!function_exists('htmlspecialchars_decode')) {
    function htmlspecialchars_decode(string $s, int $flags = ENT_QUOTES): string {
        $map = ['&lt;' => '<', '&gt;' => '>', '&quot;' => '"', '&#039;' => "'", '&#39;' => "'", '&amp;' => '&'];
        return strtr($s, $map);
    }
}
if (!function_exists('htmlentities')) {
    function htmlentities(string $s, int $flags = ENT_QUOTES, string $enc = 'UTF-8', bool $de = true): string {
        return htmlspecialchars($s, $flags, $enc, $de);
    }
}
if (!function_exists('strip_tags')) {
    function strip_tags(string $s): string { return preg_replace('/<[^>]*>/', '', $s); }
}
if (!function_exists('nl2br')) {
    function nl2br(string $s, bool $xhtml = true): string {
        $br = $xhtml ? "<br />\n" : "<br>\n";
        return str_replace(["\r\n", "\r", "\n"], $br, $s);
    }
}
if (!function_exists('addslashes')) {
    function addslashes(string $s): string {
        return str_replace(['\\', "'", '"', "\0"], ['\\\\', "\\'", '\\"', '\\0'], $s);
    }
}
if (!function_exists('stripslashes')) {
    function stripslashes(string $s): string {
        return str_replace(['\\\\', "\\'", '\\"', '\\0'], ['\\', "'", '"', "\0"], $s);
    }
}

if (!function_exists('rawurlencode')) {
    function rawurlencode(string $s): string {
        $out = '';
        for ($i = 0, $n = strlen($s); $i < $n; $i++) {
            $ch = $s[$i]; $c = ord($ch);
            if (($c>=48&&$c<=57)||($c>=65&&$c<=90)||($c>=97&&$c<=122)||$ch==='-'||$ch==='_'||$ch==='.'||$ch==='~') $out .= $ch;
            else $out .= sprintf('%%%02X', $c);
        }
        return $out;
    }
}
if (!function_exists('urlencode')) {
    function urlencode(string $s): string { return str_replace('%20', '+', rawurlencode($s)); }
}
if (!function_exists('rawurldecode')) {
    function rawurldecode(string $s): string {
        return preg_replace_callback('/%([0-9a-fA-F]{2})/', fn($m) => chr((int)hexdec($m[1])), $s);
    }
}
if (!function_exists('urldecode')) {
    function urldecode(string $s): string { return rawurldecode(str_replace('+', ' ', $s)); }
}
if (!function_exists('http_build_query')) {
    function http_build_query(array $data, string $prefix = '', string $sep = '&'): string {
        $fn = function (array $d, string $pfx, string $sp, int $depth) use (&$fn): string {
            if ($depth > 128) throw new ValueError('http_build_query(): maximum recursion depth exceeded');
            $parts = [];
            foreach ($d as $k => $v) {
                if ($v === null) continue;
                $key = $pfx !== '' ? ($pfx . '[' . $k . ']') : (string)$k;
                if (is_array($v)) {
                    $sub = $fn($v, $key, $sp, $depth + 1);
                    if ($sub !== '') $parts[] = $sub;
                } else {
                    $val = is_bool($v) ? ($v ? '1' : '0') : (string)$v;
                    $parts[] = urlencode($key) . '=' . urlencode($val);
                }
            }
            return implode($sp, $parts);
        };
        return $fn($data, $prefix, $sep, 0);
    }
}
if (!function_exists('parse_str')) {
    function parse_str(string $str, &$result): void {
        $result = [];
        if ($str === '') return;
        foreach (explode('&', $str) as $pair) {
            if ($pair === '') continue;
            $eq = strpos($pair, '=');
            if ($eq === false) { $result[urldecode($pair)] = ''; }
            else { $result[urldecode(substr($pair, 0, $eq))] = urldecode(substr($pair, $eq + 1)); }
        }
    }
}
if (!function_exists('parse_url')) {
    function parse_url(string $url, int $component = -1) {
        $res = [];
        $m = [];
        if (preg_match('/^(?:([a-zA-Z][a-zA-Z0-9+.-]*):)?(?:\/\/(?:([^:@\/?#]*)(?::([^@\/?#]*))?@)?([^:\/?#]*)(?::(\d+))?)?([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/', $url, $m)) {
            if (($m[1] ?? '') !== '') $res['scheme'] = $m[1];
            if (($m[2] ?? '') !== '') $res['user'] = $m[2];
            if (($m[3] ?? '') !== '') $res['pass'] = $m[3];
            if (($m[4] ?? '') !== '') $res['host'] = $m[4];
            if (($m[5] ?? '') !== '') $res['port'] = (int)$m[5];
            if (($m[6] ?? '') !== '') $res['path'] = $m[6];
            if (($m[7] ?? '') !== '') $res['query'] = $m[7];
            if (($m[8] ?? '') !== '') $res['fragment'] = $m[8];
        }
        if ($component === -1) return $res;
        $map = [0=>'scheme',1=>'host',2=>'port',3=>'user',4=>'pass',5=>'path',6=>'query',7=>'fragment'];
        return $res[$map[$component] ?? ''] ?? null;
    }
}
if (!function_exists('number_format')) {
    function number_format(float $num, int $dec = 0, string $dp = '.', string $ts = ','): string {
        $s = sprintf('%.' . $dec . 'f', $num);
        $neg = '';
        if (str_starts_with($s, '-')) { $neg = '-'; $s = substr($s, 1); }
        $dot = strpos($s, '.');
        $intp = $dot === false ? $s : substr($s, 0, $dot);
        $frac = $dot === false ? '' : ($dp . substr($s, $dot + 1));
        if ($ts !== '' && strlen($intp) > 3) {
            $rev = strrev($intp);
            $intp = strrev(implode($ts, str_split($rev, 3)));
        }
        return $neg . $intp . $frac;
    }
}
if (!function_exists('chunk_split')) {
    function chunk_split(string $s, int $len = 76, string $end = "\r\n"): string {
        return implode($end, str_split($s, $len)) . $end;
    }
}
if (!function_exists('mb_strlen')) {
    function mb_strlen(string $s, ?string $enc = null): int {
        if ($enc !== null && strcasecmp($enc, '8bit') === 0) return strlen($s);
        $cnt = 0; $n = strlen($s);
        for ($i = 0; $i < $n; $i++) { if ((ord($s[$i]) & 0xC0) !== 0x80) $cnt++; }
        return $cnt;
    }
}
if (!function_exists('mb_substr')) {
    function mb_substr(string $s, int $start, ?int $len = null, ?string $enc = null): string {
        if ($enc !== null && strcasecmp($enc, '8bit') === 0) return $len === null ? substr($s, $start) : substr($s, $start, $len);
        return $len === null ? substr($s, $start) : substr($s, $start, $len);
    }
}
if (!function_exists('mb_strtolower')) {
    function mb_strtolower(string $s): string { return strtolower($s); }
}
if (!function_exists('mb_strtoupper')) {
    function mb_strtoupper(string $s): string { return strtoupper($s); }
}
if (!function_exists('mb_strpos')) {
    function mb_strpos(string $h, string $n, int $off = 0) { return strpos($h, $n, $off); }
}
if (!function_exists('mb_detect_encoding')) {
    function mb_detect_encoding(string $s, $encodings = null, bool $strict = false): string { return 'UTF-8'; }
}
if (!function_exists('mb_convert_encoding')) {
    function mb_convert_encoding(string $s, string $to, $from = null): string { return $s; }
}
if (!function_exists('mb_str_split')) {
    function mb_str_split(string $s, int $len = 1, ?string $enc = null): array { return str_split($s, $len); }
}
if (!function_exists('mb_ord')) {
    function mb_ord(string $s, ?string $enc = null): int {
        if ($s === '') return 0;
        $b0 = ord($s[0]);
        if ($b0 < 0x80) return $b0;
        if (($b0 & 0xE0) === 0xC0 && strlen($s) >= 2) return (($b0 & 0x1F) << 6) | (ord($s[1]) & 0x3F);
        if (($b0 & 0xF0) === 0xE0 && strlen($s) >= 3) return (($b0 & 0x0F) << 12) | ((ord($s[1]) & 0x3F) << 6) | (ord($s[2]) & 0x3F);
        if (($b0 & 0xF8) === 0xF0 && strlen($s) >= 4) return (($b0 & 0x07) << 18) | ((ord($s[1]) & 0x3F) << 12) | ((ord($s[2]) & 0x3F) << 6) | (ord($s[3]) & 0x3F);
        return $b0;
    }
}
if (!function_exists('mb_chr')) {
    function mb_chr(int $cp, ?string $enc = null): string {
        if ($cp < 0x80) return chr($cp);
        if ($cp < 0x800) return chr(0xC0 | ($cp >> 6)) . chr(0x80 | ($cp & 0x3F));
        if ($cp < 0x10000) return chr(0xE0 | ($cp >> 12)) . chr(0x80 | (($cp >> 6) & 0x3F)) . chr(0x80 | ($cp & 0x3F));
        return chr(0xF0 | ($cp >> 18)) . chr(0x80 | (($cp >> 12) & 0x3F)) . chr(0x80 | (($cp >> 6) & 0x3F)) . chr(0x80 | ($cp & 0x3F));
    }
}
