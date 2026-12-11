# ScopeFork

A solo BriefReady Round 2 prototype for freelancers and small agencies. Turn a client request into an editable, evidence-backed brief, identify the decision that changes implementation, and approve clarifications before they enter the launch checklist.

Live prototype: https://scopefork.vercel.app

## Run locally

Use Node.js 24 and open a PowerShell terminal in the project folder:

```powershell
npm.cmd ci
Copy-Item .env.example .env.local
```

Set the following locally in `.env.local`, using your own Groq key:

```dotenv
GROQ_API_KEY=your_groq_api_key_here
GROQ_MODEL=openai/gpt-oss-20b
```

Both variables are required. `OPENAI_API_KEY` is not used. Never add a `NEXT_PUBLIC_` prefix to the key. `.env.local` is ignored by Git and excluded from deployment uploads.

```powershell
npm.cmd run dev
```

Open http://127.0.0.1:3000. Restart after changing environment variables. For a production run, use `npm.cmd run build`, then `npm.cmd start`.

## Review workflow

1. Read the Groq privacy notice, then paste a request and choose **Review request**, or choose **Try workshop example** to run that example in one action. Typed text stays safe while exploring the example or fixed preview.
2. Compare exact source passages beside editable Confirmed, Unclear and Missing findings. Deferred work and exclusions stay outside the launch checklist.
3. Review the model-selected priority decision. Alternative workflows use a scenario with two hypothetical outcomes. Missing details and vague qualifiers use direct questions. The audit checks facts across the original request. Answered duplicates are removed; a filtered scenario on a surviving open finding gets a grounded direct follow-up. Unverified evidence gets a reviewer check instead of an invented client question.
4. Edit the title, overview, findings and questions. **Copy brief** and **Copy questions** include the latest edits and show confirmation.
5. Choose **Add client reply**, enter the answer, inspect the before/after preview, edit the proposed wording if needed, then **Approve & apply**. Focus moves to the exact updated checklist item. Only the relevant stable item ID changes; original evidence, the exact reply and unrelated manual edits remain intact.

Drafts and replies remain in the current browser tab's memory. Refreshing clears them. Replies are not sent to the model. Copy questions to share them yourself; the app has no email integration.

Every review immediately creates **Basic review · processed in this browser** from the submitted text, then starts one live Groq analysis in the background. Conservative language rules retain exact quotes, separate deferred scope, flag vague wording and ask which cases qualify for an unspecified subset rule. Unknown passages remain for reviewer judgement. This is not model analysis and cannot interpret every workflow. Editing, reply approval and copying work while the live response is pending or rate-limited. **Live review ready** offers a read-only inspection of the candidate; replacement requires approval. A 429 keeps the existing draft and honours Retry-After. Starting another request or the fixed preview cancels the previous browser fetch and ignores any late response.

**Explore a sample draft** is a separately labelled fixed workshop fixture. It makes no model call and is never substituted for the submitted request.

## Analysis and privacy

- The Node.js API keeps the Groq key server-side, validates input and disables response caching.
- Groq Chat Completions performs structured extraction, a focused decision review and an independent semantic audit. Supported models use strict JSON schemas. If Groq rejects a generation, one fresh JSON-mode attempt is allowed, with the same Zod validation. Rejected output is never accepted.
- Exact quotes must occur in the source. Surrounding-sentence checks keep deferred/negative scope out of confirmed launch scope. The audit needs an exact answer quote before closing an open question.
- Rate limits return immediately to the browser, preserving the provider's Retry-After interval. Local basic review stays editable while a secondary live retry counts down; no automatic retry is sent.
- The application does not log request text, replies, credentials or SDK payloads, and does not persist client content. Requests and candidate findings are sent to Groq; the provider's own retention policy applies.
- Semantic correctness still depends on the model. The reviewer must verify the draft before sharing it.

References: [Next.js Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers), [Groq structured outputs](https://console.groq.com/docs/structured-outputs).

## Checks

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
npm.cmd run test:e2e
```

Unit/API tests cover evidence, scope boundaries, malformed output, question contracts, answered-decision evidence, provider errors, retry timing, stable IDs, qualifier handling and edit preservation. Their provider responses are mocks, not live analysis.

Playwright uses installed Google Chrome (`channel: 'chrome'`). It tests editing, reply preview/approval, clipboard contents, retry handling, mobile overflow and the Groq countdown. Browser API fixtures are explicitly mocked and are separate from live-provider checks.

The regression suite covers unanswered findings without questions, filtered scenarios, questions duplicating confirmed facts, one-click examples, typed-input preservation, empty and settled drafts, keyboard focus, mobile layout, provider failure and the edit/approve/copy flow. Live-provider browser checks are recorded separately from mocked tests. Real mobile hardware and screen readers have not been tested.

## Vercel configuration

Import the repository as a Next.js project using Node.js 24. Configure `GROQ_API_KEY` as a sensitive server-side Production environment variable and `GROQ_MODEL` as `openai/gpt-oss-20b`. The build command is `npm run build`. No local `.env` file is uploaded.

The competition PDF and submission form are outside this repository workflow.
