<?php
declare(strict_types=1);
// Test checkout page (stands in for the provider's hosted checkout). Nothing is ever charged.
require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/payments.php';
require __DIR__ . '/../lib/qr.php';
require __DIR__ . '/../lib/layout.php';

$id = (string)($_GET['id'] ?? $_POST['id'] ?? '');
$fromMap = [
    'dev'       => ['/admin/dev.php', 'Back to Demo Lab'],
    'dev_tools' => ['/admin/dev.php?tab=tools', 'Back to Demo Lab'],
    'dashboard' => ['/admin/', 'Back to Dashboard'],
];
$fromKey = (string)($_GET['from'] ?? $_POST['from'] ?? '');
$adminBack = $fromMap[$fromKey] ?? null;
$p = find_payment($id);
if ($p === null) { http_response_code(404); exit('Unknown payment.'); }

$result = null;     // set after the customer pressed a button
if ($_SERVER['REQUEST_METHOD'] === 'POST' && $p['status'] === 'open') {
    $map = ['pay' => 'paid', 'fail' => 'failed', 'cancel' => 'canceled'];
    $action = (string)($_POST['action'] ?? '');
    if (isset($map[$action])) {
        // No text is compared with text inside SQL (that caused a collation error on MariaDB 11.8).
        $status = $map[$action];
        $st = db()->prepare('UPDATE payments SET status = :s, paid_at = :paid WHERE id = :id AND status = :open');
        $st->execute([
            ':s' => $status,
            ':paid' => $status === 'paid' ? date('Y-m-d H:i:s') : null,
            ':id' => $id,
            ':open' => 'open',
        ]);
        $times = !empty($_POST['twice']) ? 2 : 1;      // test option: deliver the webhook twice
        $result = [];
        for ($i = 0; $i < $times; $i++) { $result[] = send_webhook($p['webhook_url'], $id); }
        $p = find_payment($id);
    }
}

$num10 = str_pad((string)(hexdec(substr(md5($id), 0, 8)) % 9000000000 + 1000000000), 10, '0', STR_PAD_LEFT);
$mod97 = (int)$num10 % 97;
$demoOgm = '+++' . substr($num10, 0, 3) . '/' . substr($num10, 3, 4) . '/' . substr($num10, 7, 3) . str_pad((string)($mod97 === 0 ? 97 : $mod97), 2, '0', STR_PAD_LEFT) . '+++';
$checkoutQrSvg = render_qr_svg(
    epc_sepa_payload((int)$p['amount_cents'], $demoOgm),
    'Belgian SEPA EPC QR for ' . euro((int)$p['amount_cents']) . ' (' . $demoOgm . ')'
);
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Test checkout: LoopCasts</title>
  <link rel="stylesheet" href="/style.css?v=<?= (int)@filemtime(__DIR__ . '/../style.css') ?>">
<?php if ($result !== null): ?>
  <meta http-equiv="refresh" content="4;url=<?= e($p['redirect_url']) ?>">
<?php endif; ?>
</head>
<body>
  <header class="bar">
    <div class="wrap bar-inner">
      <a class="brand" href="/index.html">
        <svg class="brand-mark" viewBox="0 0 28 24" fill="none" aria-hidden="true">
          <defs><linearGradient id="lc-grad-pay" x1="0" y1="0" x2="28" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#4285f4"/><stop offset="28%" stop-color="#ea4335"/>
            <stop offset="54%" stop-color="#fbbc05"/><stop offset="78%" stop-color="#34a853"/>
            <stop offset="91%" stop-color="#8b5cf6"/><stop offset="100%" stop-color="#f97316"/>
          </linearGradient></defs>
          <path d="M8.5 6.5C5.2 6.5 2.5 9.1 2.5 12.2C2.5 15.3 5.2 17.8 8.5 17.8C12.4 17.8 15.6 6.5 19.5 6.5C22.8 6.5 25.5 9.1 25.5 12.2C25.5 15.3 22.8 17.8 19.5 17.8C16.9 17.8 14.8 14.6 13.6 12" stroke="url(#lc-grad-pay)" stroke-width="2.6" stroke-linecap="round"/>
          <path d="M12.5 9.2L14 12.2L10.8 12.4" stroke="url(#lc-grad-pay)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <span>LoopCasts</span>
      </a>
      <span class="badge badge-warn">Hosted Payment Simulator</span>
    </div>
    <div class="scroll-progress-bar" aria-hidden="true"></div>
  </header>
  <main class="wrap narrow section">
    <?php if ($adminBack): ?>
      <p class="back-row"><a class="btn btn-quiet btn-sm" href="<?= e($adminBack[0]) ?>">&larr; <?= e($adminBack[1]) ?></a></p>
    <?php endif; ?>
    <?= checkout_steps(2) ?>
    <p class="notice notice-warn"><strong>Test checkout.</strong> This simulates a hosted payment provider (Mollie-compatible). Nothing is charged.</p>
    <div class="card">
      <h1 class="h1-small"><?= e($p['description']) ?></h1>
      <p class="price"><?= e(euro((int)$p['amount_cents'])) ?> <span>including VAT</span></p>
      <p class="sub mono">Payment ID: <?= e($p['id']) ?></p>

