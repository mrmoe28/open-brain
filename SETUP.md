# Open Brain — Setup Guide

Your AI-readable second brain. Follow these steps once and you're live.

> **Using Claude Code?** Steps marked 🤖 can be handed off. Steps marked 👤 require you to act in a browser or paste credentials. See the [Claude Code prompt](#claude-code-prompt) at the bottom to automate everything after Step 2.

---

## 👤 Step 1 — Create a Supabase Project
*Must be done manually in your browser.*

1. Go to [supabase.com](https://supabase.com) → **New Project**
2. Choose your organization, give it a name (e.g. `open-brain`), set a strong DB password
3. Pick the region closest to you → **Create Project**
4. Wait ~2 minutes for it to spin up

---

## 👤 Step 2 — Run the Schema
*Must be done manually in the Supabase SQL Editor.*

1. In your Supabase project, go to **SQL Editor** (left sidebar)
2. Click **New query**
3. Copy the entire contents of `supabase/schema.sql` from this folder and paste it in
4. Click **Run**

You should see: `Success. No rows returned.`

This creates the `thoughts` table, vector index, and `search_thoughts` function.

---

## 👤 Step 3 — Get Your Supabase Credentials
*Must be done manually — you need these for the steps below.*

In your Supabase project → **Settings → API**, copy:

- **Project URL** → `https://YOUR_PROJECT_REF.supabase.co`
- **Reference ID** → found in Settings → General (e.g. `abcdefghij`)
- **service_role** secret → under "Project API keys"

> ⚠️ Keep the service_role key secret — it bypasses RLS.

---

## 🤖 Step 4 — Deploy the Edge Functions
*Claude Code can run these commands for you.*

### Install Supabase CLI (if you haven't)

```bash
npm install -g supabase
```

### Link your project

```bash
cd open-brain
supabase login
supabase link --project-ref YOUR_PROJECT_REF
```

### Deploy both functions

```bash
supabase functions deploy embed
supabase functions deploy capture
```

You should see `✓ Done` for each.

---

## 🤖 Step 5 — Install the MCP Server
*Claude Code can run these commands for you.*

```bash
cd open-brain/mcp-server
npm install
npm run build
```

This compiles the TypeScript and outputs `src/index.js`.

---

## 🤖 Step 6 — Configure Claude Desktop
*Claude Code can write this file for you — just provide your credentials.*

Open your Claude Desktop config file:

- **Mac**: `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Windows**: `%APPDATA%\Claude\claude_desktop_config.json`

Add the following inside the `"mcpServers"` block (create the block if it doesn't exist):

```json
{
  "mcpServers": {
    "open-brain": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/open-brain/mcp-server/src/index.js"],
      "env": {
        "SUPABASE_URL": "https://YOUR_PROJECT_REF.supabase.co",
        "SUPABASE_SERVICE_ROLE_KEY": "YOUR_SERVICE_ROLE_KEY_HERE"
      }
    }
  }
}
```

Replace:
- `/ABSOLUTE/PATH/TO/open-brain` with the actual path to this folder on your machine
- `YOUR_PROJECT_REF` with your Supabase reference ID
- `YOUR_SERVICE_ROLE_KEY_HERE` with your service_role secret

**Restart Claude Desktop** after saving.

---

## 👤 Step 7 — Verify It's Working
*Do this yourself in Claude Desktop after restarting.*

You should now see the Open Brain tools available. Test with:

> "Capture this thought: I'm building an Open Brain to store all my ideas and decisions."

Then:

> "Search my brain for notes about Open Brain"

If you get a confirmation and search results back, you're live.

---

## Claude Code Prompt

After completing Steps 1–3 manually, paste this into a Claude Code session to automate the rest. Replace the placeholder values with your real credentials.

```
I'm setting up an "Open Brain" second-brain system. The project folder is at:
[PASTE ABSOLUTE PATH TO open-brain FOLDER]

My Supabase credentials are:
- Project URL: https://[YOUR_PROJECT_REF].supabase.co
- Project Ref: [YOUR_PROJECT_REF]
- service_role key: [YOUR_SERVICE_ROLE_KEY]

My OS is: [Mac / Windows / Linux]

Please do the following:
1. Install the Supabase CLI if not already installed (npm install -g supabase)
2. Run: supabase link --project-ref [YOUR_PROJECT_REF] inside the open-brain folder
3. Deploy both Edge Functions: supabase functions deploy embed && supabase functions deploy capture
4. Run npm install && npm run build inside open-brain/mcp-server
5. Write the Claude Desktop MCP config to the correct path for my OS, adding the open-brain server with the credentials above
6. Confirm each step completed successfully
```

---

## Tools Available to Claude

| Tool | What it does |
|------|-------------|
| `capture_thought` | Save a thought, decision, insight, or note |
| `search_brain` | Semantic search — finds relevant thoughts by meaning |
| `list_recent` | Browse recently captured thoughts |
| `brain_stats` | Stats: breakdown by type, top people, top topics |

---

## Adding Slack Later

When you're ready to capture from Slack, just POST to your capture Edge Function:

```
POST https://YOUR_PROJECT_REF.supabase.co/functions/v1/capture
Authorization: Bearer YOUR_SERVICE_ROLE_KEY
Content-Type: application/json

{ "content": "your message here", "source": "slack" }
```

No changes needed to the DB schema or MCP server.

---

## Troubleshooting

**MCP server not showing in Claude Desktop**
- Make sure the path in `claude_desktop_config.json` is absolute (no `~` or relative paths)
- Confirm `npm run build` ran without errors
- Restart Claude Desktop fully (quit and reopen)

**Embedding errors**
- The `gte-small` model only runs in Supabase Edge Functions, not locally
- Make sure the `embed` function deployed successfully
- Check Supabase → Edge Functions → `embed` → Logs for errors

**"No thoughts found" on search**
- Lower the `similarity_threshold` (try 0.1)
- Make sure at least one thought has been captured with a successful embedding
