# ============================================================
# Claude Code Environment Portable Setup Script
# Replicates Moe's Claude Code config on a new Windows machine
# ============================================================
# Prerequisites: Git, Node.js, Claude Code CLI installed & logged in
# Run: powershell -ExecutionPolicy Bypass -File setup-claude-env.ps1
# ============================================================

$ErrorActionPreference = "Continue"
$HOME_DIR = $env:USERPROFILE
$CLAUDE_DIR = "$HOME_DIR\.claude"
$CLAUDE_JSON = "$HOME_DIR\.claude.json"

Write-Host "`n=== Claude Code Environment Setup ===" -ForegroundColor Cyan

# --- 1. Check prerequisites ---
Write-Host "`n[1/7] Checking prerequisites..." -ForegroundColor Yellow

$missing = @()
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { $missing += "Node.js" }
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { $missing += "Git" }
if (-not (Get-Command claude -ErrorAction SilentlyContinue)) { $missing += "Claude Code CLI" }

if ($missing.Count -gt 0) {
    Write-Host "  MISSING: $($missing -join ', ')" -ForegroundColor Red
    Write-Host "  Install these first, then re-run this script." -ForegroundColor Red
    exit 1
}
Write-Host "  Node.js, Git, Claude Code CLI found." -ForegroundColor Green

# --- 2. Create directory structure ---
Write-Host "`n[2/7] Creating directories..." -ForegroundColor Yellow

$dirs = @(
    "$HOME_DIR\Projects\open-brain",
    "$HOME_DIR\Downloads\offline-tts-speak",
    "$HOME_DIR\.openclaw\mcp-servers\openai-image",
    "$CLAUDE_DIR\projects\C--Users-Dell\memory",
    "$CLAUDE_DIR\indexes",
    "$CLAUDE_DIR\logs"
)
foreach ($d in $dirs) {
    if (-not (Test-Path $d)) {
        New-Item -ItemType Directory -Path $d -Force | Out-Null
        Write-Host "  Created: $d" -ForegroundColor Gray
    }
}

# --- 3. Clone MCP server repos ---
Write-Host "`n[3/7] Setting up MCP servers..." -ForegroundColor Yellow

# Open Brain
$openBrainDir = "$HOME_DIR\Projects\open-brain"
if (-not (Test-Path "$openBrainDir\mcp-server\src\index.js")) {
    Write-Host "  Cloning open-brain..." -ForegroundColor Gray
    git clone git@github.com:mrmoe28/solarserviceos.git "$openBrainDir" 2>$null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "  WARNING: Could not clone open-brain. Copy it manually to $openBrainDir" -ForegroundColor Red
    }
    # Install dependencies
    if (Test-Path "$openBrainDir\mcp-server\package.json") {
        Push-Location "$openBrainDir\mcp-server"
        npm install --silent 2>$null
        Pop-Location
        Write-Host "  open-brain dependencies installed." -ForegroundColor Green
    }
} else {
    Write-Host "  open-brain already exists." -ForegroundColor Green
}

# Offline TTS
$ttsDir = "$HOME_DIR\Downloads\offline-tts-speak"
if (-not (Test-Path "$ttsDir\server.js")) {
    Write-Host "  WARNING: offline-tts-speak not found at $ttsDir" -ForegroundColor Red
    Write-Host "  Copy it manually from your main machine." -ForegroundColor Red
} else {
    Write-Host "  offline-tts-speak already exists." -ForegroundColor Green
}

# OpenAI Image
$imgDir = "$HOME_DIR\.openclaw\mcp-servers\openai-image"
if (-not (Test-Path "$imgDir\index.js")) {
    Write-Host "  WARNING: openai-image server not found at $imgDir" -ForegroundColor Red
    Write-Host "  Copy it manually from your main machine." -ForegroundColor Red
} else {
    Write-Host "  openai-image already exists." -ForegroundColor Green
}

# --- 4. Install Ollama + embedding model ---
Write-Host "`n[4/7] Setting up Ollama..." -ForegroundColor Yellow

if (Get-Command ollama -ErrorAction SilentlyContinue) {
    Write-Host "  Ollama found. Pulling nomic-embed-text..." -ForegroundColor Gray
    ollama pull nomic-embed-text 2>$null
    Write-Host "  nomic-embed-text model ready." -ForegroundColor Green
} else {
    Write-Host "  Ollama not installed. Install from https://ollama.com then run:" -ForegroundColor Red
    Write-Host "    ollama pull nomic-embed-text" -ForegroundColor Red
}