<?php if ($result !== null && $p['status'] === 'paid'): ?>
      <div class="pay-status-card" data-pay-flow="paid" data-auto-redirect="<?= e($p['redirect_url']) ?>" data-redirect-delay="2400">
        <div class="pay-status-icon" aria-hidden="true">
          <div class="pay-spinner"></div>
          <div class="pay-check-wrap">
            <svg class="pay-check-svg" viewBox="0 0 52 52"><circle cx="26" cy="26" r="24" fill="none"/><path d="M15 27l7 7 15-16" fill="none"/></svg>
          </div>
        </div>
        <h2>Payment <?= e($p['status']) ?></h2>
        <p class="pay-status-msg" data-pay-msg>Authorizing payment with bank&hellip;</p>
        <p class="sub mono">Webhook delivery: <?= e(implode(', ', $result)) ?></p>
        <p><a class="btn" href="<?= e($p['redirect_url']) ?>">Continue to confirmation</a></p>
      </div>
<?php elseif ($result !== null): ?>
      <div class="summary" data-auto-redirect="<?= e($p['redirect_url']) ?>" data-redirect-delay="1500">
        <h2>Payment <?= e($p['status']) ?></h2>
        <p>Webhook delivery: <span class="mono"><?= e(implode(', ', $result)) ?></span></p>
        <p class="sub">Redirecting you to your order confirmation&hellip;</p>
        <p><a class="btn" href="<?= e($p['redirect_url']) ?>">Continue to confirmation</a></p>
      </div>
<?php elseif ($p['status'] !== 'open'): ?>
      <p>This payment is already <strong><?= e($p['status']) ?></strong>.</p>
      <div class="actions">
        <?php if ($adminBack): ?>
          <a class="btn" href="<?= e($adminBack[0]) ?>">&larr; <?= e($adminBack[1]) ?></a>
          <a class="btn btn-quiet" href="<?= e($p['redirect_url']) ?>">View customer confirmation</a>
        <?php else: ?>
          <a class="btn" href="<?= e($p['redirect_url']) ?>">Back to the shop</a>
        <?php endif; ?>
      </div>
