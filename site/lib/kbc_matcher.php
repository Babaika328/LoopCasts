<?php
declare(strict_types=1);
require_once __DIR__ . '/invoice.php';

/**
 * Extract and mathematically validate a Belgian Mod-97 OGM/VCS structured reference from free text.
 * Supports +++XXX/XXXX/XXXCC+++ or raw 12-digit formats.
 */
function verify_ogm_reference(string $text): array
{
    $raw12 = '';
    if (preg_match('/\+{0,3}\s*(\d{3})[\s\/\-]?(\d{4})[\s\/\-]?(\d{5})\s*\+{0,3}/', $text, $m)) {
        $raw12 = $m[1] . $m[2] . $m[3];
    }
    if ($raw12 === '') {
        return ['found' => false, 'valid' => false, 'normalized' => '', 'given_check' => '', 'expected_check' => '', 'reason' => 'No Belgian OGM structured reference present'];
    }

    $base10 = substr($raw12, 0, 10);
    $givenCheck = substr($raw12, 10, 2);
    $rem = 0;
    for ($i = 0; $i < 10; $i += 2) {
        $rem = ($rem * 100 + (int)substr($base10, $i, 2)) % 97;
    }
    if ($rem === 0) {
        $rem = 97;
    }
    $expectedCheck = sprintf('%02d', $rem);
    $normalized = sprintf('+++%s/%s/%s%s+++', substr($base10, 0, 3), substr($base10, 3, 4), substr($base10, 7, 3), $givenCheck);
    $valid = ($givenCheck === $expectedCheck);

    return [
        'found'          => true,
        'valid'          => $valid,
        'normalized'     => $normalized,
        'given_check'    => $givenCheck,
        'expected_check' => $expectedCheck,
        'reason'         => $valid
            ? 'Valid Belgian Mod-97 checksum (' . $givenCheck . ')'
            : 'Mod-97 checksum mismatch: got ' . $givenCheck . ', expected ' . $expectedCheck . ' (1-digit typo caught!)',
    ];
}

/**
 * Generate a realistic Friday KBC Bank statement CSV using live invoices from MariaDB,
 * combining: (1) exact OGM match, (2) 1-digit Mod-97 typo, (3) valid OGM with amount mismatch,
 * and (4) legacy unreferenced transfer ("betaling cursus").
 */
function kbc_generate_sample_csv(PDO $pdo): string
{
    $rows = $pdo->query(
        'SELECT i.invoice_number, i.total_cents, o.name, o.company
         FROM invoices i
         JOIN orders o ON o.id = i.order_id
         ORDER BY i.invoice_number DESC
         LIMIT 2'
    )->fetchAll();

    $today = date('d/m/Y');
    $lines = ['date;counterparty;iban;amount_eur;reference'];

    if (!$rows) {
        $ogm = ogm_reference('2026-0001');
        $typo = substr($ogm, 0, -4) . (substr($ogm, -4, 1) === '9' ? '8' : '9') . '+++';
        $lines[] = "{$today};Lotte Janssens;BE45 7340 1122 3344;180,29;{$ogm}";
        $lines[] = "{$today};Pieter Bakker BV;NL91 ABNA 0417 1643 00;149,00;{$typo}";
        $lines[] = "{$today};Anouk Peeters;BE12 0689 0011 2233;180,29;Betaling jaarabonnement bedankt";
        return implode("\n", $lines) . "\n";
    }

    $r1 = $rows[0];
    $ogm1 = ogm_reference((string)$r1['invoice_number']);
    $eur1 = number_format(((int)$r1['total_cents']) / 100, 2, ',', '');
    $party1 = str_replace(';', ',', (string)($r1['company'] ?: $r1['name']));
    $lines[] = "{$today};{$party1};BE45 7340 1122 3344;{$eur1};{$ogm1}";

    // Row 2: deliberate 1-digit Mod-97 typo on the last check digit
    $lastCheckDigit = (int)substr($ogm1, -4, 1);
    $badDigit = ($lastCheckDigit + 1) % 10;
    $typoOgm = substr($ogm1, 0, -4) . $badDigit . '+++';
    $lines[] = "{$today};Vlaams Data Atelier BV;BE72 0019 8877 6655;{$eur1};{$typoOgm}";

    // Row 3: valid OGM but short-paid by EUR 10.00
    $r2 = $rows[1] ?? $r1;
    $ogm2 = ogm_reference((string)$r2['invoice_number']);
    $shortCents = max(100, (int)$r2['total_cents'] - 1000);
    $shortEur = number_format($shortCents / 100, 2, ',', '');
    $party2 = str_replace(';', ',', (string)($r2['company'] ?: $r2['name']));
    $lines[] = "{$today};{$party2};NL91 ABNA 0417 1643 00;{$shortEur};{$ogm2}";

    // Row 4: classic unreferenced KBC transfer (no OGM)
    $lines[] = "{$today};Jan Peeters;BE12 0689 0011 2233;180,29;Betaling cursus LoopCasts bedankt";

    return implode("\n", $lines) . "\n";
}

/**
 * Parse a KBC bank CSV (semicolon or comma delimited) and reconcile against live MariaDB invoices.
 */
