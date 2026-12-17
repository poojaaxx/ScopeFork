# ScopeFork

ScopeFork helps freelancers turn an unclear client request into an editable project brief. It flags conflicting requirements, suggests questions to ask the client, and records the answers the reviewer approves.

**[Try ScopeFork live](https://scopefork.vercel.app/) · No account required**

Built by Poojaa · Team 1x Engineer

## Try it in two minutes

1. Click **Try a capacity conflict**. The example client request describes a workshop booking page; ScopeFork produces its project brief. Find the quotes “The workshop has 20 places.” and “The same workshop has 30 places.” Neither disputed value is confirmed yet.
2. Click **Use statement 1: The workshop has 20 places.**, then **Preview change** and **Approve & apply**.
3. On the waiting-list question, click **Add client reply** and enter: “Invite the first person and confirm their place only after they accept.” Click **Preview change**, then **Approve & apply**.
4. Under **Follow-up to this decision**, click **Add client reply** and enter: “If the invitation expires, invite the next person on the waiting list.” Click **Preview change**, then **Approve & apply**.
5. Open **Decision history**. Select the invitation decision containing your “Invite the first person…” reply, rather than the capacity or expiry decision. Click **Undo decision**, inspect **Preview undo**, then **Confirm undo**. Click **Copy brief**. The allocation question reopens, the dependent expiry rule disappears, and the approved 20-place capacity appears once with both original quotes.

## Run locally

Requires Git, Node.js **24.x** and npm. Previously tested versions: Node.js **24.14.0** and npm **11.9.0**.

```bash
git clone --branch main https://github.com/poojaaxx/ScopeFork.git
cd ScopeFork
npm ci
npm run dev
```

Open **http://127.0.0.1:3000** with port 3000 available. The basic browser review and capacity-conflict walkthrough work without a Groq key. A live-configuration notice does not prevent editing, approval, undo or copying.

## Optional live Groq review

Judges on the hosted site can try live review without supplying credentials. Paste a request and click **Review request**.

For local live analysis, create `.env.local` in the project root:

```dotenv
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=openai/gpt-oss-120b
```

Keep the key private; `.env.local` is ignored by Git. Restart the dev server after changing it.

When **Live review ready** appears, choose **Inspect live review**. **Keep editing** preserves your working draft. **Replace with live draft** discards its edits, approved replies and history and loads the candidate. Live results never replace work automatically.

## Verification and keeping your work

Recorded results: **69 unit/API tests**, **33 browser tests**, lint, TypeScript and production build passed. Separate signed-out production checks verified the capacity-conflict/undo workflow and genuine Groq HTTP 200 analysis with `openai/gpt-oss-120b`, followed by live-draft acceptance and an actual clipboard read. These are previously recorded checks.

Click **Copy brief** before refreshing or closing the tab because the draft is held in that tab; confirming refresh clears it.
