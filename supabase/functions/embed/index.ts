// ============================================================
// Open Brain — Embed Edge Function
// Calls Ollama API for embeddings (nomic-embed-text, 768 dims)
// Set OLLAMA_URL in Supabase secrets to point at your hosted instance
//
// POST /functions/v1/embed
// Body: { "input": "text to embed" }
// Returns: { "embedding": [0.1, 0.2, ...] }  // 768 dimensions
// ============================================================

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { input } = await req.json();

    if (!input) {
      return new Response(JSON.stringify({ error: "input is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const ollamaUrl = Deno.env.get("OLLAMA_URL");
    const model = Deno.env.get("EMBED_MODEL") ?? "nomic-embed-text";

    if (!ollamaUrl) {
      return new Response(
        JSON.stringify({ error: "OLLAMA_URL not set. Set it in Supabase secrets (e.g. https://lock28.com)." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const response = await fetch(`${ollamaUrl}/api/embed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, input }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error("Ollama embed failed:", response.status, errText);
      return new Response(
        JSON.stringify({ error: `Ollama failed (${response.status}): ${errText}` }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const data = await response.json();
    const embedding = data.embeddings[0];

    return new Response(
      JSON.stringify({ embedding }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("Embed error:", err);
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Internal error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
