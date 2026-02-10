/**
 * Extract a Notion page ID from a Notion URL.
 * Handles URLs like:
 *   https://www.notion.so/workspace/Page-Title-abc123def456...
 *   https://notion.so/abc123def456...
 *   https://www.notion.so/abc123def456...?v=...
 *
 * The page ID is the last 32 hex chars in the URL path, formatted as a UUID.
 */
export function extractPageId(notionUrl: string): string {
	const url = new URL(notionUrl);
	const path = url.pathname;

	// Get the last path segment
	const lastSegment = path.split("/").pop() ?? "";

	// The page ID is the last 32 hex characters (may have dashes)
	const match = lastSegment.match(/([a-f0-9]{32})$/i)
		?? lastSegment.match(/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i);

	if (!match?.[1]) {
		throw new Error(`Could not extract page ID from URL: ${notionUrl}`);
	}

	const raw = match[1].replace(/-/g, "");

	// Format as UUID: 8-4-4-4-12
	return [
		raw.slice(0, 8),
		raw.slice(8, 12),
		raw.slice(12, 16),
		raw.slice(16, 20),
		raw.slice(20, 32),
	].join("-");
}

/**
 * Split a file's content into frontmatter (including delimiters) and body.
 * Returns the raw frontmatter string (with --- delimiters) and the body after.
 */
export function splitFrontmatterAndBody(content: string): { frontmatter: string; body: string } {
	const fmRegex = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;
	const match = content.match(fmRegex);

	if (!match) {
		return { frontmatter: "", body: content };
	}

	return {
		frontmatter: match[0],
		body: content.slice(match[0].length),
	};
}

/**
 * Re-join frontmatter and body. If frontmatter is empty, just returns body.
 */
export function joinFrontmatterAndBody(frontmatter: string, body: string): string {
	if (!frontmatter) {
		return body;
	}
	// Ensure frontmatter ends with a newline before body
	const fm = frontmatter.endsWith("\n") ? frontmatter : frontmatter + "\n";
	return fm + body;
}
