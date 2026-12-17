# ScopeFork

**[Open ScopeFork](https://scopefork.vercel.app) - no account required.**

A solo BriefReady Round 3 project by **Poojaa**.

ScopeFork helps freelancers, small agencies and reviewers turn an unclear client request into an editable project brief with exact source quotes, client questions and an approved launch checklist. The reviewer decides what to accept before copying the handover.

[Repository](https://github.com/poojaaxx/ScopeFork) · [Tested application source](https://github.com/poojaaxx/ScopeFork/tree/3bf9e4de0d2d60925644a73a54ddf6efc39e2d11)

## Try it in two minutes

1. Click **Try a capacity conflict**. The browser draft appears immediately; an optional Groq review runs in the background. The two capacity statements are quoted together, and neither disputed value is a launch item.
2. Choose **Use statement 1: The workshop has 20 places.**, then **Preview change** and **Approve & apply**.
3. In the waiting-list question, choose **Add client reply**. Enter `Invite the first person and confirm their place only after they accept.` Preview and approve it. **Client questions** also lists the open decisions.
4. In **Follow-up to this decision**, add `The invitation expires after 24 hours; invite the next person.` Preview and approve it.
5. Click **Copy brief** to inspect the handover. Both original capacity quotes remain as evidence; payments stay under Deferred.
6. Open **Decision history**. Find the invitation decision, choose **Undo decision**, inspect **Preview undo**, then **Confirm undo**.
7. Click **Copy brief** again. Look for one confirmed 20-place capacity and one reopened allocation question. The dependent expiry rule has left the active brief; the capacity evidence survives.

You can edit checklist wording or enter a different client answer before approval. Trying an example preserves anything already typed in **Client request**.

For a custom live check, paste:

> Build a volunteer signup page. Some volunteers need an orientation session.

Click **Review request**. You can edit the basic draft immediately. If **Live review ready** appears, choose **Inspect live review**. **Keep editing** preserves your current work; **Replace with live draft** explicitly discards that draft's edits, replies and history in favour of the candidate. Model wording can vary.

## Finished features

- Paste your own request or use the one-click workshop and capacity-conflict examples.
- Receive an editable **Basic review · processed in this browser** before waiting for Groq.
- Request an optional, validated live Groq review and inspect it before replacement.
- Explore a separately labelled fixed workshop sample through **Explore a sample draft**.
- Read the original request beside the draft, with source highlights and exact quotes.
- Separate Confirmed, Unclear, Missing, Deferred and Excluded findings.
- Keep deferred work and explicit exclusions outside the launch checklist.
- Flag vague terms and unspecified subset rules without inventing details.
- Review or remove uncertain passages and unverified suggestions.
- Flag supported numeric conflicts and retain both source statements after resolution.
- Ask scenario questions for implementation choices and direct questions for missing rules.
- Edit the title, overview, checklist wording, questions and proposed changes.
- Preview a question-specific client reply and apply it only after reviewer approval.
- Ask supported invitation-expiry or approval-no-response follow-ups, linked to the originating decision.
- Record each approved question, exact reply and before/after checklist wording in history.
- Preview targeted undo, reopen its question and remove dependent active follow-ups.
- Preserve unrelated approvals, manual edits and unapproved reply drafts during targeted undo.
- Copy the latest brief or open questions with evidence, approved replies and visible confirmation.
- Keep drafts usable during provider failures and rate limits; honour Retry-After for live retry.
- Ignore older request responses and protect edits from automatic live replacement.
- Show unsaved-work notices and request confirmation before leaving or refreshing.
- Support keyboard operation and layouts checked on desktop and at 390 × 844.

## Run locally

The final Round 3 version is on **main**, the default branch. **round3/decisions** is retained as the development branch. The tested application-source permalink above pins the verified version.

Use **Node.js 24.x** and npm. These commands are for PowerShell; use `npm` in place of `npm.cmd` on other systems.

```powershell
git clone https://github.com/poojaaxx/ScopeFork.git
cd ScopeFork
git checkout main
npm.cmd ci
npm.cmd run dev
```

Open **http://127.0.0.1:3000**. Port 3000 must be available. No Groq key is needed for the browser draft, reply approval, follow-ups, history, undo, copying or fixed sample. Without credentials, a live-configuration notice is expected; the browser draft remains available.

To enable optional live analysis, copy `.env.example` to `.env.local` in the project root and fill in these values:

```dotenv
GROQ_API_KEY=YOUR_GROQ_API_KEY
GROQ_MODEL=openai/gpt-oss-120b
```

Keep the key server-side and private; never use a `NEXT_PUBLIC_` variable for it. `.env.local` is ignored by Git. Restart the server after changing environment variables. Before live analysis the interface names Groq and invites redaction of confidential details. The app does not log request text or client replies.

### Checks and production build

```powershell
npm.cmd test
npm.cmd run test:e2e
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
npm.cmd start
```

Run the build before `start`, and stop the development server first if it occupies port 3000. Browser tests use **installed Google Chrome** (`channel: 'chrome'`) and clipboard permissions. Install Chrome if it is missing. Playwright starts the development server automatically or reuses a server on port 3000; ensure that server belongs to this checkout. Provider responses in the automated suites are controlled fixtures, not evidence of live model access.

## How it works

The deployed stack is Next.js 16, React 19 and TypeScript, with a Node.js API route. The OpenAI-compatible SDK calls **Groq**, at `https://api.groq.com/openai/v1`; the production model is **openai/gpt-oss-120b**. Zod validates structured output. Vitest covers unit/API behaviour; Playwright covers browser workflows.

| Implementation | Responsibility |
| --- | --- |
| `app/page.tsx` | Input, immediate workspace, background request identity/abort handling, candidate inspection, approval and clipboard controls. |
| `lib/basic-review.ts` | Conservative source-based browser findings; uncertain passages stay available for reviewer judgement. |
| `app/api/analyze/route.ts`, `lib/analyze.ts` | Input limits, server-only credentials, structured extraction, focused decision and semantic audit; safe provider errors. |
| `lib/brief.ts`, `lib/conflicts.ts` | Exact-quote and deferred/excluded guards; canonical quantity conflicts; stable findings, resolutions, history, targeted undo and export. |
| `lib/handover.ts`, `lib/follow-ups.ts` | Source-supported allocation questions and bounded follow-ups linked by decision ID. |
| `lib/sample.ts`, `tests/`, `e2e/` | Clearly labelled fixed sample and automated regressions. |

A pasted request first becomes a browser draft. The server independently validates model findings and verifies quoted text against the original source; quote presence alone cannot establish launch scope. On return, source-based conflict and handover checks also protect the live candidate. A client reply is previewed verbatim in the browser, then approval updates its linked item and records the exact reply. A supported follow-up records its parent decision. Undo restores the selected item and removes dependent active rules while retaining their history. Copy exports the current state.

A run identifier and abort controller reject stale responses. A successful background review only becomes a candidate: it cannot silently replace edits. A 429 preserves the draft and exposes a secondary retry countdown; editing and copying remain available.

## Evidence and limitations

Verification recorded for tested application commit `3bf9e4d`: **69 unit/API tests, 33 browser tests, lint, TypeScript and production build passed**. Local desktop and 390 × 844 journeys included actual clipboard reads; a genuine local Groq draft was explicitly accepted before exercising the Round 3 workflow. Controlled tests cover delayed success, 429s, stale responses, cancellation, duplicate passages, repeated approval/undo, false conflicts, settled/automatic rules and refresh.

Recorded public production checks were separate: signed-out access passed; the workshop browser journey retained one 20-place capacity and both quotes after undo, removed expiry and kept payments deferred. A volunteer request received HTTP 200 from Groq 120b, displayed the orientation eligibility question, and was explicitly accepted and copied. Public mobile workflow verification is not claimed. The final submission PDF is provided separately.

During documentation preparation, a clean no-key clone passed installation, 69 unit/API tests, lint, typecheck, build and a development/browser-copy smoke check on port 3001. The 33-test browser suite and public live journeys were not rerun.

- **Work is only in the current tab.** Cancel a refresh warning to keep editing. Confirming refresh clears the input, edits, replies and history. Copy before leaving; there is no autosave or account recovery.
- Numeric conflict detection supports simple integer statements with matching subject, unit and context. It is not a general contradiction engine.
- Browser analysis and follow-ups use conservative patterns. Follow-ups cover invitation/acceptance expiry and approval requests awaiting a response, with no recursive chain.
- Reviewers must judge ambiguous passages and verify model suggestions. ScopeFork does not independently confirm the client's intent.
- Groq requires credentials and available quota. Provider failure does not prevent use of the basic draft.
- No login, database, collaboration, email integration or sending of messages is implemented.

## Future work

1. **Recover work safely:** design opt-in local recovery with a clear privacy choice; verify restoration of edits/history and complete deletion.
2. **Broaden reliable decisions:** expand conflict and handover coverage using unseen-domain fixtures, with false-positive tests for unrelated units and contexts.
3. **Validate handover quality:** run a consent-based reviewer study comparing interpretation accuracy and question usefulness. No user-study results are claimed.
