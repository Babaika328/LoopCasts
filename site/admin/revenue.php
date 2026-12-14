<?php
declare(strict_types=1);
require __DIR__ . '/../lib/admin.php';
require_once __DIR__ . '/../lib/invoice.php';

$actor = require_staff();
$pdo = db();

$rows = $pdo->query(
    "SELECT DATE_FORMAT(i.issued_on, '%Y-%m') AS month,
            COUNT(*) AS invoice_count,
            COALESCE(SUM(o.amount_excl_cents), 0) AS excl_cents,
            COALESCE(SUM(o.vat_cents), 0) AS vat_cents,
            COALESCE(SUM(i.total_cents), 0) AS total_cents,
            SUM(CASE WHEN o.vat_rule = 'reverse_charge' THEN 1 ELSE 0 END) AS reverse_charge_count,
            SUM(CASE WHEN o.vat_rule = 'belgian_21' THEN 1 ELSE 0 END) AS belgian_21_count
     FROM invoices i
     JOIN orders o ON o.id = i.order_id
     GROUP BY DATE_FORMAT(i.issued_on, '%Y-%m')
     ORDER BY month DESC"
)->fetchAll();

if (($_GET['export'] ?? '') === 'csv') {
    audit('revenue_csv_export', 'revenue', 'months=' . count($rows));
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="loopcasts-monthly-revenue.csv"');
    header('Cache-Control: no-store');
    $out = fopen('php://output', 'w');
    fputcsv($out, ['month', 'invoices', 'excl_vat_eur', 'vat_eur', 'total_incl_vat_eur', 'belgian_21_invoices', 'reverse_charge_invoices']);
    foreach ($rows as $r) {
        fputcsv($out, [
            $r['month'],
            (int)$r['invoice_count'],
            number_format(((int)$r['excl_cents']) / 100, 2, '.', ''),
            number_format(((int)$r['vat_cents']) / 100, 2, '.', ''),
            number_format(((int)$r['total_cents']) / 100, 2, '.', ''),
            (int)$r['belgian_21_count'],
            (int)$r['reverse_charge_count'],
        ]);
    }
    fclose($out);
    exit;
}

$totals = ['count' => 0, 'excl' => 0, 'vat' => 0, 'total' => 0, 'be' => 0, 'rc' => 0];
foreach ($rows as $r) {
    $totals['count'] += (int)$r['invoice_count'];
    $totals['excl'] += (int)$r['excl_cents'];
    $totals['vat'] += (int)$r['vat_cents'];
    $totals['total'] += (int)$r['total_cents'];
    $totals['be'] += (int)$r['belgian_21_count'];
    $totals['rc'] += (int)$r['reverse_charge_count'];
}

admin_page_start('Monthly revenue', $actor, 'revenue');
echo admin_from_banner();
?>
<div class="card">
  <div class="split-head">
    <div>
      <h1 class="h1-small">Monthly revenue</h1>
      <p class="sub">Invoiced totals grouped by month. Replaces selecting green rows by hand in Excel.</p>
    </div>
    <a class="btn btn-sm" href="/admin/revenue.php?export=csv">Download CSV</a>
  </div>

  <?php if (!$rows): ?>
    <p class="sub">No invoices issued yet.</p>
  <?php else: ?>
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr><th>Month</th><th class="num">Invoices</th><th class="num">Excl. VAT</th><th class="num">VAT (21%)</th><th class="num">Total incl. VAT</th><th class="num">BE 21%</th><th class="num">Reverse charge</th><th></th></tr>
        </thead>
        <tbody>
        <?php foreach ($rows as $r): ?>
          <tr>
            <td><strong><?= e($r['month']) ?></strong></td>
            <td class="num"><?= (int)$r['invoice_count'] ?></td>
            <td class="num"><?= e(eur_be((int)$r['excl_cents'])) ?></td>
            <td class="num"><?= e(eur_be((int)$r['vat_cents'])) ?></td>
            <td class="num"><strong><?= e(eur_be((int)$r['total_cents'])) ?></strong></td>
            <td class="num"><?= (int)$r['belgian_21_count'] ?></td>
            <td class="num"><?= (int)$r['reverse_charge_count'] ?></td>
            <td><a class="link-sm" href="/admin/invoices.php?month=<?= e($r['month']) ?>">Invoices</a></td>
          </tr>
        <?php endforeach; ?>
        </tbody>
        <tfoot>
          <tr>
            <td>All time</td>
            <td class="num"><?= $totals['count'] ?></td>
            <td class="num"><?= e(eur_be($totals['excl'])) ?></td>
            <td class="num"><?= e(eur_be($totals['vat'])) ?></td>
            <td class="num"><?= e(eur_be($totals['total'])) ?></td>
            <td class="num"><?= $totals['be'] ?></td>
            <td class="num"><?= $totals['rc'] ?></td>
            <td></td>
          </tr>
        </tfoot>
      </table>
    </div>
  <?php endif; ?>
</div>
<?php page_end();
