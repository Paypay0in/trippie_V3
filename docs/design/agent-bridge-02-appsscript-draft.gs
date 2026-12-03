/**
 * AGENT-BRIDGE-02 — Board-to-Log acknowledgment endpoint.
 * DRAFT FOR REVIEW ONLY. Not deployed. Not executed. No secret exists yet.
 *
 * Companion to docs/design/agent-bridge-02-board-to-log.md (revision 2).
 * This file implements Option B of that document. Option A (an append-only
 * text file copied with rclone, no endpoint at all) is the recommendation;
 * this draft exists because the Reviewer asked for reviewable code and
 * because the Founder may still want the acknowledgment inside the Doc.
 *
 * Deployment is NOT authorized. Before any deployment the following must each
 * be separately approved: creating SHARED_SECRET, setting DOC_ID to the real
 * Collaboration Log, and exposing the web app with access "Anyone".
 *
 * Required appsscript.json — scopes are declared explicitly so Apps Script
 * does not auto-infer a broader set:
 *
 *   {
 *     "timeZone": "America/Los_Angeles",
 *     "exceptionLogging": "STACKDRIVER",
 *     "runtimeVersion": "V8",
 *     "oauthScopes": ["https://www.googleapis.com/auth/documents"],
 *     "webapp": { "executeAs": "USER_DEPLOYING", "access": "ANYONE_ANONYMOUS" }
 *   }
 */

// ---------------------------------------------------------------------------
// Configuration. Both values are read from script properties, never from the
// request, and never hardcoded in source.
//
//   DOC_ID        target Doc. Fixed server-side on purpose: a caller-supplied
//                 document id would turn one authorized append into
//                 write-anywhere-the-owner-can-write. Point this at a scratch
//                 Doc for the whole test matrix; the real Log id is the last
//                 thing configured, after a separate approval.
//   SHARED_SECRET HMAC key. Does not exist yet.
// ---------------------------------------------------------------------------
var PROP_DOC_ID = 'DOC_ID';
var PROP_SECRET = 'SHARED_SECRET';

var MAX_BODY_BYTES = 8192;   // checked before JSON.parse
var MAX_MSG_CHARS = 4000;
var FRESHNESS_MS = 120 * 1000;
var NONCE_TTL_MS = 10 * 60 * 1000;
var RATE_LIMIT_PER_MIN = 20;
var LOCK_WAIT_MS = 10 * 1000;

var RE_TICKET = /^[A-Z]{3,12}-\d{8}-\d{3}$/;
var RE_NONCE = /^[0-9a-f]{32}$/;
var RE_SHA256 = /^[0-9a-f]{64}$/;

/**
 * ContentService cannot set an HTTP status code. Every response is 200 with
 * the outcome in the JSON body. A caller MUST branch on `status` and must
 * never treat HTTP 200 as success; monitoring built on status codes would
 * report a permanently healthy endpoint while rejecting everything.
 *
 * Rejections carry a coarse code only — no field-level detail, no echo of
 * input — so a forger learns nothing about which check failed.
 */
function reply_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function rejected_(code) {
  return reply_({ status: 'rejected', code: code });
}

