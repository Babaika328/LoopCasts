// n8n Code node "Evaluate versions" (mode: Run Once for All Items).
// Evaluates pinned PHP (8.3), MariaDB (11.8), and n8n (2.43.8) against upstream EOL / release payloads.
// Returns [{ json: { hasAlerts, to, subject, checked_at, html, text, results } }].
const PINNED = {
  php: '8.3',
  mariadb: '11.8',
  n8n: '2.43.8',
};
const WARN_DAYS = 90;

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const pickCycle = (payload, wantedCycle) => {
  if (Array.isArray(payload)) {
    return payload.find((c) => String(c?.cycle ?? '') === wantedCycle) || null;
  }
  if (payload && typeof payload === 'object') {
    if (Array.isArray(payload.result)) {
      return payload.result.find((c) => String(c?.cycle ?? '') === wantedCycle) || null;
    }
    return payload;
  }
  return null;
};

const evaluateEol = (label, pinned, payload, todayUtc) => {
  const row = pickCycle(payload, pinned);
  if (!row || (row.eol === undefined && row.latest === undefined)) {
    return {
      component: label,
      pinned,
      latest: '?',
      eol: 'unknown',
      status: 'WARN',
      detail: `Cycle ${pinned} payload missing from endoflife.date`,
    };
  }

  const latest = String(row.latest ?? '?');
  const eolRaw = row.eol;

  if (typeof eolRaw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(eolRaw)) {
    const eolIso = eolRaw.slice(0, 10);
    const eolDate = new Date(eolIso + 'T00:00:00Z');
    const daysLeft = Math.floor((eolDate.getTime() - todayUtc.getTime()) / 86400000);
    if (daysLeft < 0) {
      return {
        component: label,
        pinned,
        latest,
        eol: eolIso,
        status: 'EOL',
        detail: `Security EOL passed on ${eolIso} (${Math.abs(daysLeft)}d ago)`,
      };
    }
    if (daysLeft <= WARN_DAYS) {
      return {
        component: label,
        pinned,
        latest,
        eol: eolIso,
        status: 'WARN',
        detail: `EOL in ${daysLeft} days (${eolIso})`,
      };
    }
    return {
      component: label,
      pinned,
      latest,
      eol: eolIso,
      status: 'OK',
      detail: `Supported until ${eolIso} (latest ${latest})`,
    };
  }

  if (eolRaw === true) {
    return {
      component: label,
      pinned,
      latest,
      eol: 'EOL',
      status: 'EOL',
      detail: `Marked EOL upstream (latest ${latest})`,
    };
  }

  return {
    component: label,
    pinned,
    latest,
    eol: 'active',
    status: 'OK',
    detail: `Active support (latest ${latest})`,
  };
};

const evaluateN8n = (pinned, releasePayload) => {
  const rawTag = String(releasePayload?.tag_name ?? '');
  const latest = rawTag.replace(/^n8n@/, '').replace(/^v/, '').trim();
  if (!latest) {
    return {
      component: 'n8n',
      pinned,
      latest: '?',
      eol: '-',
      status: 'WARN',
      detail: 'Could not read latest n8n release tag from GitHub',
    };
  }
  if (latest === pinned) {
    return {
      component: 'n8n',
      pinned,
      latest,
      eol: '-',
      status: 'OK',
      detail: 'Matches latest upstream release',
    };
  }
  return {
    component: 'n8n',
    pinned,
    latest,
    eol: '-',
    status: 'WARN',
    detail: `Pinned ${pinned}, latest release is ${latest}`,
  };
};

const phpPayload = $('Fetch PHP 8.3 EOL').first().json;
const mariadbPayload = $('Fetch MariaDB 11.8 EOL').first().json;
const n8nPayload = $('Fetch n8n latest release').first().json;

const now = new Date();
const todayIso = now.toISOString().slice(0, 10);
const todayUtc = new Date(todayIso + 'T00:00:00Z');

const results = [
  evaluateEol('PHP', PINNED.php, phpPayload, todayUtc),
  evaluateEol('MariaDB', PINNED.mariadb, mariadbPayload, todayUtc),
  evaluateN8n(PINNED.n8n, n8nPayload),
];

const hasEol = results.some((r) => r.status === 'EOL');
const hasAlerts = results.some((r) => r.status === 'EOL' || r.status === 'WARN');

const badgeHtml = (status) => {
  if (status === 'EOL') {
    return '<span style="display:inline-block;background:#fce8e6;color:#c5221f;font-size:11px;font-weight:bold;padding:3px 9px;border-radius:999px;">EOL</span>';
  }
  if (status === 'WARN') {
    return '<span style="display:inline-block;background:#fef7e0;color:#b06000;font-size:11px;font-weight:bold;padding:3px 9px;border-radius:999px;">WARN</span>';
  }
  return '<span style="display:inline-block;background:#e6f4ea;color:#137333;font-size:11px;font-weight:bold;padding:3px 9px;border-radius:999px;">OK</span>';
};

