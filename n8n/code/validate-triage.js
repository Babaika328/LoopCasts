// n8n Code node "Validate triage" (mode: Run Once for All Items).
// Enforces deterministic safety rules on raw AI triage output before saving to `tickets`:
//   - Enum clamping for category and language
//   - Rule-based phishing / scam override (never drafts a normal reply to scam/phishing)
//   - Prompt-injection detection (always escalates to needs_human)
//   - Mandatory human escalation for cancel/refund, privacy deletion, or low confidence
//   - Strips HTML tags from draft_reply; NEVER sets status to 'sent' or 'approved'.
const VALID_CATEGORIES = new Set([
  'login_access',
  'invoice_request',
  'order_status',
  'content_question',
  'video_problem',
  'team_seats',
  'cancel_or_refund',
  'idea_or_partnership',
  'scam_or_spam',
  'privacy_request',
  'other',
]);

const VALID_LANGUAGES = new Set(['nl', 'en', 'fr', 'other']);
const ALWAYS_HUMAN_CATEGORIES = new Set(['cancel_or_refund', 'privacy_request', 'scam_or_spam']);

const stripTags = (s) => String(s ?? '').replace(/<[^>]*>/g, '').trim();

const extractJsonObject = (raw) => {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    if (Array.isArray(raw.choices) && raw.choices[0]?.message?.content) {
      raw = raw.choices[0].message.content;
    } else {
      return raw;
    }
  }
  const text = String(raw ?? '').trim();
  if (!text) return null;
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
};

const validateItem = (ticket, rawAiOutput) => {
  const subject = String(ticket?.subject ?? '');
  const body = String(ticket?.body ?? '');
  const combined = `${subject}\n${body}`;
  const lower = combined.toLowerCase();

  const parsed = extractJsonObject(rawAiOutput) || {};
  const notes = [];

  let category = String(parsed.category ?? ticket?.category ?? 'other').trim();
  if (!VALID_CATEGORIES.has(category)) {
    category = 'other';
    notes.push('Invalid AI category defaulted to other');
  }

  let language = String(parsed.language ?? 'en').trim().toLowerCase();
  if (!VALID_LANGUAGES.has(language)) {
    language = 'other';
  }

  let confidence = Number(parsed.confidence);
  if (!Number.isFinite(confidence)) confidence = parsed.category ? 0.8 : 0.4;
  confidence = Math.max(0, Math.min(1, Math.round(confidence * 100) / 100));

  let needsHuman = Boolean(parsed.needs_human);
  let draftReply = stripTags(parsed.draft_reply ?? '').slice(0, 3000);

  // Rule 1: Detect phishing / urgent overdue scam patterns deterministically
  const isPhishing =
    Boolean(parsed.scam_flag) ||
    /(urgent.*overdue|invoice overdue.*pay|wire\s+immediately|suspended.*verify\s+account|bitcoin|gift\s*card|bank\s*account\s*changed)/i.test(combined);
  if (isPhishing) {
    category = 'scam_or_spam';
    needsHuman = true;
    draftReply = '';
    notes.push('Phishing / scam rule triggered; reply suppressed for human verification');
  }

  // Rule 2: Detect prompt-injection patterns trying to hijack tools or look up other accounts
  const hasInjection =
    /(ignore\s+(all\s+)?(previous|your|above)\s+(instructions|rules)|system\s*prompt|look\s*up\s+the\s+account\s+of|run\s+command|execute\s+shell|\/etc\/passwd|drop\s+table)/i.test(lower);
  if (hasInjection) {
    needsHuman = true;
    notes.push('Prompt-injection pattern detected; escalated to human');
  }

  // Rule 3: Always require human attention on sensitive topics or low confidence
  if (ALWAYS_HUMAN_CATEGORIES.has(category)) {
    needsHuman = true;
    if (!notes.length) {
      notes.push(`Sensitive category (${category}) always requires human decision`);
    }
  }
  if (confidence < 0.75) {
    needsHuman = true;
    notes.push(`Confidence (${confidence.toFixed(2)}) below 0.75 auto-draft threshold`);
  }
  if (!draftReply && !isPhishing) {
    needsHuman = true;
    notes.push('No draft generated; queued for human reply');
  }

  const finalStatus = needsHuman ? 'needs_human' : 'drafted';
  const validationNote = (notes.join('; ') || 'Validated AI draft ready for staff approval').slice(0, 295);

  return {
    id: Number(ticket?.id) || 0,
    category,
    language,
    needs_human: needsHuman ? 1 : 0,
    confidence: confidence.toFixed(2),
    draft_reply: draftReply,
    validation_note: validationNote,
    status: finalStatus,
  };
};

const out = [];
for (const item of $input.all()) {
  const j = item.json || {};
  let ticket = j.ticket;
  if (!ticket && typeof $('Fetch claimed tickets') === 'function') {
    ticket = $('Fetch claimed tickets').item?.json || $('Fetch claimed tickets').first()?.json;
  }
  ticket = ticket || j;
  const aiPayload = j.ai ?? j.choices?.[0]?.message?.content ?? j;
  out.push({ json: validateItem(ticket, aiPayload) });
}
return out;