function kbc_match_csv(PDO $pdo, string $csvText): array
{
    $csvText = trim(str_replace(["\r\n", "\r"], "\n", $csvText));
    if ($csvText === '') {
        return ['ok' => false, 'error' => 'CSV input is empty.', 'summary' => [], 'rows' => []];
    }

    // Build live lookup of all invoices keyed by normalized OGM reference
    $invByOgm = [];
    $allInv = $pdo->query(
        'SELECT i.invoice_number, i.total_cents, i.issued_on, o.id AS order_id, o.name, o.company, o.email
         FROM invoices i
         JOIN orders o ON o.id = i.order_id'
    )->fetchAll();
    foreach ($allInv as $inv) {
        $ogm = ogm_reference((string)$inv['invoice_number']);
        if ($ogm !== '') {
            $invByOgm[$ogm] = $inv;
        }
    }

    $rawLines = array_values(array_filter(explode("\n", $csvText), static fn (string $l): bool => trim($l) !== ''));
    $first = $rawLines[0] ?? '';
    $delimiter = substr_count($first, ';') >= substr_count($first, ',') ? ';' : ',';

    $startIdx = 0;
    if (preg_match('/(date|datum|counterparty|iban|amount|bedrag|reference|mededeling)/i', $first)) {
        $startIdx = 1;
    }

    $results = [];
    $counts = ['total' => 0, 'matched' => 0, 'checksum_error' => 0, 'amount_mismatch' => 0, 'unmatched_no_ref' => 0, 'unknown_invoice' => 0];

    for ($i = $startIdx; $i < count($rawLines) && count($results) < 50; $i++) {
        $cols = str_getcsv($rawLines[$i], $delimiter);
        if (count($cols) < 3) {
            continue;
        }
        $date = trim((string)($cols[0] ?? ''));
        $party = trim((string)($cols[1] ?? ''));
        $iban = trim((string)($cols[2] ?? ''));
        $amountRaw = trim((string)($cols[3] ?? '0'));
        $refRaw = trim((string)($cols[4] ?? ($cols[count($cols) - 1] ?? '')));

        // Parse EUR amount (supports 180,29 or 180.29 or € 180,29)
        $cleanAmt = (string)preg_replace('/[^0-9,.\-]/', '', $amountRaw);
        if (str_contains($cleanAmt, ',') && !str_contains($cleanAmt, '.')) {
            $cleanAmt = str_replace(',', '.', $cleanAmt);
        } elseif (str_contains($cleanAmt, ',') && str_contains($cleanAmt, '.')) {
            $cleanAmt = str_replace('.', '', $cleanAmt);
            $cleanAmt = str_replace(',', '.', $cleanAmt);
        }
        $amountCents = (int)round(((float)$cleanAmt) * 100);

        $ogmCheck = verify_ogm_reference($refRaw);
        $status = 'unmatched_no_ref';
        $detail = 'No +++OGM+++ structured reference — requires manual Friday review.';
        $invoiceNumber = null;
        $orderId = null;

        if (!$ogmCheck['found']) {
            $status = 'unmatched_no_ref';
            $counts['unmatched_no_ref']++;
        } elseif (!$ogmCheck['valid']) {
            $status = 'checksum_error';
            $detail = $ogmCheck['reason'];
            $counts['checksum_error']++;
        } else {
            $norm = $ogmCheck['normalized'];
            if (!isset($invByOgm[$norm])) {
                $status = 'unknown_invoice';
                $detail = "Valid Mod-97 checksum ({$norm}), but no matching invoice found in MariaDB.";
                $counts['unknown_invoice']++;
            } else {
                $inv = $invByOgm[$norm];
                $invoiceNumber = (string)$inv['invoice_number'];
                $orderId = (int)$inv['order_id'];
                $expectedCents = (int)$inv['total_cents'];
                if ($amountCents === $expectedCents) {
                    $status = 'matched';
                    $detail = "Auto-matched invoice {$invoiceNumber} (" . eur_be($expectedCents) . ") via valid Mod-97 OGM.";
                    $counts['matched']++;
                } else {
                    $status = 'amount_mismatch';
                    $diff = $amountCents - $expectedCents;
                    $sign = $diff < 0 ? '-' : '+';
                    $detail = "Matched {$invoiceNumber}, but bank transfer " . eur_be($amountCents) . " differs from invoice " . eur_be($expectedCents) . " ({$sign}" . eur_be(abs($diff)) . ").";
                    $counts['amount_mismatch']++;
                }
            }
        }

        $counts['total']++;
        $results[] = [
            'date'           => $date,
            'counterparty'   => $party,
            'iban'           => $iban,
            'amount_cents'   => $amountCents,
            'amount_eur'     => eur_be($amountCents),
            'reference'      => $refRaw,
            'ogm_normalized' => $ogmCheck['normalized'],
            'status'         => $status,
            'detail'         => $detail,
            'invoice_number' => $invoiceNumber,
            'order_id'       => $orderId,
        ];
    }

    return [
        'ok'      => true,
        'summary' => $counts,
        'rows'    => $results,
    ];
}
