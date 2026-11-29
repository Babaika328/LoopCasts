<?php
declare(strict_types=1);
require __DIR__ . '/../lib/members.php';
require __DIR__ . '/../lib/layout.php';
require_once __DIR__ . '/../lib/invoice.php';
require_once __DIR__ . '/../lib/shop.php';
require __DIR__ . '/../lib/audit.php';

// "Download my data": everything we hold about the logged-in member, as a file. Never includes the password hash.
$member = current_member();
if (!$member) {
    header('Location: /members/login.php');
    exit;
}

$st = db()->prepare('SELECT name, email, role, created_at, last_login_at, access_until FROM members WHERE id = :id');
$st->execute([':id' => $member['id']]);
$profile = $st->fetch();

$st = db()->prepare('SELECT o.created_at, o.plan, o.course, o.amount_excl_cents, o.vat_cents, o.vat_rule, o.status, i.invoice_number, i.issued_on
                     FROM orders o LEFT JOIN invoices i ON i.order_id = o.id WHERE o.email = :e ORDER BY o.id');
$st->execute([':e' => $member['email']]);
$orders = $st->fetchAll();

$st = db()->prepare('SELECT received_at, source, subject, category, status FROM tickets WHERE member_id = :m OR from_email = :e ORDER BY id');
$st->execute([':m' => $member['id'], ':e' => $member['email']]);
$tickets = $st->fetchAll();

$format = ($_GET['format'] ?? 'html') === 'json' ? 'json' : 'html';
audit('data_export', 'member:' . $member['id'], 'format=' . $format);
header('Cache-Control: no-store');

if ($format === 'json') {
    header('Content-Type: application/json; charset=utf-8');
    header('Content-Disposition: attachment; filename="loopcasts-my-data.json"');
    echo json_encode(
        ['exported_at' => date('c'), 'profile' => $profile, 'orders' => $orders, 'requests_and_tickets' => $tickets],
        JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
    );
    exit;
}

header('Content-Type: text/html; charset=utf-8');
header('Content-Disposition: attachment; filename="loopcasts-my-data.html"');
$fmtDate = static fn (?string $d): string => $d ? date('d/m/Y H:i', strtotime($d)) : '—';
$fmtDay = static fn (?string $d): string => $d ? date('d/m/Y', strtotime($d)) : 'None';
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>LoopCasts personal data export: <?= e($profile['name']) ?></title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #1c1917; background: #faf8f4; margin: 0; padding: 2rem 1rem; line-height: 1.55; }
    .doc { max-width: 820px; margin: 0 auto; background: #ffffff; border: 1px solid #e4ddd3; border-top: 4px solid #1f7a5c; border-radius: 12px; padding: 2rem; }
    h1 { margin: 0 0 .25rem; font-size: 1.6rem; color: #13382b; }
    h2 { margin: 1.75rem 0 .75rem; font-size: 1.15rem; color: #13382b; border-bottom: 1px solid #e4ddd3; padding-bottom: .35rem; }
    .meta { color: #57534e; font-size: .92rem; margin: 0 0 1.25rem; }
    dl { display: grid; grid-template-columns: max-content 1fr; gap: .4rem 1.5rem; margin: 0; }
    dt { color: #57534e; }
    dd { margin: 0; font-weight: 600; }
    table { width: 100%; border-collapse: collapse; font-size: .92rem; }
    th, td { text-align: left; padding: .55rem .6rem; border-bottom: 1px solid #e4ddd3; }
    th { background: #f2ede6; color: #57534e; font-size: .82rem; text-transform: uppercase; }
    .num { text-align: right; white-space: nowrap; }
    @media print { body { background: #ffffff; padding: 0; } .doc { border: 0; } }
  </style>
</head>
<body>
  <article class="doc">
    <h1>LoopCasts BV — Personal Data Summary</h1>
    <p class="meta">Exported on <?= e(date('d/m/Y H:i')) ?> (UTC/Local). You can print or save this summary as PDF, or request machine-readable JSON from your profile.</p>

    <h2>Account profile</h2>
    <dl>
      <dt>Name</dt><dd><?= e($profile['name']) ?></dd>
      <dt>Email / login</dt><dd><?= e($profile['email']) ?></dd>
      <dt>Role</dt><dd><?= e($profile['role']) ?></dd>
      <dt>Account created</dt><dd><?= e($fmtDate($profile['created_at'])) ?></dd>
      <dt>Last login</dt><dd><?= e($fmtDate($profile['last_login_at'])) ?></dd>
      <dt>Subscription active until</dt><dd><?= e($fmtDay($profile['access_until'])) ?></dd>
    </dl>

    <h2>Orders &amp; invoices (<?= count($orders) ?>)</h2>
    <?php if (!$orders): ?>
      <p class="meta">No orders on record.</p>
    <?php else: ?>
      <table>
        <thead><tr><th>Date</th><th>Plan</th><th>Invoice</th><th>VAT rule</th><th class="num">Total (incl. VAT)</th><th>Status</th></tr></thead>
        <tbody>
        <?php foreach ($orders as $o): $total = (int)$o['amount_excl_cents'] + (int)$o['vat_cents']; ?>
          <tr>
            <td><?= e($fmtDate($o['created_at'])) ?></td>
            <td><?= e(PLAN_NAMES[$o['plan']] ?? $o['plan']) ?><?= $o['course'] ? ': ' . e($o['course']) : '' ?></td>
            <td><?= e($o['invoice_number'] ?? '—') ?></td>
            <td><?= $o['vat_rule'] === 'reverse_charge' ? 'Reverse charge (0%)' : 'Belgian VAT (21%)' ?></td>
            <td class="num"><?= e(eur_be($total)) ?></td>
            <td><?= e($o['status']) ?></td>
          </tr>
        <?php endforeach; ?>
        </tbody>
      </table>
    <?php endif; ?>

    <h2>Support &amp; privacy requests (<?= count($tickets) ?>)</h2>
    <?php if (!$tickets): ?>
      <p class="meta">No requests or support tickets on record.</p>
    <?php else: ?>
      <table>
        <thead><tr><th>Date</th><th>Source</th><th>Subject</th><th>Category</th><th>Status</th></tr></thead>
        <tbody>
        <?php foreach ($tickets as $t): ?>
          <tr>
            <td><?= e($fmtDate($t['received_at'])) ?></td>
            <td><?= e($t['source']) ?></td>
            <td><?= e($t['subject']) ?></td>
            <td><?= e($t['category']) ?></td>
            <td><?= e($t['status']) ?></td>
          </tr>
        <?php endforeach; ?>
        </tbody>
      </table>
    <?php endif; ?>
  </article>
</body>
</html>
