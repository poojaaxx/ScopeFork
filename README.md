# ScopeFork

A solo BriefReady Round 2 prototype that turns a client's project request into an editable brief, with source quotes and questions about unresolved decisions. Review a client reply, approve the change, and copy the updated brief.

**Try it:** [scopefork.vercel.app](https://scopefork.vercel.app)

## Run locally

Requires **Node.js 24**. Open PowerShell in the project folder and install dependencies:

```powershell
npm.cmd ci
```

Create `.env.local` in the project root, or update your existing file:

```dotenv
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=openai/gpt-oss-120b
```

Keep the key private. `.env.local` is ignored by Git.

Start the app:

```powershell
npm.cmd run dev
```

Open **http://127.0.0.1:3000**. Restart the server after changing environment variables.

Paste a request and click **Review request**, or choose **Try workshop example**. A basic review appears immediately while live Groq analysis runs in the background. You can edit and copy without waiting; applying a live result or client reply requires approval.