function doGet() {
  // No read surface. Discovery of the URL must yield nothing.
  return rejected_('bad_request');
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  var holdingLock = false;
  try {
    // --- size, before parsing ------------------------------------------------
    if (!e || !e.postData || typeof e.postData.contents !== 'string') {
      return rejected_('bad_request');
    }
    if (e.postData.length > MAX_BODY_BYTES) {
      // Deliberately returns without parsing: the parse is the expensive step.
      log_('-', '-', 0, '-', 'too_large');
      return rejected_('too_large');
    }

    var req;
    try {
      req = JSON.parse(e.postData.contents);
    } catch (parseErr) {
      return rejected_('bad_request');
    }
    if (!req || typeof req !== 'object') return rejected_('bad_request');

    // --- shape ---------------------------------------------------------------
    if (req.v !== 1) return rejected_('bad_request');
    if (typeof req.ticketId !== 'string' || !RE_TICKET.test(req.ticketId)) {
      return rejected_('bad_request');
    }
    if (typeof req.nonce !== 'string' || !RE_NONCE.test(req.nonce)) {
      return rejected_('bad_request');
    }
    if (typeof req.msgSha256 !== 'string' || !RE_SHA256.test(req.msgSha256)) {
      return rejected_('bad_request');
    }
    if (typeof req.ts !== 'number' || !isFinite(req.ts)) {
      return rejected_('bad_request');
    }
    if (typeof req.msg !== 'string' || req.msg.length === 0 ||
        req.msg.length > MAX_MSG_CHARS) {
      return rejected_('bad_request');
    }
    if (typeof req.sig !== 'string' || req.sig.length === 0) {
      return rejected_('bad_request');
    }

    // --- freshness, bounded on both sides ------------------------------------
    // A future-dated timestamp must not buy a longer replay window.
    var now = Date.now();
    if (Math.abs(now - req.ts) > FRESHNESS_MS) {
      log_(req.ticketId, req.nonce, req.ts, req.msgSha256, 'stale');
      return rejected_('stale');
    }

    // --- body integrity, before any HMAC work --------------------------------
    // Cheap check that also keeps the canonical string fixed-length: the
    // message is never signed directly, only its digest is.
    var actualSha = sha256Hex_(req.msg);
    if (actualSha !== req.msgSha256) {
      log_(req.ticketId, req.nonce, req.ts, req.msgSha256, 'bad_request');
      return rejected_('bad_request');
    }

    var props = PropertiesService.getScriptProperties();
    var secret = props.getProperty(PROP_SECRET);
    var docId = props.getProperty(PROP_DOC_ID);
    if (!secret || !docId) {
      // Unconfigured must fail closed, and must not be distinguishable from a
      // signature failure by a caller who is guessing.
      log_(req.ticketId, req.nonce, req.ts, req.msgSha256, 'internal');
      return rejected_('internal');
    }

    // --- signature -----------------------------------------------------------
    var canonical = canonicalString_(req.ticketId, req.nonce, req.ts, req.msgSha256);
    var expected = Utilities.base64Encode(
      Utilities.computeHmacSha256Signature(canonical, secret));
    if (!compareDigestsNoEarlyExit_(expected, req.sig)) {
      log_(req.ticketId, req.nonce, req.ts, req.msgSha256, 'bad_sig');
      return rejected_('bad_sig');
    }

    // --- serialize everything that reads-then-writes shared state ------------
    if (!lock.tryLock(LOCK_WAIT_MS)) {
      log_(req.ticketId, req.nonce, req.ts, req.msgSha256, 'rate_limited');
      return rejected_('rate_limited');
    }
    holdingLock = true;

    sweepNonces_(props, now);

    // --- replay / idempotency ------------------------------------------------
    // A duplicate is reported as `duplicate`, and the caller treats that as
    // success: the same (ticketId, nonce) retried after a network timeout must
    // not append twice. A fresh nonce with the same ticketId is a different
    // event and does append again — retry and repeat stay distinguishable.
    var nonceKey = 'n:' + req.nonce;
    if (props.getProperty(nonceKey)) {
      log_(req.ticketId, req.nonce, req.ts, req.msgSha256, 'duplicate');
      return reply_({ status: 'duplicate' });
    }

    if (!rateAllow_(props, now)) {
      log_(req.ticketId, req.nonce, req.ts, req.msgSha256, 'rate_limited');
      return rejected_('rate_limited');
    }

    // --- the one mutation ----------------------------------------------------
    var marker = '[[ACK|' + req.ticketId + '|' + req.nonce + '|' +
      new Date(now).toISOString() + ']]';

    // Append-only by construction: appendParagraph and nothing else. No clear,
    // no removeChild, no setText on existing elements.
    var body = DocumentApp.openById(docId).getBody();
    body.appendParagraph(req.msg);
    body.appendParagraph(marker);

    // Recorded only after the append succeeds, so a failed append does not
    // burn the nonce and block the retry.
    props.setProperty(nonceKey, String(now + NONCE_TTL_MS));

    log_(req.ticketId, req.nonce, req.ts, req.msgSha256, 'ok');
    return reply_({ status: 'ok', marker: marker });

  } catch (err) {
    // Never return a stack trace or a message: it would leak script internals
    // and give a prober a field-level oracle.
    try { console.log('internal error: ' + (err && err.name)); } catch (ignored) {}
    return rejected_('internal');
  } finally {
    if (holdingLock) {
      try { lock.releaseLock(); } catch (ignored) {}
    }
  }
}

/**
 * Exact byte order, no optional fields, no map iteration. Positional, so the
 * JSON field order on the wire cannot change what was signed, and no field
 * value containing a newline can shift the meaning of another field — every
 * component is fixed-width or regex-constrained before this is called.
 *
 *   v1\n<ticketId>\n<nonce>\n<timestampMs>\n<sha256hex(msg)>
 */
function canonicalString_(ticketId, nonce, ts, msgSha256) {
  return ['v1', ticketId, nonce, String(ts), msgSha256].join('\n');
}

function sha256Hex_(text) {
  var bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  var hex = '';
  for (var i = 0; i < bytes.length; i++) {
    // Apps Script bytes are signed; mask before formatting.
    var b = (bytes[i] + 256) % 256;
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return hex;
}

/**
 * Length-checked, XOR-accumulating comparison with no early return.
 *
 * Honest limit, as the Reviewer's "where feasible" allows: this removes the
 * early-exit oracle, but Apps Script runs on a managed V8 with no timing
 * guarantees and no crypto.timingSafeEqual. Best-effort. Do not call it
 * constant-time.
 */
function compareDigestsNoEarlyExit_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;   // length is not secret: it is fixed
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= (a.charCodeAt(i) ^ b.charCodeAt(i));
  }
  return diff === 0;
}

/**
 * Opportunistic sweep, so the property store stays bounded without a trigger.
 * Called under the script lock.
 */
function sweepNonces_(props, now) {
  var all = props.getProperties();
  for (var key in all) {
    if (key.indexOf('n:') !== 0) continue;
    var expiry = Number(all[key]);
    if (!isFinite(expiry) || expiry <= now) {
      props.deleteProperty(key);
    }
  }
}

/**
 * Rolling-minute counter. Caps Doc growth and the daily Docs quota from a
 * single compromised secret. Called under the script lock.
 */
function rateAllow_(props, now) {
  var bucket = Math.floor(now / 60000);
  var key = 'r:' + bucket;
  var count = Number(props.getProperty(key) || '0');
  if (!isFinite(count)) count = 0;
  if (count >= RATE_LIMIT_PER_MIN) return false;
  props.setProperty(key, String(count + 1));
  // Drop the previous bucket; two keys is the whole footprint.
  props.deleteProperty('r:' + (bucket - 2));
  return true;
}

/**
 * console.log in Apps Script lands in Cloud logging visible to anyone with
 * script access, so this is treated as a semi-public surface: ticketId, nonce,
 * ts, the first 8 hex of the digest, and the outcome. Never the secret, never
 * sig, never msg.
 */
function log_(ticketId, nonce, ts, msgSha256, outcome) {
  var shaPrefix = (typeof msgSha256 === 'string') ? msgSha256.slice(0, 8) : '-';
  console.log([outcome, ticketId, nonce, String(ts), shaPrefix].join(' '));
}