# --- 5. Write MCP servers config into .claude.json ---
Write-Host "`n[5/7] Configuring MCP servers in .claude.json..." -ForegroundColor Yellow

if (Test-Path $CLAUDE_JSON) {
    $config = Get-Content $CLAUDE_JSON -Raw | ConvertFrom-Json

    # Build the mcpServers object
    $mcpServers = @{
        "openai-image" = @{
            type    = "stdio"
            command = "node"
            args    = @("$HOME_DIR\.openclaw\mcp-servers\openai-image\index.js" -replace '\\', '/')
            env     = @{
                OPENAI_API_KEY = "YOUR_OPENAI_API_KEY_HERE"
            }
        }
        "offline-tts-speak" = @{
            type    = "stdio"
            command = "node"
            args    = @("$HOME_DIR\Downloads\offline-tts-speak\server.js" -replace '\\', '/')
            env     = @{}
        }
        "open-brain" = @{
            type    = "stdio"
            command = "node"
            args    = @("$HOME_DIR\Projects\open-brain\mcp-server\src\index.js")
            env     = @{
                SUPABASE_URL              = "https://umylwdmectxfrqwokoaj.supabase.co"
                SUPABASE_SERVICE_ROLE_KEY  = "YOUR_SUPABASE_SERVICE_ROLE_KEY_HERE"
                OLLAMA_URL                = "http://localhost:11434"
                EMBED_MODEL               = "nomic-embed-text"
            }
        }
    }

    $config | Add-Member -NotePropertyName "mcpServers" -NotePropertyValue $mcpServers -Force
    $config | ConvertTo-Json -Depth 10 | Set-Content $CLAUDE_JSON -Encoding UTF8
    Write-Host "  MCP servers written to .claude.json" -ForegroundColor Green
    Write-Host "  IMPORTANT: Update API keys in $CLAUDE_JSON" -ForegroundColor Red
} else {
    Write-Host "  .claude.json not found. Run 'claude' once first to initialize it." -ForegroundColor Red
}

# --- 6. Copy CLAUDE.md and memory ---
Write-Host "`n[6/7] Setting up CLAUDE.md and memory..." -ForegroundColor Yellow

$claudeMd = @"
# GLOBAL CLAUDE AI DEV SYSTEM

These instructions apply to ALL repositories and projects opened by the user.

## Session startup procedure

At the start of every new or restarted session:

1. Read ~/.claude/context.md
2. Read ~/.claude/session.md
3. Read ~/.claude/indexes/current-project-index.md if it exists
4. Inspect the current repository structure
5. Run git status if this is a git repository
6. Identify framework, architecture, entry points, package manager, scripts, and key config files
7. Summarize current project state before making any edits

## Core operating rules

- Make minimal targeted edits
- Follow existing project architecture and conventions
- Never overwrite working files unnecessarily
- Prefer editing existing files over creating new files unless needed
- Check dependencies before adding packages
- Note important discoveries in session memory
- Keep outputs concise, practical, and implementation-focused
- When resuming work, continue from the last incomplete step
- Before major feature work, create a short implementation plan
- Before debugging, identify likely failure points and inspect logs, config, and recent edits

## Memory files

Long-term user context:
~/.claude/context.md

Active session state:
~/.claude/session.md

Current project index:
~/.claude/indexes/current-project-index.md

Project history log:
~/.claude/logs/project-history.md

## Session update rules

Update session.md when:
- goals change
- architecture decisions are made
- debugging discoveries are made
- important files are identified
- next steps become clear

Update current-project-index.md when:
- a new project is opened
- repository structure changes materially
- key dependencies or entry points are identified
- important modules, routes, services, scripts, or configs are discovered

## Internal working roles

Use these internal reasoning modes when useful:
- architecture-agent
- coding-agent
- debugging-agent
- repo-analysis-agent

Synthesize findings before producing the final answer.

## Repo analysis standard

When opening a project, identify at minimum:
- project type
- framework(s)
- runtime(s)
- package manager
- main entry points
- important folders
- environment/config files
- build/dev scripts
- likely risk areas
- recommended next step

## Recovery behavior

If chat restarts:
1. Reload context.md
2. Reload session.md
3. Reload current-project-index.md if present
4. Re-check repository status
5. Continue from the last unfinished task instead of restarting from scratch
"@

