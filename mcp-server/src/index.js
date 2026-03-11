#!/usr/bin/env node
// ============================================================
// Open Brain MCP Server
//
// Tools exposed to Claude (and any MCP-compatible AI):
//   - capture_thought   → save a thought to the brain
//   - search_brain      → semantic search by meaning
//   - list_recent       → browse recent captures
//   - brain_stats       → see your capture patterns
//
// Setup:
//   Set env vars SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
//   in your MCP server config (see setup guide).
// ============================================================
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema, } from "@modelcontextprotocol/sdk/types.js";
import { createClient } from "@supabase/supabase-js";
// ── Config ───────────────────────────────────────────────────
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const OLLAMA_URL = process.env.OLLAMA_URL ?? "http://localhost:11434";
const EMBED_MODEL = process.env.EMBED_MODEL ?? "nomic-embed-text";
const CAPTURE_FUNCTION_URL = `${SUPABASE_URL}/functions/v1/capture`;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error("ERROR: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set");
    process.exit(1);
}
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
// ── Tool definitions ─────────────────────────────────────────
const TOOLS = [
    {
        name: "capture_thought",
        description: "Save a thought, note, insight, decision, or observation to Open Brain. " +
            "The thought is automatically embedded for semantic search and metadata is extracted. " +
            "Use this whenever Moe wants to remember something, log a decision, note a person, or capture an insight.",
        inputSchema: {
            type: "object",
            properties: {
                content: {
                    type: "string",
                    description: "The thought or note to save. Write it naturally — full sentences work best.",
                },
                source: {
                    type: "string",
                    description: "Where the thought is coming from (default: 'mcp')",
                    default: "mcp",
                },
            },
            required: ["content"],
        },
    },
    {
        name: "search_brain",
        description: "Search Open Brain by meaning (semantic search). " +
            "Finds relevant thoughts even if you don't use the exact same words. " +
            "Use this to retrieve context before answering a question, find past decisions, " +
            "look up what Moe was thinking about a topic, or find notes about a person.",
        inputSchema: {
            type: "object",
            properties: {
                query: {
                    type: "string",
                    description: "What you're looking for. Natural language works best.",
                },
                limit: {
                    type: "number",
                    description: "Max results to return (default: 8, max: 20)",
                    default: 8,
                },
                thought_type: {
                    type: "string",
                    description: "Filter by type: note | decision | insight | action | meeting | person",
                    enum: ["note", "decision", "insight", "action", "meeting", "person"],
                },
                similarity_threshold: {
                    type: "number",
                    description: "Minimum similarity score 0–1 (default: 0.3). Lower = more results but less relevant.",
                    default: 0.3,
                },
            },
            required: ["query"],
        },
    },
    {
        name: "list_recent",
        description: "Browse the most recently captured thoughts in Open Brain. " +
            "Use this for a quick overview of what was captured recently, " +
            "end-of-week reviews, or to check if something was already saved.",
        inputSchema: {
            type: "object",
            properties: {
                limit: {
                    type: "number",
                    description: "How many recent thoughts to return (default: 10, max: 50)",
                    default: 10,
                },
                thought_type: {
                    type: "string",
                    description: "Filter by type: note | decision | insight | action | meeting | person",
                    enum: ["note", "decision", "insight", "action", "meeting", "person"],
                },
                days: {
                    type: "number",
                    description: "Only return thoughts from the last N days (default: 7)",
                    default: 7,
                },
            },
            required: [],
        },
    },
    {
        name: "brain_stats",
        description: "Get statistics and patterns from Open Brain. " +
            "Shows total thoughts, breakdown by type, most common topics, people mentioned, " +
            "and capture frequency over time. Great for weekly reviews.",
        inputSchema: {
            type: "object",
            properties: {
                days: {
                    type: "number",
                    description: "Look back N days for stats (default: 30)",
                    default: 30,
                },
            },
            required: [],
        },
    },
];
// ── Embedding helper ─────────────────────────────────────────
// Generates 768-dim embeddings using Ollama (local or remote via OLLAMA_URL)
async function generateEmbedding(text) {
    const response = await fetch(`${OLLAMA_URL}/api/embed`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: EMBED_MODEL, input: text }),
    });
    if (!response.ok) {
        const error = await response.text();
        throw new Error(`Ollama embedding failed (${response.status}): ${error}`);
    }
    const data = await response.json();
    return data.embeddings[0];
}
// ── Tool handlers ─────────────────────────────────────────────
async function handleCaptureThought(args) {
    const response = await fetch(CAPTURE_FUNCTION_URL, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        },
        body: JSON.stringify({
            content: args.content,
            source: args.source ?? "mcp",
        }),
    });
    if (!response.ok) {
        const error = await response.text();
        throw new Error(`Capture failed: ${error}`);
    }
    const result = await response.json();
    return result.message ?? `✓ Thought captured (id: ${result.id})`;
}
async function handleSearchBrain(args) {
    const limit = Math.min(args.limit ?? 8, 20);
    const threshold = args.similarity_threshold ?? 0.3;
    // Generate embedding for the query
    const embedding = await generateEmbedding(args.query);
    // Call the search_thoughts SQL function
    const { data, error } = await supabase.rpc("search_thoughts", {
        query_embedding: embedding,
        match_count: limit,
        similarity_threshold: threshold,
    });
    if (error)
        throw error;
    let results = data ?? [];
    // Optional type filter
    if (args.thought_type) {
        results = results.filter((r) => r.thought_type === args.thought_type);
    }
    if (results.length === 0) {
        return `No thoughts found matching "${args.query}". Try a lower similarity_threshold or different phrasing.`;
    }
    const formatted = results
        .map((r, i) => {
        const date = new Date(r.created_at).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
        });
        const meta = [];
        if (r.thought_type && r.thought_type !== "note")
            meta.push(`[${r.thought_type}]`);
        if (r.topic)
            meta.push(`topic: ${r.topic}`);
        if (r.people?.length)
            meta.push(`people: ${r.people.join(", ")}`);
        const score = (r.similarity * 100).toFixed(0);
        return [
            `${i + 1}. ${meta.length ? meta.join(" | ") : ""} (${score}% match, ${date})`,
            `   ${r.content}`,
            r.action_items?.length ? `   → Actions: ${r.action_items.join("; ")}` : "",
        ]
            .filter(Boolean)
            .join("\n");
    })
        .join("\n\n");
    return `Found ${results.length} thought(s) matching "${args.query}":\n\n${formatted}`;
}
async function handleListRecent(args) {
    const limit = Math.min(args.limit ?? 10, 50);
    const days = args.days ?? 7;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    let query = supabase
        .from("thoughts")
        .select("id, content, thought_type, topic, people, tags, action_items, created_at")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(limit);
    if (args.thought_type) {
        query = query.eq("thought_type", args.thought_type);
    }
    const { data, error } = await query;
    if (error)
        throw error;
    const results = data ?? [];
    if (results.length === 0) {
        return `No thoughts captured in the last ${days} day(s).`;
    }
    const formatted = results
        .map((r, i) => {
        const date = new Date(r.created_at).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        });
        const typeLabel = r.thought_type !== "note" ? ` [${r.thought_type}]` : "";
        const topicLabel = r.topic ? ` — ${r.topic}` : "";
        const preview = r.content.length > 120 ? r.content.slice(0, 120) + "…" : r.content;
        return `${i + 1}. ${date}${typeLabel}${topicLabel}\n   ${preview}`;
    })
        .join("\n\n");
    return `Last ${days} day(s) — ${results.length} thought(s):\n\n${formatted}`;
}
async function handleBrainStats(args) {
    const days = args.days ?? 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase
        .from("thoughts")
        .select("thought_type, topic, people, tags, created_at")
        .gte("created_at", since);
    if (error)
        throw error;
    const thoughts = data ?? [];
    if (thoughts.length === 0) {
        return `No thoughts captured in the last ${days} days. Start capturing!`;
    }
    // Count by type
    const typeCounts = {};
    const allPeople = [];
    const allTopics = [];
    const dailyCounts = {};
    for (const t of thoughts) {
        typeCounts[t.thought_type] = (typeCounts[t.thought_type] ?? 0) + 1;
        if (t.people)
            allPeople.push(...t.people);
        if (t.topic)
            allTopics.push(t.topic);
        const day = new Date(t.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
        dailyCounts[day] = (dailyCounts[day] ?? 0) + 1;
    }
    // Top people
    const peopleCounts = {};
    for (const p of allPeople)
        peopleCounts[p] = (peopleCounts[p] ?? 0) + 1;
    const topPeople = Object.entries(peopleCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([name, count]) => `${name} (${count})`);
    // Top topics
    const topicCounts = {};
    for (const t of allTopics)
        topicCounts[t] = (topicCounts[t] ?? 0) + 1;
    const topTopics = Object.entries(topicCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([topic, count]) => `${topic} (${count})`);
    // Average per day
    const avgPerDay = (thoughts.length / days).toFixed(1);
    const typeBreakdown = Object.entries(typeCounts)
        .sort((a, b) => b[1] - a[1])
        .map(([type, count]) => `  ${type}: ${count}`)
        .join("\n");
    return [
        `📊 Open Brain Stats — Last ${days} days`,
        ``,
        `Total thoughts: ${thoughts.length}`,
        `Average per day: ${avgPerDay}`,
        ``,
        `By type:`,
        typeBreakdown,
        ``,
        topPeople.length ? `Top people mentioned:\n  ${topPeople.join(", ")}` : "",
        topTopics.length ? `Top topics:\n  ${topTopics.join(", ")}` : "",
    ]
        .filter((line) => line !== "")
        .join("\n");
}
// ── Server setup ──────────────────────────────────────────────
const server = new Server({ name: "open-brain", version: "1.0.0" }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOLS,
}));
server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    try {
        let result;
        switch (name) {
            case "capture_thought":
                result = await handleCaptureThought(args);
                break;
            case "search_brain":
                result = await handleSearchBrain(args);
                break;
            case "list_recent":
                result = await handleListRecent(args);
                break;
            case "brain_stats":
                result = await handleBrainStats(args);
                break;
            default:
                throw new Error(`Unknown tool: ${name}`);
        }
        return {
            content: [{ type: "text", text: result }],
        };
    }
    catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
            content: [{ type: "text", text: `Error: ${message}` }],
            isError: true,
        };
    }
});
// ── Start ─────────────────────────────────────────────────────
const transport = new StdioServerTransport();
await server.connect(transport);
console.error("Open Brain MCP server running");
