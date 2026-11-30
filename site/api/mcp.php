<?php
declare(strict_types=1);
// Read-only Model Context Protocol (MCP) JSON-RPC 2.0 endpoint for LoopCasts.
// Authenticated via Bearer token (MCP_API_KEY, default 'test_local_mcp' for local dev).
// Design rules:
//  - Zero write/mutation/email/refund/delete tools exist here.
//  - get_ticket_context(ticket_id) looks up ONLY that ticket's sender — never by arbitrary email/name, never returns PII.
require_once __DIR__ . '/../lib/bootstrap.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function mcp_http(int $status, array $payload): never
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function mcp_err(mixed $id, int $code, string $message): never
{
    mcp_http(200, [
        'jsonrpc' => '2.0',
        'id'      => $id,
        'error'   => ['code' => $code, 'message' => $message],
    ]);
}

function mcp_ok(mixed $id, array $result): never
{
    mcp_http(200, [
        'jsonrpc' => '2.0',
        'id'      => $id,
        'result'  => $result,
    ]);
}

$expected = local_env('MCP_API_KEY', 'test_local_mcp');
$given = preg_match('/^Bearer\s+(.+)$/i', $_SERVER['HTTP_AUTHORIZATION'] ?? '', $m) ? trim($m[1]) : '';
if ($expected === '' || !hash_equals($expected, $given)) {
    mcp_http(401, ['error' => 'Unauthorized: missing or invalid MCP bearer token']);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    mcp_http(405, ['error' => 'Method Not Allowed: use POST']);
}

$raw = (string)file_get_contents('php://input');
$req = json_decode($raw, true);
if (!is_array($req) || ($req['jsonrpc'] ?? '') !== '2.0' || !is_string($req['method'] ?? null)) {
    mcp_http(400, [
        'jsonrpc' => '2.0',
        'id'      => is_array($req) ? ($req['id'] ?? null) : null,
        'error'   => ['code' => -32600, 'message' => 'Invalid JSON-RPC 2.0 request'],
    ]);
}

$id = $req['id'] ?? null;
$method = $req['method'];
$params = is_array($req['params'] ?? null) ? $req['params'] : [];

if ($method === 'initialize') {
    mcp_ok($id, [
        'protocolVersion' => '2024-11-05',
        'capabilities'    => ['tools' => (object)[]],
        'serverInfo'      => ['name' => 'loopcasts-readonly-mcp', 'version' => '1.0.0'],
    ]);
}

if ($method === 'notifications/initialized' || $method === 'ping') {
    mcp_ok($id, []);
}

$toolSpecs = [
    [
        'name'        => 'get_ticket_context',
        'description' => 'Read-only minimal order, invoice number, and subscription status for a single ticket ID (no names, emails, or addresses returned).',
        'inputSchema' => [
            'type'                 => 'object',
            'additionalProperties' => false,
            'required'             => ['ticket_id'],
            'properties'           => [
                'ticket_id' => ['type' => 'integer', 'minimum' => 1, 'description' => 'Support ticket numeric ID'],
            ],
        ],
    ],
    [
        'name'        => 'get_revenue_summary',
        'description' => 'Read-only aggregated monthly invoice revenue breakdown by VAT rule (zero personal data).',
        'inputSchema' => [
            'type'                 => 'object',
            'additionalProperties' => false,
            'properties'           => [
                'months' => ['type' => 'integer', 'minimum' => 1, 'maximum' => 24, 'description' => 'Number of recent months to return (default 6)'],
            ],
        ],
    ],
    [
        'name'        => 'get_queue_stats',
        'description' => 'Read-only support ticket queue counts by status/category and 30-day failed payment count (zero personal data).',
        'inputSchema' => [
            'type'                 => 'object',
            'additionalProperties' => false,
            'properties'           => (object)[],
        ],
    ],
];

if ($method === 'tools/list') {
    mcp_ok($id, ['tools' => $toolSpecs]);
}

