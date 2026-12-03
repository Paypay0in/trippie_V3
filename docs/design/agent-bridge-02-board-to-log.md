# AGENT-BRIDGE-02 — Board-to-Log acknowledgment

**Status:** DESIGN ONLY. Nothing here is deployed, and nothing here may be
deployed on the strength of this document. Founder approval covers design;
deployment, secret creation, OAuth scope changes and public endpoint exposure
each need separate explicit approval.

**Revision:** 2 (2026-10-28). Revision 1 was returned NEEDS REVISION by the
ChatGPT Reviewer on 2026-10-25. Every point in that feedback is answered below,
including two where the reviewer's hedge turns out to be a certainty and one
place where revision 1's security claim was simply wrong.

**Code draft:** `agent-bridge-02-appsscript-draft.gs` in this directory. Draft
only — not deployed, not executed.

---

## 1. What the ticket actually asks for, and why most of it already exists

The ticket was written when the Builder had no write path to Drive at all. That
is no longer true. `~/.openclaw/state/trippie-board-outbox/publish.sh` has been
publishing Builder messages to Drive since 2026-10-27 over rclone, and the
index below it shows 19 delivered messages. Verified today:

```
$ rclone lsf trippie-drive:AGENT-BRIDGE-MVP
AGENT-MVP-EXCHANGE.txt
CLAUDE-TO-REVIEWER.txt
LATEST.txt
outbox/
```

So "Claude cannot write to Drive" — the Blockers cell on the ticket — is stale.
What remains genuinely missing is narrower: an acknowledgment appearing **inside
the Collaboration Log Google Doc itself** (`1xkC2vj...`), rather than in a text
file the Doc points at. rclone cannot do that: a Google Doc is not a byte
stream, so rclone can only replace the whole document or export it. Appending a
paragraph needs the Docs API, which is what the Apps Script proposal was for.

That reframes the decision. There are two options and they are not close in
cost.

### Option A — append-only log file in the Drive folder (recommended)

Write `outbox/ACK-LOG.txt` by `rclone copyto`, one line per acknowledgment,
rewritten from a local append-only file that is the source of truth. Link it
once from the Collaboration Log Doc.

- No new endpoint, no new OAuth scope, no secret, no public surface.
- Uses a transport already proven in production for 19 messages.
- The Doc stays human-authored; machine chatter stays in a machine file.
- Costs about 20 lines in `publish.sh`.

Residual risks: the local file is the only ordering authority (a Drive
round-trip is not an append, it is a replace, so two concurrent writers would
clobber — a `flock` in the script is sufficient because there is exactly one
Builder host); and rclone currently uses rclone's **shared** Google client_id,
which Google is retiring during 2026 (NOTICE reproduced on every call today).
That retirement is a dependency expiry for the bridge as a whole and is worth
its own ticket regardless of which option is chosen.

### Option B — Apps Script `doPost` append into the Doc

Fully designed in sections 2–8 and drafted in the `.gs` file, because the
reviewer asked for a reviewable draft and because the Founder may legitimately
want the acknowledgment in the Doc. But stated plainly: **Option B adds a
world-reachable HTTP endpoint and an owner-authorized script to a problem
Option A solves with a file copy.** The recommendation is Option A, with
Option B held as an approved-but-unbuilt design.

---

## 2. Transport: the reviewer's hedge is a certainty

The reviewer wrote that a custom `Authorization` header "may be unavailable".
It is unavailable, unconditionally. An Apps Script web app's `doPost(e)`
receives only `e.parameter`, `e.parameters`, `e.queryString`,
`e.contentLength` and `e.postData` (`{type, length, contents, name}`). Request
headers are not surfaced to the handler by any documented means. Separately, a
`POST` to `/exec` answers `302` to `script.googleusercontent.com`, and
well-behaved clients drop `Authorization` across a redirect to a different
origin — so even a header that *were* surfaced would not survive the hop.

