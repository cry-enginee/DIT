<?php
// PHP 8 + Tier B x64 Loop JIT + lib/php/ 自动去语言前缀映射 + 同 VM 跨语言共享示例
require_once 'ext/DateTime.php';
$sum = 0;
for ($i = 1; $i <= 1000000; $i++) {
    $sum += $i;
}
$dt = new DateTimeImmutable('2026-12-01T08:00:00Z');
$s = dit_shared();
$s['phpSum'] = $sum;
echo 'PHP8_DIST_OK sum=' . $sum . ' date=' . $dt->format('Y-m-d') . "\n";
