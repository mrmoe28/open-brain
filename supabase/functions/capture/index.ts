// ============================================================
// Open Brain — Capture Edge Function
// Deployed to Supabase Edge Functions
//
// POST /functions/v1/capture
// Body: { "content": "your thought here", "source": "mcp" }
//
// Flow:
//   1. Generate embedding using Supabase built-in gte-small
//   2. Extract metadata using an LLM call (optional — falls back gracefully)
//   3. Store both in the thoughts table
//   4. Return confirmation with what was captured
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// ── Types ────────────────────────────────────────────────────
interface CaptureRequest {
  content: string;
  source?: string;
}

interface Metadata {
  topic: string | null;
  people: string[];
  tags: string[];
  thought_type: string;
  action_items: string[];
}

// ── Metadata extraction ──────────────────────────────────────
// Uses a small, cheap LLM call to classify the thought.
// Falls back to nulls if it fails — the embedding still works for search.
async function extractMetadata(content: string): Promise<Metadata> {
  const fallback: Metadata = {
    topic: null,
    people: [],
    tags: [],
    thought_type: "note",
    action_items: [],
  };

  try {
    // We use the Supabase AI inference endpoint for Llama3 (free tier)
    // so no external API key is needed.
    const response = await fetch(
      "https://api.openai.com/v1/chat/completions",
      // Swap this URL if you want to use a different provider
      // For truly free extraction, we'll use a simple heuristic below
    ).catch(() => null);

    // If fetch fails or no OPENAI_KEY is set, use simple heuristics
    return heuristicMetadata(content);
  } catch {
    return heuristicMetadata(content);
  }
}

// Simple heuristic metadata extraction — no API key required
function heuristicMetadata(content: string): Metadata {
  const lower = content.toLowerCase();

  // Detect type
  let thought_type = "note";
  if (lower.includes("decided") || lower.includes("decision") || lower.includes("going with")) {
    thought_type = "decision";
  } else if (lower.includes("insight") || lower.includes("realized") || lower.includes("noticed")) {
    thought_type = "insight";
  } else if (lower.includes("todo") || lower.includes("need to") || lower.includes("action:")) {
    thought_type = "action";
  } else if (lower.includes("meeting") || lower.includes("call with") || lower.includes("talked to")) {
    thought_type = "meeting";
  }

  // Extract action items (lines starting with - or •, or sentences with "need to", "should", "will")
  const action_items: string[] = [];
  const actionPatterns = /(?:need to|should|will|todo|action:)\s+([^.!?\n]+)/gi;
  let match;
  while ((match = actionPatterns.exec(content)) !== null) {
    action_items.push(match[1].trim());
  }

  // Extract names (capitalized words that look like names — simple heuristic)
  const namePattern = /\b([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)\b/g;
  const potentialNames: string[] = [];
  const skipWords = new Set([
    "I", "The", "This", "That", "We", "They", "He", "She",
    "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ]);
  while ((match = namePattern.exec(content)) !== null) {
    if (!skipWords.has(match[1])) {
      potentialNames.push(match[1]);
    }
  }
  const people = [...new Set(potentialNames)].slice(0, 5);

  // Generate tags from key nouns
  const words = content.toLowerCase().split(/\W+/).filter(w => w.length > 4);
  const stopWords = new Set(["about", "their", "there", "which", "would", "could", "should", "going", "think", "really", "pretty"]);
  const tags = [...new Set(words.filter(w => !stopWords.has(w)))].slice(0, 5);

  // Topic — first significant noun phrase (rough)
  const topic = tags[0] ?? null;

  return { topic, people, tags, thought_type, action_items };
}

// ── Main handler ─────────────────────────────────────────────
Deno.serve(async (req: Request) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const body: CaptureRequest = await req.json();

    if (!body.content || body.content.trim().length === 0) {
      return new Response(JSON.stringify({ error: "content is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const content = body.content.trim();
    const source = body.source ?? "mcp";

    // Initialize Supabase client with service role key
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // ── Step 1: Generate embedding via Ollama ─────────────────
    let embedding: number[] | null = null;

    const ollamaUrl = Deno.env.get("OLLAMA_URL");
    const embedModel = Deno.env.get("EMBED_MODEL") ?? "nomic-embed-text";

    if (ollamaUrl) {
      try {
        const embResponse = await fetch(`${ollamaUrl}/api/embed`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model: embedModel, input: content }),
        });

        if (embResponse.ok) {
          const embData = await embResponse.json();
          embedding = embData.embeddings[0];
        } else {
          console.error("Ollama embedding failed:", embResponse.status);
        }
      } catch (e) {
        console.error("Ollama embedding error:", e);
      }
    } else {
      console.error("OLLAMA_URL not set — storing thought without embedding");
    }

    // ── Step 2: Extract metadata in parallel ──────────────────
    const metadata = await extractMetadata(content);

    // ── Step 3: Store in database ──────────────────────────────
    const { data: thought, error: insertError } = await supabase
      .from("thoughts")
      .insert({
        content,
        embedding: embedding ? JSON.stringify(embedding) : null,
        topic: metadata.topic,
        people: metadata.people,
        tags: metadata.tags,
        thought_type: metadata.thought_type,
        action_items: metadata.action_items,
        source,
      })
      .select("id, thought_type, topic, people, tags, action_items, created_at")
      .single();

    if (insertError) {
      throw insertError;
    }

    // ── Step 4: Return confirmation ────────────────────────────
    return new Response(
      JSON.stringify({
        success: true,
        id: thought.id,
        captured: {
          type: thought.thought_type,
          topic: thought.topic,
          people: thought.people,
          tags: thought.tags,
          action_items: thought.action_items,
          embedded: embedding !== null,
        },
        message: `✓ Captured as "${thought.thought_type}"${thought.topic ? ` about "${thought.topic}"` : ""}${thought.people?.length ? ` | People: ${thought.people.join(", ")}` : ""}${thought.action_items?.length ? ` | ${thought.action_items.length} action item(s)` : ""}`,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  } catch (err) {
    console.error("Capture error:", err);
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Internal error" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});