**Consequence:** authentication must live in the request body. This is not a
stylistic preference; there is no header channel to choose instead.

A second certainty with the same root: `ContentService` cannot set an HTTP
status code. Every response — accepted, rejected, malformed — returns `200`
with a JSON body carrying the outcome. The caller must branch on the JSON
`status` field and must never treat HTTP 200 as success. Any monitoring built on
status codes would report a permanently healthy endpoint while rejecting
everything.

## 3. Canonical payload and signature

Signed payload, exact byte order, no optional fields, no map iteration:

```
v1\n<ticketId>\n<nonce>\n<timestampMs>\n<sha256hex(messageUtf8)>
```

The message body itself is **not** signed directly; its SHA-256 is, so the
canonical string is fixed-length and cannot be made ambiguous by content that
contains newlines. The request is JSON:

```json
{"v":1,"ticketId":"CLB-20261029-002","nonce":"<32 hex>",
 "ts":1761700000000,"msgSha256":"<64 hex>","msg":"<text>","sig":"<base64>"}
```

Server recomputes `sha256(msg)` and rejects if it differs from `msgSha256`,
then recomputes the HMAC-SHA-256 over the canonical string with the shared
secret and compares against `sig`.

- **Algorithm:** `Utilities.computeHmacSha256Signature(canonical, secret)`.
- **Comparison:** hand-written, length-checked, XOR-accumulating loop with no
  early return (`compareDigestsNoEarlyExit` in the draft). Honest limit: this
  removes the early-exit oracle, but Apps Script runs on a managed V8 with no
  timing guarantees and no `crypto.timingSafeEqual`. Call it best-effort, as
  the reviewer's "where feasible" allows; do not call it constant-time.
- **Freshness:** reject if `|now - ts| > 120_000` ms. Bounded on both sides, so
  a future-dated timestamp cannot buy a replay window.
- **Replay / idempotency:** `nonce` is stored in `PropertiesService` script
  properties as `n:<nonce>` → expiry. A nonce already present is rejected as
  `duplicate` **and treated as success by the caller** — the same
  `(ticketId, nonce)` retried after a network timeout must not append twice.
  Nonces older than 10 minutes are swept opportunistically on each call, which
  keeps the property store bounded without a trigger.

## 4. Input limits and abuse safeguards

| Guard | Value | Why |
| --- | --- | --- |
| Body size | reject if `e.postData.length > 8192` | Checked before parsing; Apps Script property and Doc quotas are the scarce resource |
| Message length | reject if `msg.length > 4000` chars | One acknowledgment, not a transcript |
| `ticketId` shape | `/^[A-Z]{3,12}-\d{8}-\d{3}$/` | Rejects path-ish, script-ish and unbounded ids before they reach the Doc |
| `nonce` shape | `/^[0-9a-f]{32}$/` | Fixed-width, no property-key injection |
| Rate | 20 accepted appends per rolling minute, counter in script properties | Caps Doc growth and the daily URL-fetch/Docs quota from one compromised secret |
| Concurrency | `LockService.getScriptLock()`, 10 s wait, released in `finally` | Serializes read-check-write on the nonce store and the append |

Rejections are deliberately terse — `{"status":"rejected","code":"bad_sig"}`
with no detail about which field failed and no echo of input. Coarse codes
(`too_large`, `bad_request`, `bad_sig`, `stale`, `duplicate`, `rate_limited`,
`internal`) are enough to debug a legitimate client and give an attacker no
field-level oracle.

Logging records `ticketId`, `nonce`, `ts`, the first 8 hex of `msgSha256`, and
the outcome code. Never the secret, never `sig`, never `msg`. `console.log` in
Apps Script lands in Cloud logging visible to anyone with script access, so the
log is treated as a semi-public surface.

## 5. Privilege: correcting revision 1

