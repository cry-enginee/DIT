<?php
// DIT PHP 标准库 [lib_ext]：按需自动加载的 DateTime / DateTimeImmutable 子集

interface DateTimeInterface {
    public function format(string $format): string;
    public function getTimestamp(): int;
}

class DateTimeZone {
    private string $name;
    public function __construct(string $tz = 'UTC') { $this->name = $tz; }
    public function getName(): string { return $this->name; }
}

class DateInterval {
    public int $y = 0; public int $m = 0; public int $d = 0;
    public int $h = 0; public int $i = 0; public int $s = 0;
    public function __construct(string $spec = 'PT0S') {
        $m = [];
        if (preg_match('/(\d+)D/', $spec, $m)) $this->d = (int)$m[1];
        if (preg_match('/T.*?(\d+)H/', $spec, $m)) $this->h = (int)$m[1];
        if (preg_match('/T.*?(\d+)M/', $spec, $m)) $this->i = (int)$m[1];
        if (preg_match('/T.*?(\d+)S/', $spec, $m)) $this->s = (int)$m[1];
    }
    public function totalSeconds(): int {
        return $this->d * 86400 + $this->h * 3600 + $this->i * 60 + $this->s;
    }
}

class DateTime implements DateTimeInterface {
    protected int $ts;
    protected ?DateTimeZone $tz;
    public function __construct(string $datetime = 'now', ?DateTimeZone $tz = null) {
        $this->tz = $tz ?? new DateTimeZone('UTC');
        if ($datetime === 'now' || $datetime === '') {
            $this->ts = time();
        } elseif (str_starts_with($datetime, '@')) {
            $this->ts = (int)substr($datetime, 1);
        } elseif (preg_match('/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/', $datetime, $m)) {
            $y = (int)$m[1];
            $mo = (int)$m[2];
            $d = (int)$m[3];
            $H = isset($m[4]) ? (int)$m[4] : 0;
            $M = isset($m[5]) ? (int)$m[5] : 0;
            $S = isset($m[6]) ? (int)$m[6] : 0;
            // Civil date to Unix epoch days (Howard Hinnant algorithm)
            $y -= ($mo <= 2) ? 1 : 0;
            $era = intdiv($y >= 0 ? $y : $y - 399, 400);
            $yoe = $y - $era * 400;
            $doy = intdiv(153 * ($mo + ($mo > 2 ? -3 : 9)) + 2, 5) + $d - 1;
            $doe = $yoe * 365 + intdiv($yoe, 4) - intdiv($yoe, 100) + $doy;
            $days = $era * 146097 + $doe - 719468;
            $this->ts = $days * 86400 + $H * 3600 + $M * 60 + $S;
        } else {
            $this->ts = time();
        }
    }
    public function format(string $format): string { return gmdate($format, $this->ts); }
    public function getTimestamp(): int { return $this->ts; }
    public function setTimestamp(int $ts) { $this->ts = $ts; return $this; }
    public function add(DateInterval $iv) { $this->ts += $iv->totalSeconds(); return $this; }
    public function sub(DateInterval $iv) { $this->ts -= $iv->totalSeconds(); return $this; }
}

class DateTimeImmutable extends DateTime {
    public function setTimestamp(int $ts) { $c = clone $this; $c->ts = $ts; return $c; }
    public function add(DateInterval $iv) { $c = clone $this; $c->ts += $iv->totalSeconds(); return $c; }
    public function sub(DateInterval $iv) { $c = clone $this; $c->ts -= $iv->totalSeconds(); return $c; }
}
