# Notion Sync for Obsidian

Bidirectional sync between Obsidian files and Notion pages using the [Notion MCP server](https://developers.notion.com/docs/mcp). Authentication is handled via OAuth — no API key needed.

## Setup

1. Open Obsidian → Settings → Notion Sync
2. Click **Connect to Notion** — this opens your browser for OAuth authorization
3. Approve access in Notion and return to Obsidian

Tokens are stored locally and refreshed automatically.

## Usage

Add these frontmatter properties to any file you want to sync:

```yaml
url: https://www.notion.so/workspace/Page-Title-abc123def456...
sync: push   # or: pull
```

- `sync` defaults to `push` if omitted
- `push` = Obsidian → Notion, `pull` = Notion → Obsidian

### Commands

- **Connect to Notion** — trigger OAuth flow (or reconnect)
- **Sync current file with Notion** — only available when the active file has `url`
- **Sync all Notion-linked files** — finds all vault files with `url` and syncs each
- **Ribbon icon** (refresh) — quick trigger for sync-all

## Development

```bash
npm install
npm run dev    # watch mode
npm run build  # production build
```

Symlink into your vault for testing:

```bash
ln -s ~/github.com/enkoder/obsidian-notion-sync \
      ~/Documents/life/.obsidian/plugins/notion-sync
```

## Limitations

- Desktop only (MCP client uses Node.js `http` for OAuth callback)
- Full overwrite sync — no diffing or merging
- Some Obsidian-specific syntax (callouts, dataview) has no Notion equivalent