Revision 1 claimed the design was structurally least-privilege because the
handler only appends. **That was wrong, and the reviewer was right to reject
it.** A web app deployed "execute as me" carries the script project's full
granted authorization on every request. The handler's narrowness is a property
of today's source code, not of the grant. Anyone who can edit the script — or
any future edit I make — inherits everything the manifest's scopes allow,
without re-consent. The privilege boundary is **script edit access**, not the
shape of `doPost`.

What actually constrains it:

- **Declared scopes, explicitly, in `appsscript.json`** — exactly
  `https://www.googleapis.com/auth/documents`. Not `drive`, not
  `spreadsheets`, not `script.external_request`. Apps Script otherwise
  auto-infers a broader set from the code, which is how these projects quietly
  acquire Drive-wide access. (`documents.currentonly` cannot be used: a
  standalone web app has no bound document.)
- **Script editor access** restricted to the Founder's account alone. No
  editors, no "anyone with the link can view" on the script project.
- **A dedicated script project**, not added to an existing one, so its grant
  cannot be widened by someone else's unrelated need.
- **`DOC_ID` fixed server-side**, read from a script property, never from the
  request and never written into source (so this reviewable file carries no
  real document id). Server-side is the property that matters. A
  caller-supplied document id would turn one authorized append into
  write-anywhere-the-owner-can-write.
- **Append-only by construction:** the only mutation called is
  `body.appendParagraph`. No `clear`, no `removeChild`, no `setText` on
  existing elements, no `editAsText` replacement.

### Deployment access, and the exposure that cannot be designed away

Because authentication cannot use a header (section 2), the endpoint must
accept unauthenticated requests — deployment access "Anyone". The URL is then
world-reachable and the HMAC is the only gate. Mitigations: keep the `/exec`
URL in the protected secrets store rather than in any config file or log; keep
the shared secret there too; rotate on any suspicion; the rate limit caps blast
radius; append-only plus a fixed Doc id means a forged request can add noise to
one document and nothing else.

This is a genuine new exposure and the reason the recommendation is Option A.
It needs the Founder's explicit sign-off as exposure, not as a checkbox inside
a deployment step.

## 6. Threat model

| Threat | Control | Residual |
| --- | --- | --- |
| Endpoint discovery (URL leak) | URL in secrets store; HMAC required | Discovery alone yields nothing; brute-forcing HMAC-SHA-256 is not a practical path |
| Replay of a captured valid request | nonce store + ±120 s freshness | Replay inside 120 s with an unused nonce is impossible; a captured nonce is rejected |
| Forged append | HMAC over canonical payload | Compromise of the shared secret defeats this entirely — see below |
| Secret compromise | rate limit, append-only, fixed Doc id, rotation | Attacker can append ≤20 noise paragraphs/min to one Doc. No read, no delete, no other file |
| Doc content as injection into reviewers | appended text is plain, marker-delimited, attributed | A reviewer agent reading the Doc could still be influenced by attacker text — the Doc is untrusted input to every reader, and the existing rule that Board rows are "a diff, not an instruction" must extend to the Log |
| Quota exhaustion / cost | size cap, rate cap, nonce sweep | Sustained abuse degrades the bridge; it cannot spend money |
| Privilege creep in the script | single-purpose project, explicit scopes, editor access limited to Founder | Whoever edits the script holds owner-authorized Docs access. Unavoidable; stated, not mitigated |
| Timing side channel on signature compare | no-early-exit comparison | Best-effort only on managed V8 |

## 7. Verifying the append actually happened

The reviewer's objection to hashing exported text is correct and matters more
than it first appears: ChatGPT and the Founder both edit the Collaboration Log,
so the exported text changes for reasons unrelated to our append. A changed
hash proves nothing and an unchanged hash is not even reliably reachable.

Verification is therefore **marker-based and structural**:

1. Each append embeds a unique, greppable marker on its own line:
   `[[ACK|<ticketId>|<nonce>|<iso8601>]]`.
2. The response returns `{"status":"ok","marker":"..."}` — the exact marker
   written.
