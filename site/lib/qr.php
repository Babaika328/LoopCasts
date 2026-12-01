<?php
declare(strict_types=1);

// Pure offline ISO/IEC 18004 QR Code encoder (Byte mode, Error Correction Level M)
// for Belgian EPC069-12 SEPA payment QR codes. Zero external dependencies, strict CSP safe.

/**
 * Build an official EPC069-12 SEPA Credit Transfer payload (UTF-8, EC Level M).
 */
function epc_sepa_payload(int $amountCents, string $ogmReference, string $bic = 'KREDBEBB', string $beneficiary = 'LoopCasts BV', string $iban = 'BE68539007547034'): string
{
    $ibanClean = strtoupper((string)preg_replace('/\s+/', '', $iban));
    $eur = 'EUR' . number_format(max(0, $amountCents) / 100, 2, '.', '');
    $lines = [
        'BCD',
        '002',
        '1',
        'SCT',
        $bic,
        $beneficiary,
        $ibanClean,
        $eur,
        '',
        '',
        $ogmReference,
    ];
    return implode("\n", $lines);
}

/**
 * Render a pure-SVG QR code (no inline styles; colored via CSS .epc-qr-svg / .qr-bg / .qr-fg).
 */
function render_qr_svg(string $text, string $ariaLabel = 'SEPA EPC QR code', string $cssClass = 'epc-qr-svg'): string
{
    $matrix = qr_encode_matrix($text);
    $n = count($matrix);
    $quiet = 4;
    $size = $n + ($quiet * 2);

    $paths = [];
    for ($y = 0; $y < $n; $y++) {
        $row = $matrix[$y];
        $x = 0;
        while ($x < $n) {
            if ($row[$x]) {
                $start = $x;
                while ($x < $n && $row[$x]) {
                    $x++;
                }
                $w = $x - $start;
                $px = $start + $quiet;
                $py = $y + $quiet;
                $paths[] = "M{$px},{$py}h{$w}v1h-{$w}z";
            } else {
                $x++;
            }
        }
    }

    $d = implode('', $paths);
    $label = htmlspecialchars($ariaLabel, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $cls = htmlspecialchars($cssClass, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    return '<svg xmlns="http://www.w3.org/2000/svg" class="' . $cls . '" width="148" height="148" viewBox="0 0 ' . $size . ' ' . $size . '" role="img" aria-label="' . $label . '">'
        . '<rect class="qr-bg" x="0" y="0" width="' . $size . '" height="' . $size . '"/>'
        . '<path class="qr-fg" d="' . $d . '"/>'
        . '</svg>';
}

/**
 * Encode UTF-8 bytes into an ISO/IEC 18004 boolean matrix at Error Correction Level M (Versions 1..10).
 *
 * @return array<int, array<int, bool>>
 */
function qr_encode_matrix(string $data): array
{
    // Version table for EC Level M (ISO/IEC 18004 Table 9):
    // [total_data_cw, ec_cw_per_block, g1_blocks, g1_data_cw, g2_blocks, g2_data_cw, alignment_centers]
    $specs = [
        1  => [16,  10, 1, 16, 0, 0,  []],
        2  => [28,  16, 1, 28, 0, 0,  [6, 18]],
        3  => [44,  26, 1, 44, 0, 0,  [6, 22]],
        4  => [64,  18, 2, 32, 0, 0,  [6, 26]],
        5  => [86,  24, 2, 43, 0, 0,  [6, 30]],
        6  => [108, 16, 4, 27, 0, 0,  [6, 34]],
        7  => [124, 18, 4, 31, 0, 0,  [6, 22, 38]],
        8  => [154, 22, 2, 38, 2, 39, [6, 24, 42]],
        9  => [182, 22, 3, 36, 2, 37, [6, 26, 46]],
        10 => [216, 26, 4, 43, 1, 44, [6, 28, 50]],
    ];

    $len = strlen($data);
    $version = 0;
    foreach ($specs as $v => $sp) {
        $charCountBits = $v <= 9 ? 8 : 16;
        $headerBits = 4 + $charCountBits;
        if (($headerBits + $len * 8) <= ($sp[0] * 8)) {
            $version = $v;
            break;
        }
    }
    if ($version === 0) {
        $version = 10;
        $data = substr($data, 0, 213);
        $len = strlen($data);
    }

    [$totalDataCw, $ecCwPerBlock, $g1Blocks, $g1DataCw, $g2Blocks, $g2DataCw, $alignCenters] = $specs[$version];
    $charCountBits = $version <= 9 ? 8 : 16;

    // 1. Build bit stream: Mode (0100 = Byte) + Char Count + Data bytes + Terminator + Pad bytes
    $bits = [];
    qr_append_bits($bits, 0b0100, 4);
    qr_append_bits($bits, $len, $charCountBits);
    for ($i = 0; $i < $len; $i++) {
        qr_append_bits($bits, ord($data[$i]), 8);
    }
    $capacityBits = $totalDataCw * 8;
    $term = min(4, $capacityBits - count($bits));
    for ($i = 0; $i < $term; $i++) {
        $bits[] = 0;
    }
    while ((count($bits) % 8) !== 0) {
        $bits[] = 0;
    }
    $codewords = [];
    for ($i = 0; $i < count($bits); $i += 8) {
        $byte = 0;
        for ($b = 0; $b < 8; $b++) {
            $byte = ($byte << 1) | $bits[$i + $b];
        }
        $codewords[] = $byte;
    }
    $padBytes = [0xEC, 0x11];
    $padIdx = 0;
    while (count($codewords) < $totalDataCw) {
        $codewords[] = $padBytes[$padIdx];
        $padIdx ^= 1;
    }

    // 2. Split into RS blocks & compute Reed-Solomon EC codewords
    $dataBlocks = [];
    $ecBlocks = [];
    $offset = 0;
    for ($b = 0; $b < $g1Blocks; $b++) {
        $blk = array_slice($codewords, $offset, $g1DataCw);
        $offset += $g1DataCw;
        $dataBlocks[] = $blk;
        $ecBlocks[] = qr_rs_remainder($blk, $ecCwPerBlock);
    }
    for ($b = 0; $b < $g2Blocks; $b++) {
        $blk = array_slice($codewords, $offset, $g2DataCw);
        $offset += $g2DataCw;
        $dataBlocks[] = $blk;
        $ecBlocks[] = qr_rs_remainder($blk, $ecCwPerBlock);
    }

    // 3. Interleave data codewords, then EC codewords
    $interleaved = [];
    $maxDataLen = max($g1DataCw, $g2DataCw);
    for ($i = 0; $i < $maxDataLen; $i++) {
        foreach ($dataBlocks as $blk) {
            if ($i < count($blk)) {
                $interleaved[] = $blk[$i];
            }
        }
    }
    for ($i = 0; $i < $ecCwPerBlock; $i++) {
        foreach ($ecBlocks as $ec) {
            $interleaved[] = $ec[$i];
        }
    }

    // 4. Construct module grid and function patterns
    $size = $version * 4 + 17;
    $modules = array_fill(0, $size, array_fill(0, $size, false));
    $isFunc = array_fill(0, $size, array_fill(0, $size, false));

    // Timing patterns
    for ($i = 0; $i < $size; $i++) {
        $dark = ($i % 2) === 0;
        qr_set_func($modules, $isFunc, 6, $i, $dark);
        qr_set_func($modules, $isFunc, $i, 6, $dark);
    }

    // Finder patterns (3 corners) + separators
    qr_draw_finder($modules, $isFunc, 3, 3);
    qr_draw_finder($modules, $isFunc, $size - 4, 3);
    qr_draw_finder($modules, $isFunc, 3, $size - 4);

    // Alignment patterns
    $acCount = count($alignCenters);
    for ($i = 0; $i < $acCount; $i++) {
        for ($j = 0; $j < $acCount; $j++) {
            if (($i === 0 && $j === 0) || ($i === 0 && $j === $acCount - 1) || ($i === $acCount - 1 && $j === 0)) {
                continue;
            }
            qr_draw_alignment($modules, $isFunc, $alignCenters[$i], $alignCenters[$j]);
        }
    }

    // Reserve format info areas & dark module
    qr_draw_format_bits($modules, $isFunc, 0);
    if ($version >= 7) {
        qr_draw_version_bits($modules, $isFunc, $version);
    }

    // 5. Place data + EC bits in standard upward/downward zigzag
    $bitIndex = 0;
    $totalBits = count($interleaved) * 8;
    for ($right = $size - 1; $right >= 1; $right -= 2) {
        if ($right === 6) {
            $right = 5;
        }
        $upward = ((($right + 1) & 2) === 0);
        for ($vert = 0; $vert < $size; $vert++) {
            $y = $upward ? ($size - 1 - $vert) : $vert;
            for ($j = 0; $j < 2; $j++) {
                $x = $right - $j;
                if (!$isFunc[$y][$x]) {
                    $bit = false;
                    if ($bitIndex < $totalBits) {
                        $cw = $interleaved[$bitIndex >> 3];
                        $bit = (($cw >> (7 - ($bitIndex & 7))) & 1) === 1;
                    }
                    $modules[$y][$x] = $bit;
                    $bitIndex++;
                }
            }
        }
    }

    // 6. Pick optimal mask (0..7) by lowest ISO 18004 penalty score
    $bestMask = 0;
    $bestPenalty = PHP_INT_MAX;
    $bestGrid = $modules;
    for ($mask = 0; $mask < 8; $mask++) {
        $cand = $modules;
        qr_apply_mask($cand, $isFunc, $mask);
        qr_draw_format_bits($cand, $isFunc, $mask);
        $pen = qr_penalty_score($cand);
        if ($pen < $bestPenalty) {
            $bestPenalty = $pen;
            $bestMask = $mask;
            $bestGrid = $cand;
        }
    }
    unset($bestMask);
    return $bestGrid;
}

function qr_append_bits(array &$bits, int $val, int $len): void
{
    for ($i = $len - 1; $i >= 0; $i--) {
        $bits[] = ($val >> $i) & 1;
    }
}

function qr_gf_mul(int $a, int $b): int
{
    $res = 0;
    for ($i = 0; $i < 8; $i++) {
        if (($b & 1) !== 0) {
            $res ^= $a;
        }
        $hi = $a & 0x80;
        $a = ($a << 1) & 0xFF;
        if ($hi !== 0) {
            $a ^= 0x1D;
        }
        $b >>= 1;
    }
    return $res;
}

function qr_rs_remainder(array $data, int $degree): array
{
    // Generator polynomial: prod_{i=0..degree-1} (x - alpha^i), leading 1 implicit
    $gen = array_fill(0, $degree, 0);
    $gen[$degree - 1] = 1;
    $root = 1;
    for ($i = 0; $i < $degree; $i++) {
        for ($j = 0; $j < $degree; $j++) {
            $gen[$j] = qr_gf_mul($gen[$j], $root);
            if ($j + 1 < $degree) {
                $gen[$j] ^= $gen[$j + 1];
            }
        }
        $root = qr_gf_mul($root, 2);
    }

    $rem = array_fill(0, $degree, 0);
    foreach ($data as $byte) {
        $factor = $byte ^ $rem[0];
        array_shift($rem);
        $rem[] = 0;
        for ($j = 0; $j < $degree; $j++) {
            $rem[$j] ^= qr_gf_mul($gen[$j], $factor);
        }
    }
    return $rem;
}

function qr_set_func(array &$m, array &$f, int $x, int $y, bool $dark): void
{
    $m[$y][$x] = $dark;
    $f[$y][$x] = true;
}

function qr_draw_finder(array &$m, array &$f, int $cx, int $cy): void
{
    $size = count($m);
    for ($dy = -4; $dy <= 4; $dy++) {
        for ($dx = -4; $dx <= 4; $dx++) {
            $x = $cx + $dx;
            $y = $cy + $dy;
            if ($x >= 0 && $x < $size && $y >= 0 && $y < $size) {
                $dist = max(abs($dx), abs($dy));
                qr_set_func($m, $f, $x, $y, $dist !== 2 && $dist !== 4);
            }
        }
    }
}

function qr_draw_alignment(array &$m, array &$f, int $cx, int $cy): void
{
    for ($dy = -2; $dy <= 2; $dy++) {
        for ($dx = -2; $dx <= 2; $dx++) {
            $dist = max(abs($dx), abs($dy));
            qr_set_func($m, $f, $cx + $dx, $cy + $dy, $dist !== 1);
        }
    }
}

function qr_draw_format_bits(array &$m, array &$f, int $mask): void
{
    // Format bits for EC Level M = 0b00, mask = 0..7
    $data = (0b00 << 3) | $mask;
    $rem = $data;
    for ($i = 0; $i < 10; $i++) {
        $rem = ($rem << 1) ^ ((($rem >> 9) & 1) * 0x537);
    }
    $bits = (($data << 10) | $rem) ^ 0x5412;

    $size = count($m);
    // Top-left copy
    for ($i = 0; $i <= 5; $i++) {
        qr_set_func($m, $f, 8, $i, (($bits >> $i) & 1) === 1);
    }
    qr_set_func($m, $f, 8, 7, (($bits >> 6) & 1) === 1);
    qr_set_func($m, $f, 8, 8, (($bits >> 7) & 1) === 1);
    qr_set_func($m, $f, 7, 8, (($bits >> 8) & 1) === 1);
    for ($i = 9; $i < 15; $i++) {
        qr_set_func($m, $f, 14 - $i, 8, (($bits >> $i) & 1) === 1);
    }

    // Bottom-left & top-right copy
    for ($i = 0; $i < 8; $i++) {
        qr_set_func($m, $f, $size - 1 - $i, 8, (($bits >> $i) & 1) === 1);
    }
    for ($i = 8; $i < 15; $i++) {
        qr_set_func($m, $f, 8, $size - 15 + $i, (($bits >> $i) & 1) === 1);
    }
    // Always-dark module
    qr_set_func($m, $f, 8, $size - 8, true);
}

function qr_draw_version_bits(array &$m, array &$f, int $version): void
{
    $rem = $version;
    for ($i = 0; $i < 12; $i++) {
        $rem = ($rem << 1) ^ ((($rem >> 11) & 1) * 0x1F25);
    }
    $bits = ($version << 12) | $rem;
    $size = count($m);
    for ($i = 0; $i < 18; $i++) {
        $dark = (($bits >> $i) & 1) === 1;
        $a = $size - 11 + ($i % 3);
        $b = intdiv($i, 3);
        qr_set_func($m, $f, $a, $b, $dark);
        qr_set_func($m, $f, $b, $a, $dark);
    }
}

function qr_apply_mask(array &$m, array $f, int $mask): void
{
    $size = count($m);
    for ($y = 0; $y < $size; $y++) {
        for ($x = 0; $x < $size; $x++) {
            if ($f[$y][$x]) {
                continue;
            }
            $invert = match ($mask) {
                0 => (($x + $y) % 2) === 0,
                1 => ($y % 2) === 0,
                2 => ($x % 3) === 0,
                3 => (($x + $y) % 3) === 0,
                4 => ((intdiv($x, 3) + intdiv($y, 2)) % 2) === 0,
                5 => (($x * $y) % 2) + (($x * $y) % 3) === 0,
                6 => (((($x * $y) % 2) + (($x * $y) % 3)) % 2) === 0,
                7 => (((($x + $y) % 2) + (($x * $y) % 3)) % 2) === 0,
                default => false,
            };
            if ($invert) {
                $m[$y][$x] = !$m[$y][$x];
            }
        }
    }
}

function qr_penalty_score(array $m): int
{
    $n = count($m);
    $pen = 0;

    // Rule 1: runs of 5+ same color in rows and columns
    for ($y = 0; $y < $n; $y++) {
        $runColor = $m[$y][0];
        $runLen = 1;
        for ($x = 1; $x < $n; $x++) {
            if ($m[$y][$x] === $runColor) {
                $runLen++;
            } else {
                if ($runLen >= 5) {
                    $pen += 3 + ($runLen - 5);
                }
                $runColor = $m[$y][$x];
                $runLen = 1;
            }
        }
        if ($runLen >= 5) {
            $pen += 3 + ($runLen - 5);
        }
    }
    for ($x = 0; $x < $n; $x++) {
        $runColor = $m[0][$x];
        $runLen = 1;
        for ($y = 1; $y < $n; $y++) {
            if ($m[$y][$x] === $runColor) {
                $runLen++;
            } else {
                if ($runLen >= 5) {
                    $pen += 3 + ($runLen - 5);
                }
                $runColor = $m[$y][$x];
                $runLen = 1;
            }
        }
        if ($runLen >= 5) {
            $pen += 3 + ($runLen - 5);
        }
    }

    // Rule 2: 2x2 blocks of same color
    for ($y = 0; $y < $n - 1; $y++) {
        for ($x = 0; $x < $n - 1; $x++) {
            $c = $m[$y][$x];
            if ($c === $m[$y][$x + 1] && $c === $m[$y + 1][$x] && $c === $m[$y + 1][$x + 1]) {
                $pen += 3;
            }
        }
    }

    // Rule 4: balance of dark modules
    $dark = 0;
    for ($y = 0; $y < $n; $y++) {
        for ($x = 0; $x < $n; $x++) {
            if ($m[$y][$x]) {
                $dark++;
            }
        }
    }
    $k = (int)floor(abs(($dark * 100 / ($n * $n)) - 50) / 5);
    $pen += $k * 10;

    return $pen;
}