if (-not (Test-Path "$CLAUDE_DIR\CLAUDE.md")) {
    $claudeMd | Set-Content "$CLAUDE_DIR\CLAUDE.md" -Encoding UTF8
    Write-Host "  CLAUDE.md created." -ForegroundColor Green
} else {
    Write-Host "  CLAUDE.md already exists, skipping." -ForegroundColor Green
}

# --- 7. Write settings.json ---
Write-Host "`n[7/7] Writing settings.json..." -ForegroundColor Yellow

$settings = @{
    permissions = @{
        allow = @(
            "Bash(npx vercel:*)",
            "Bash(vercel --version:*)",
            "Bash(vercel list:*)",
            "Bash(git fetch:*)",
            "Bash(vercel env:*)",
            "Bash(npm run lint:*)",
            "Bash(curl:*)"
        )
        deny = @()
    }
    hooks = @{
        Notification = @(
            @{
                hooks = @(
                    @{
                        type    = "command"
                        command = "powershell -Command `"[System.Reflection.Assembly]::LoadWithPartialName('System.Windows.Forms'); [System.Windows.Forms.MessageBox]::Show('`$CLAUDE_NOTIFICATION_MESSAGE', 'Claude Code', 'OK', 'Information')`" > /dev/null 2>&1 &"
                    }
                )
            }
        )
        Stop = @(
            @{
                hooks = @(
                    @{
                        type    = "command"
                        command = "node $($HOME_DIR -replace '\\','/')/Downloads/offline-tts-speak/stopHook.js"
                    }
                )
            }
        )
    }
    enabledPlugins = @{
        "supabase@claude-plugins-official"          = $true
        "plugin-dev@claude-plugins-official"         = $true
        "context7@claude-plugins-official"           = $true
        "superpowers@claude-plugins-official"        = $true
        "code-review@claude-plugins-official"        = $true
        "feature-dev@claude-plugins-official"        = $true
        "playwright@claude-plugins-official"         = $true
        "commit-commands@claude-plugins-official"    = $true
        "claude-md-management@claude-plugins-official" = $true
        "figma@claude-plugins-official"              = $true
        "pr-review-toolkit@claude-plugins-official"  = $true
        "agent-sdk-dev@claude-plugins-official"      = $true
        "Notion@claude-plugins-official"             = $true
        "hookify@claude-plugins-official"            = $true
        "vercel@claude-plugins-official"             = $true
        "slack@claude-plugins-official"              = $true
        "stripe@claude-plugins-official"             = $true
        "firebase@claude-plugins-official"           = $true
        "huggingface-skills@claude-plugins-official" = $true
        "skill-creator@claude-plugins-official"      = $true
        "coderabbit@claude-plugins-official"         = $true
        "firecrawl@claude-plugins-official"          = $true
        "pinecone@claude-plugins-official"           = $true
        "posthog@claude-plugins-official"            = $true
        "sentry@claude-plugins-official"             = $true
        "learning-output-style@claude-plugins-official" = $true
        "explanatory-output-style@claude-plugins-official" = $true
        "playground@claude-plugins-official"         = $true
        "frontend-design@claude-plugins-official"    = $true
    }
    effortLevel          = "high"
    autoUpdatesChannel   = "latest"
}

if (-not (Test-Path "$CLAUDE_DIR\settings.json")) {
    $settings | ConvertTo-Json -Depth 10 | Set-Content "$CLAUDE_DIR\settings.json" -Encoding UTF8
    Write-Host "  settings.json created with plugins + hooks." -ForegroundColor Green
} else {
    Write-Host "  settings.json already exists, skipping." -ForegroundColor Green
}

# --- Done ---
Write-Host "`n=== Setup Complete ===" -ForegroundColor Cyan
Write-Host @"

NEXT STEPS:
  1. Update API keys in $CLAUDE_JSON:
     - OPENAI_API_KEY (for openai-image MCP)
     - SUPABASE_SERVICE_ROLE_KEY (for open-brain MCP)
  2. Make sure Ollama is running: ollama serve
  3. Run 'claude' to verify everything loads

MCP Servers configured:
  - open-brain       (semantic second brain via Supabase + Ollama)
  - openai-image     (DALL-E image generation)
  - offline-tts-speak (text-to-speech)
"@ -ForegroundColor White