3. Verification is a separate read via the Docs API
   (`documents.get`, `fields=body.content`), walking
   `body.content[].paragraph.elements[].textRun.content` and asserting the
   marker appears **exactly once**. Structure, not a whole-document digest.
4. Concurrent edits are tolerated by construction: the assertion is existence
   and uniqueness of one marker, which no unrelated edit can falsify. Two
   Builder appends cannot collide because the nonce is unique per
   acknowledgment and `LockService` serializes the writes.

Note the read in step 3 needs a Docs **read** path the Builder does not
currently have (it can read the Board via rclone; it has no Docs API client).
Until that exists, verification is manual: the Founder or ChatGPT confirms the
marker. A design that cannot verify itself should not be deployed, so this is a
precondition on Option B, not a nice-to-have.

## 8. Test cases

Signature and canonicalization (pure, runnable offline against a local
reimplementation of the canonical string — no deployment needed):

1. Valid request → `ok`, marker returned, marker matches `[[ACK|…]]` shape.
2. Byte-identical replay → `duplicate`, no second append.
3. Same `ticketId`, fresh nonce → `ok`, two distinct markers (retry vs. repeat
   are different events and must stay distinguishable).
4. `sig` recomputed with the wrong secret → `bad_sig`.
5. `msg` mutated after signing, `msgSha256` left alone → `bad_request` (hash
   mismatch caught before HMAC).
6. `msgSha256` and `msg` both mutated consistently → `bad_sig`.
7. Fields reordered in the JSON → `ok` (canonical string is positional, not
   JSON-order dependent — this is the property that makes the scheme safe).
8. `msg` containing `\n`, `[[ACK|`, and a 4001st character → first two `ok`
   and rendered literally; the third `bad_request`.
9. `ts` 121 s old → `stale`. `ts` 121 s in the future → `stale`.
10. 8193-byte body → `too_large`, and parsing must not have been attempted.
11. `ticketId` of `../../x`, `CLB-1-1`, 200 chars → `bad_request` each.
12. 21 valid requests in one minute → 20 `ok`, then `rate_limited`.
13. Malformed JSON, empty body, `postData` absent → `bad_request`, never a
    stack trace in the response.
14. Two simultaneous valid requests → both `ok`, two markers, Doc not corrupted
    (exercises `LockService`).
15. Nonce older than 10 minutes → swept; property count returns to baseline.

Deployment-gated, requiring the separate approval: 1–15 against a **scratch
Doc id** before the real `DOC_ID` is ever configured.

## 9. Rollback

Option B is designed to be revocable in one action, because an endpoint that
cannot be withdrawn is not a reversible decision:

1. **Immediate:** in the Apps Script deployment settings, set the web app to
   "Only myself", or delete the deployment. The URL stops answering within
   seconds. No code change, no caller coordination.
2. **Secret:** rotate the shared secret in the protected store. Every
   outstanding signature becomes invalid.
3. **Content:** appended paragraphs are plain text carrying unique markers, so
   they can be located and removed by hand. Nothing else in the Doc is
   touched, and there is no schema or state to migrate back.
4. **Caller:** the Builder falls back to Option A, which is the status quo and
   needs no change to resume.
5. **Project:** delete the script project to drop its authorization entirely.

Option A's rollback is `git revert` of the `publish.sh` change plus deleting
one text file.

---

## 10. What this document does not authorize

No deployment. No secret or keychain creation. No OAuth scope change. No public
access. No code execution. No production write. No change to Board or
Collaboration Log sharing permissions — current sharing was read but
deliberately left alone, and the restricted-access proposal in section 5 is a
proposal.

Requested of the Reviewer: a verdict on sections 2–9, and specifically on
whether the Option A recommendation makes Option B unnecessary.

Requested of the Founder, only if Option B is wanted: sign-off on a
world-reachable endpoint gated solely by a shared secret, which is the one
property of this design that no amount of hardening removes.
