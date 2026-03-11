-- ============================================================
-- Open Brain Schema
-- Run this in Supabase SQL Editor (one time setup)
-- ============================================================

-- Enable pgvector extension
create extension if not exists vector;

-- Enable the pg_net extension (for edge functions to call each other if needed)
-- create extension if not exists pg_net;

-- ============================================================
-- Main thoughts table
-- ============================================================
create table if not exists thoughts (
  id           uuid primary key default gen_random_uuid(),
  content      text not null,                        -- raw text you captured
  embedding    vector(768),                           -- gte-small outputs 384 dims

  -- Metadata extracted by LLM
  topic        text,                                  -- main topic/category
  people       text[],                                -- names mentioned
  tags         text[],                                -- tags/keywords
  thought_type text default 'note',                  -- note | decision | insight | person | action | meeting
  action_items text[],                                -- any action items extracted

  -- Housekeeping
  source       text default 'mcp',                   -- mcp | slack | api | etc.
  created_at   timestamptz default now(),
  updated_at   timestamptz default now()
);

-- ============================================================
-- Index for fast vector similarity search
-- ============================================================
create index if not exists thoughts_embedding_idx
  on thoughts using ivfflat (embedding vector_cosine_ops)
  with (lists = 100);

-- Index for recent lookups
create index if not exists thoughts_created_at_idx
  on thoughts (created_at desc);

-- Index for type filtering
create index if not exists thoughts_type_idx
  on thoughts (thought_type);

-- ============================================================
-- Semantic search function
-- Returns thoughts ordered by cosine similarity to query embedding
-- ============================================================
create or replace function search_thoughts(
  query_embedding vector(768),
  match_count     int default 10,
  similarity_threshold float default 0.3
)
returns table (
  id           uuid,
  content      text,
  topic        text,
  people       text[],
  tags         text[],
  thought_type text,
  action_items text[],
  source       text,
  created_at   timestamptz,
  similarity   float
)
language sql stable
as $$
  select
    t.id,
    t.content,
    t.topic,
    t.people,
    t.tags,
    t.thought_type,
    t.action_items,
    t.source,
    t.created_at,
    1 - (t.embedding <=> query_embedding) as similarity
  from thoughts t
  where t.embedding is not null
    and 1 - (t.embedding <=> query_embedding) > similarity_threshold
  order by t.embedding <=> query_embedding
  limit match_count;
$$;

-- ============================================================
-- Row Level Security (keep data private)
-- ============================================================
alter table thoughts enable row level security;

-- Allow service role full access (edge functions use service role)
create policy "Service role full access"
  on thoughts
  for all
  using (true)
  with check (true);

-- ============================================================
-- Updated_at trigger
-- ============================================================
create or replace function update_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger thoughts_updated_at
  before update on thoughts
  for each row execute function update_updated_at();