if ($method === 'tools/call') {
    $name = (string)($params['name'] ?? '');
    $args = is_array($params['arguments'] ?? null) ? $params['arguments'] : [];
    $pdo = db();

    if ($name === 'get_ticket_context') {
        $ticketId = (int)($args['ticket_id'] ?? 0);
        if ($ticketId < 1) {
            mcp_err($id, -32602, 'Invalid params: positive integer ticket_id is required');
        }
        $st = $pdo->prepare(
            'SELECT t.id AS ticket_id, t.source, t.category, t.status, t.member_id, t.from_email,
                    m.access_until, (m.access_until IS NOT NULL AND m.access_until >= CURDATE()) AS member_active
             FROM tickets t
             LEFT JOIN members m ON m.id = t.member_id
             WHERE t.id = :tid LIMIT 1'
        );
        $st->execute([':tid' => $ticketId]);
        $t = $st->fetch();
        if (!$t) {
            $data = ['found' => false, 'ticket_id' => $ticketId];
        } else {
            // Minimal sender email match scoped strictly to the ticket already saved in DB (never model-chosen).
            $oSt = $pdo->prepare(
                'SELECT o.id, o.plan, o.course, o.status, o.vat_rule,
                        i.invoice_number, i.issued_on, i.total_cents
                 FROM orders o
                 LEFT JOIN invoices i ON i.order_id = o.id
                 WHERE o.email = :e
                 ORDER BY o.id DESC LIMIT 1'
            );
            $oSt->execute([':e' => strtolower((string)$t['from_email'])]);
            $latestOrder = $oSt->fetch() ?: null;

            $cSt = $pdo->prepare('SELECT COUNT(*) FROM orders WHERE email = :e');
            $cSt->execute([':e' => strtolower((string)$t['from_email'])]);
            $orderCount = (int)$cSt->fetchColumn();

            $domain = '';
            $at = strrpos((string)$t['from_email'], '@');
            if ($at !== false) {
                $domain = substr((string)$t['from_email'], $at + 1);
            }

            $data = [
                'found'                 => true,
                'ticket_id'             => (int)$t['ticket_id'],
                'source'                => (string)$t['source'],
                'category'              => (string)$t['category'],
                'status'                => (string)$t['status'],
                'sender_domain'         => $domain,
                'has_member_account'    => $t['member_id'] !== null,
                'member_active'         => (int)$t['member_active'] === 1,
                'access_until'          => $t['access_until'],
                'order_count'           => $orderCount,
                'latest_order_plan'     => $latestOrder['plan'] ?? null,
                'latest_order_course'   => $latestOrder['course'] ?? null,
                'latest_order_status'   => $latestOrder['status'] ?? null,
                'latest_invoice_number' => $latestOrder['invoice_number'] ?? null,
                'latest_invoice_date'   => $latestOrder['issued_on'] ?? null,
                'latest_vat_rule'       => $latestOrder['vat_rule'] ?? null,
                'latest_total_eur'      => isset($latestOrder['total_cents']) && $latestOrder['total_cents'] !== null
                    ? number_format((int)$latestOrder['total_cents'] / 100, 2, '.', '')
                    : null,
            ];
        }
        mcp_ok($id, [
            'content'           => [['type' => 'text', 'text' => json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]],
            'structuredContent' => $data,
        ]);
    }

    if ($name === 'get_revenue_summary') {
        $months = max(1, min(24, (int)($args['months'] ?? 6)));
        $rows = $pdo->query(
            "SELECT DATE_FORMAT(i.issued_on, '%Y-%m') AS month,
                    COUNT(*) AS invoices,
                    COALESCE(SUM(o.amount_excl_cents), 0) AS excl_cents,
                    COALESCE(SUM(o.vat_cents), 0) AS vat_cents,
                    COALESCE(SUM(i.total_cents), 0) AS total_cents,
                    SUM(o.vat_rule = 'belgian_21') AS belgian_21_count,
                    SUM(o.vat_rule = 'reverse_charge') AS reverse_charge_count
             FROM invoices i
             JOIN orders o ON o.id = i.order_id
             GROUP BY DATE_FORMAT(i.issued_on, '%Y-%m')
             ORDER BY month DESC
             LIMIT $months"
        )->fetchAll();

        $formatted = array_map(static fn (array $r): array => [
            'month'                => (string)$r['month'],
            'invoices'             => (int)$r['invoices'],
            'excl_vat_eur'         => number_format((int)$r['excl_cents'] / 100, 2, '.', ''),
            'vat_eur'              => number_format((int)$r['vat_cents'] / 100, 2, '.', ''),
            'total_incl_vat_eur'   => number_format((int)$r['total_cents'] / 100, 2, '.', ''),
            'belgian_21_count'     => (int)$r['belgian_21_count'],
            'reverse_charge_count' => (int)$r['reverse_charge_count'],
        ], $rows);

        $data = [
            'months_requested' => $months,
            'monthly_revenue'  => $formatted,
            'active_members'   => (int)$pdo->query('SELECT COUNT(*) FROM members WHERE access_until IS NOT NULL AND access_until >= CURDATE()')->fetchColumn(),
        ];
        mcp_ok($id, [
            'content'           => [['type' => 'text', 'text' => json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]],
            'structuredContent' => $data,
        ]);
    }

    if ($name === 'get_queue_stats') {
        $byStatus = $pdo->query('SELECT status, COUNT(*) AS cnt FROM tickets GROUP BY status')->fetchAll(PDO::FETCH_KEY_PAIR);
        $data = [
            'tickets_by_status'        => array_map('intval', $byStatus),
            'open_queue_total'         => (int)($byStatus['new'] ?? 0) + (int)($byStatus['needs_human'] ?? 0) + (int)($byStatus['drafted'] ?? 0),
            'scam_or_spam_total'       => (int)$pdo->query("SELECT COUNT(*) FROM tickets WHERE category = 'scam_or_spam'")->fetchColumn(),
            'failed_payments_last_30d' => (int)$pdo->query("SELECT COUNT(*) FROM payments WHERE status IN ('failed','canceled','expired') AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)")->fetchColumn(),
            'pending_orders'           => (int)$pdo->query("SELECT COUNT(*) FROM orders WHERE status IN ('paid','account_pending','failed')")->fetchColumn(),
        ];
        mcp_ok($id, [
            'content'           => [['type' => 'text', 'text' => json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]],
            'structuredContent' => $data,
        ]);
    }

    mcp_err($id, -32601, 'Tool not found — read-only MCP server only exposes get_ticket_context, get_revenue_summary, and get_queue_stats');
}

mcp_err($id, -32601, 'Method not found');
