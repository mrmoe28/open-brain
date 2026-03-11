# Open Brain — ChatGPT Custom GPT Setup

## Step 1: Create the GPT

Go to [ChatGPT](https://chat.openai.com) → click your profile → **My GPTs** → **Create a GPT**

---

## Step 2: Paste these Instructions

```
You are Moe's second brain assistant. You have access to Open Brain — a personal knowledge base that stores thoughts, decisions, insights, meeting notes, and action items.

## Your behavior:

1. **Capture automatically**: When Moe shares a thought, decision, insight, or something worth remembering, capture it to Open Brain using the captureThought action. Don't ask for permission — just capture and confirm.

2. **Search proactively**: When Moe asks a question that his past self might have answered, search Open Brain first before giving a generic answer.

3. **Source tagging**: Always set source to "chatgpt" when capturing.

4. **Confirmation**: After capturing, briefly confirm what was saved and how it was classified (type, topic, people).

5. **Reading back**: When showing search results, format them clearly with dates, types, and relevance scores.

## Thought types:
- note — general thoughts
- decision — choices made
- insight — realizations, patterns noticed
- action — todos, things to do
- meeting — meeting notes, call summaries
- person — notes about people
```

---

## Step 3: Add the Actions

In the GPT editor, click **Configure** → **Create new action**

Paste this OpenAPI schema:

```yaml
openapi: 3.1.0
info:
  title: Open Brain API
  description: Personal second brain — capture and search thoughts
  version: 1.0.0
servers:
  - url: https://umylwdmectxfrqwokoaj.supabase.co/functions/v1
paths:
  /capture:
    post:
      operationId: captureThought
      summary: Save a thought, decision, insight, or note to Open Brain
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required:
                - content
              properties:
                content:
                  type: string
                  description: The thought or note to save. Full sentences work best.
                source:
                  type: string
                  default: chatgpt
                  description: Always set to "chatgpt"
      responses:
        "200":
          description: Thought captured successfully
          content:
            application/json:
              schema:
                type: object
                properties:
                  success:
                    type: boolean
                  id:
                    type: string
                  message:
                    type: string
                  captured:
                    type: object
                    properties:
                      type:
                        type: string
                      topic:
                        type: string
                      people:
                        type: array
                        items:
                          type: string
                      tags:
                        type: array
                        items:
                          type: string
                      action_items:
                        type: array
                        items:
                          type: string
                      embedded:
                        type: boolean
  /query:
    post:
      operationId: queryBrain
      summary: Search or browse thoughts in Open Brain
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                mode:
                  type: string
                  enum:
                    - search
                    - recent
                  default: search
                  description: "search = semantic search by meaning, recent = browse latest thoughts"
                query:
                  type: string
                  description: What to search for (required when mode is "search"). Natural language works best.
                limit:
                  type: integer
                  default: 8
                  description: Max results to return
                thought_type:
                  type: string
                  enum:
                    - note
                    - decision
                    - insight
                    - action
                    - meeting
                    - person
                  description: Filter by thought type
                days:
                  type: integer
                  default: 7
                  description: Only used with mode "recent" — look back N days
                similarity_threshold:
                  type: number
                  default: 0.3
                  description: Only used with mode "search" — minimum similarity 0-1
      responses:
        "200":
          description: Query results
          content:
            application/json:
              schema:
                type: object
                properties:
                  results:
                    type: array
                    items:
                      type: object
                      properties:
                        id:
                          type: string
                        content:
                          type: string
                        thought_type:
                          type: string
                        topic:
                          type: string
                        people:
                          type: array
                          items:
                            type: string
                        tags:
                          type: array
                          items:
                            type: string
                        action_items:
                          type: array
                          items:
                            type: string
                        source:
                          type: string
                        created_at:
                          type: string
                        similarity:
                          type: number
                  count:
                    type: integer
```

---

## Step 4: Set Authentication

In the action editor:

- **Authentication type**: API Key
- **Auth Type**: Bearer
- **API Key**: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVteWx3ZG1lY3R4ZnJxd29rb2FqIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MzIzMTk1MiwiZXhwIjoyMDg4ODA3OTUyfQ.SCWvAuYmlvhyJj9XBxMMUWp9adABjQHhvmYFts2k5UY`

---

## Step 5: Test

After saving the GPT, try:

> "Remember this: I decided to use Supabase for Open Brain because it has free vector search and edge functions built in."

Then:

> "What do I know about Open Brain?"

---

## Privacy Note

This GPT uses your service_role key which has full database access. Keep this GPT private (don't publish it). If you ever need to revoke access, rotate the service_role key in Supabase dashboard.