const spectrumBar =
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>` +
  `<td width="22%" style="height:4px;background:#4285f4;font-size:0;line-height:0;">&nbsp;</td>` +
  `<td width="20%" style="height:4px;background:#ea4335;font-size:0;line-height:0;">&nbsp;</td>` +
  `<td width="20%" style="height:4px;background:#fbbc05;font-size:0;line-height:0;">&nbsp;</td>` +
  `<td width="20%" style="height:4px;background:#34a853;font-size:0;line-height:0;">&nbsp;</td>` +
  `<td width="9%" style="height:4px;background:#8b5cf6;font-size:0;line-height:0;">&nbsp;</td>` +
  `<td width="9%" style="height:4px;background:#f97316;font-size:0;line-height:0;">&nbsp;</td></tr></table>`;

const rowsHtml = results
  .map(
    (r) =>
      `<tr>` +
      `<td style="padding:11px 14px;border-top:1px solid #e8eaed;font-weight:bold;color:#111111;">${esc(r.component)}</td>` +
      `<td style="padding:11px 14px;border-top:1px solid #e8eaed;font-family:monospace;color:#111111;">${esc(r.pinned)}</td>` +
      `<td style="padding:11px 14px;border-top:1px solid #e8eaed;">${badgeHtml(r.status)}</td>` +
      `<td style="padding:11px 14px;border-top:1px solid #e8eaed;color:#3c4043;font-size:13px;">${esc(r.detail)}</td>` +
      `</tr>`
  )
  .join('');

const headerBadge = hasEol
  ? '<span style="display:inline-block;background:#fce8e6;color:#c5221f;font-size:11px;font-weight:bold;padding:5px 11px;border-radius:999px;">ACTION REQUIRED &middot; EOL</span>'
  : hasAlerts
    ? '<span style="display:inline-block;background:#fef7e0;color:#b06000;font-size:11px;font-weight:bold;padding:5px 11px;border-radius:999px;">UPDATE / EOL NOTICE</span>'
    : '<span style="display:inline-block;background:#e6f4ea;color:#137333;font-size:11px;font-weight:bold;padding:5px 11px;border-radius:999px;">ALL RUNTIMES OK</span>';

const subject = hasEol
  ? `[LoopCasts] URGENT: Runtime EOL reached (${todayIso})`
  : hasAlerts
    ? `[LoopCasts] Version & EOL watchdog notice (${todayIso})`
    : `[LoopCasts] All pinned runtimes up to date (${todayIso})`;

const html = `<!doctype html>
<html lang="en"><body style="margin:0;padding:0;background:#f5f5f7;font-family:Arial,Helvetica,sans-serif;color:#111111;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f7;padding:28px 12px;"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #e8eaed;border-radius:14px;overflow:hidden;">
  <tr><td>${spectrumBar}</td></tr>
  <tr><td style="padding:22px 30px;border-bottom:1px solid #e8eaed;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td>
        <span style="font-size:18px;font-weight:bold;color:#111111;">LoopCasts</span>
        <span style="font-size:12px;color:#5f6368;margin-left:10px;">Infrastructure Watchdog</span>
      </td>
      <td align="right" valign="middle">${headerBadge}</td>
    </tr></table>
  </td></tr>
  <tr><td style="padding:24px 30px 10px;">
    <h1 style="font-size:20px;line-height:1.35;margin:0 0 8px;color:#111111;">Weekly Runtime &amp; EOL Report (${esc(todayIso)})</h1>
    <p style="font-size:14px;line-height:1.6;color:#5f6368;margin:0;">
      Pinned container versions in <code style="background:#f1f3f4;padding:2px 6px;border-radius:4px;">.ddev/config.yaml</code> and <code style="background:#f1f3f4;padding:2px 6px;border-radius:4px;">n8n/docker-compose.yml</code> were checked against endoflife.date and GitHub Releases.
    </p>
  </td></tr>
  <tr><td style="padding:12px 30px 22px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;border:1px solid #e8eaed;border-radius:10px;overflow:hidden;">
      <tr style="background:#f8f9fa;">
        <td style="padding:10px 14px;color:#5f6368;font-size:11px;font-weight:bold;text-transform:uppercase;">Stack</td>
        <td style="padding:10px 14px;color:#5f6368;font-size:11px;font-weight:bold;text-transform:uppercase;">Pinned</td>
        <td style="padding:10px 14px;color:#5f6368;font-size:11px;font-weight:bold;text-transform:uppercase;">Status</td>
        <td style="padding:10px 14px;color:#5f6368;font-size:11px;font-weight:bold;text-transform:uppercase;">Detail</td>
      </tr>
      ${rowsHtml}
    </table>
  </td></tr>
  <tr><td style="background:#f8f9fa;border-top:1px solid #e8eaed;padding:16px 30px;text-align:center;">
    <div style="font-size:12px;color:#5f6368;">Run <strong style="color:#111111;">python3 scripts/check-versions.py</strong> locally to inspect full cycle tables.</div>
  </td></tr>
</table>
</td></tr></table>
</body></html>`;

const text = [
  `LoopCasts Weekly Runtime & EOL Report (${todayIso})`,
  '',
  ...results.map((r) => `${r.status.padEnd(4)}  ${r.component.padEnd(8)} ${r.pinned.padEnd(8)} — ${r.detail}`),
].join('\n');

return [
  {
    json: {
      hasAlerts,
      hasEol,
      checked_at: todayIso,
      to: 'alerts@loopcasts.test',
      subject,
      html,
      text,
      results,
    },
  },
];