<?php else: ?>
      <div class="pay-methods" role="tablist" aria-label="Choose a payment method">
        <button class="pay-method is-active" type="button" role="tab" aria-selected="true" data-pay-method="bancontact">Bancontact</button>
        <button class="pay-method" type="button" role="tab" aria-selected="false" data-pay-method="card">Card</button>
        <button class="pay-method" type="button" role="tab" aria-selected="false" data-pay-method="paypal">PayPal</button>
        <button class="pay-method" type="button" role="tab" aria-selected="false" data-pay-method="sepa">SEPA Bank</button>
      </div>

      <div class="pay-panel" data-pay-panel="bancontact">
        <div class="pay-qr-row">
          <div class="pay-qr-box">
            <svg class="pay-qr" viewBox="0 0 21 21" fill="currentColor" aria-hidden="true">
              <path d="M1 1h7v7H1V1zm1 1v5h5V2H2zm1 1h3v3H3V3zm10-2h7v7h-7V1zm1 1v5h5V2h-5zm1 1h3v3h-3V3zM1 13h7v7H1v-7zm1 1v5h5v-5H2zm1 1h3v3H3v-3zm6-13h2v2H9V2zm2 2h1v3h-1V4zM9 7h3v2H9V7zm-7 3h3v1H2v-1zm4 0h3v2H6v-2zm4-1h2v3h-2V9zm3 1h3v1h-3v-1zm4 0h2v3h-2v-3zm-8 3h4v2h-4v-2zm5 0h2v2h-2v-2zm3 2h2v3h-2v-3zm-7 2h2v3h-2v-3zm3 1h3v2h-3v-2zm4 1h2v1h-2v-1z"/>
            </svg>
          </div>
          <div>
            <strong>Payconiq by Bancontact (Sandbox)</strong>
            <p class="sub">Scan this demo QR with your banking app, or click Pay below to approve immediately with test card <span class="mono">6703 &bull;&bull;&bull;&bull; 0001</span>.</p>
          </div>
        </div>
      </div>

      <div class="pay-panel" data-pay-panel="card" hidden>
        <div class="form">
          <div class="field"><label for="demo-card">Test card number</label>
            <input id="demo-card" type="text" value="4242 4242 4242 4242" autocomplete="off"></div>
          <div class="pay-card-grid">
            <div class="field"><label for="demo-exp">Expiry</label>
              <input id="demo-exp" type="text" value="12/28" autocomplete="off"></div>
            <div class="field"><label for="demo-cvc">CVC</label>
              <input id="demo-cvc" type="text" value="123" autocomplete="off"></div>
          </div>
          <div class="field"><label for="demo-holder">Cardholder name</label>
            <input id="demo-holder" type="text" value="LoopCasts Sandbox Buyer" autocomplete="off"></div>
        </div>
      </div>

      <div class="pay-panel" data-pay-panel="paypal" hidden>
        <strong>PayPal Sandbox Express</strong>
        <p class="sub">Connected to sandbox wallet <span class="mono">buyer@sandbox.loopcasts.test</span> &middot; Instant authorization enabled for testing.</p>
      </div>

      <div class="pay-panel" data-pay-panel="sepa" hidden>
        <strong>SEPA Instant Credit Transfer (Belgian EPC QR)</strong>
        <div class="invoice-epc-panel">
          <div class="invoice-epc-qr"><?= $checkoutQrSvg ?></div>
          <div class="invoice-epc-info">
            <dl class="facts">
              <dt>Beneficiary</dt><dd>LoopCasts BV</dd>
              <dt>IBAN</dt><dd class="mono">BE68 5390 0754 7034</dd>
              <dt>Amount</dt><dd><?= e(euro((int)$p['amount_cents'])) ?></dd>
              <dt>Structured ref (OGM)</dt><dd class="mono"><?= e($demoOgm) ?></dd>
            </dl>
            <p class="hint">Scan with any Belgian banking app (KBC, Belfius, ING, Payconiq) or click Pay below to complete sandbox settlement.</p>
          </div>
        </div>
      </div>

      <form class="form" method="post" action="/pay/checkout.php">
        <input type="hidden" name="id" value="<?= e($id) ?>">
        <button class="btn btn-block" type="submit" name="action" value="pay">Pay</button>
        <details class="dev-controls">
          <summary>Developer test controls (fail, cancel, duplicate webhook)</summary>
          <div class="form">
            <div class="check">
              <input id="twice" name="twice" type="checkbox" value="1">
              <label for="twice">Test option: send the webhook twice (verifies idempotency)</label>
            </div>
            <div class="actions">
              <button class="btn btn-danger btn-sm" type="submit" name="action" value="fail">Payment fails</button>
              <button class="btn btn-quiet btn-sm" type="submit" name="action" value="cancel">Cancel</button>
            </div>
          </div>
        </details>
      </form>
<?php endif; ?>
    </div>
  </main>
  <script src="/motion.js?v=<?= (int)@filemtime(__DIR__ . '/../motion.js') ?>" defer></script>
</body>
</html>
