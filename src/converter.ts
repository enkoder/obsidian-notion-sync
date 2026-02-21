/**
 * Preprocess Obsidian markdown for Notion compatibility:
 * - Convert wikilinks [[Page|Display]] → [Display](Page)
 * - Convert wikilinks [[Page]] → [Page](Page)
 * - Convert image embeds ![[image.png]] → ![image.png](image.png)
 * - Remove .base embeds ![[Something.base]]
 * - Remove block IDs ^block-id at end of lines
 */
export function preprocessForNotion(markdown: string): string {
	let result = markdown;

	// Remove .base embeds: ![[anything.base]]
	result = result.replace(/!\[\[[^\]]+\.base\]\]/g, "");

	// Convert image embeds: ![[image.png]] → ![image.png](image.png)
	result = result.replace(/!\[\[([^\]|]+)\]\]/g, "![$1]($1)");

	// Convert aliased wikilinks: [[Page|Display]] → [Display](Page)
	result = result.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "[$2]($1)");

	// Convert plain wikilinks: [[Page]] → [Page](Page)
	result = result.replace(/\[\[([^\]]+)\]\]/g, "[$1]($1)");

	// Remove block IDs at end of lines: ^block-id
	result = result.replace(/ \^[a-zA-Z0-9-]+$/gm, "");

	// Clean up excessive blank lines from removed embeds
	result = result.replace(/\n{3,}/g, "\n\n");

	return result;
}

/**
 * Convert Notion MCP fetch response to clean markdown.
 *
 * The notion-fetch tool returns a JSON blob whose `text` field contains
 * custom XML-like markup. We extract the <content> block and convert
 * Notion-specific tags to standard markdown.
 */
export function notionResponseToMarkdown(raw: string): string {
	// The response may be a JSON string with a `text` field, or raw XML text.
	let text = raw;
	try {
		const parsed = JSON.parse(raw);
		if (parsed.text) {
			text = parsed.text;
		}
	} catch {
		// Not JSON — use as-is
	}

	// Extract content between <content> and </content>
	const contentMatch = text.match(/<content>([\s\S]*?)<\/content>/);
	if (!contentMatch) {
		// Fallback: strip all XML-like wrapper tags and return what's left
		return stripNotionXml(text);
	}

	return stripNotionXml(contentMatch[1] ?? "");
}

/**
 * Extract the page title from a Notion MCP fetch response.
 * Looks for a title property in the <properties> block.
 */
export function extractNotionTitle(raw: string): string | null {
	let text = raw;
	try {
		const parsed = JSON.parse(raw);
		if (parsed.text) text = parsed.text;
	} catch {
		// Not JSON
	}

	// Match title property: <property name="title">Some Title</property>
	const titleMatch = text.match(/<property\s+name="title"[^>]*>([\s\S]*?)<\/property>/);
	if (titleMatch?.[1]) {
		return titleMatch[1].replace(/<[^>]+>/g, "").trim();
	}

	// Fallback: first heading in the content
	const contentMatch = text.match(/<content>([\s\S]*?)<\/content>/);
	if (contentMatch?.[1]) {
		const headingMatch = contentMatch[1].match(/^#\s+(.+)$/m);
		if (headingMatch?.[1]) return headingMatch[1].trim();
	}

	return null;
}

function stripNotionXml(content: string): string {
	let result = content;

	// Convert <table> blocks to markdown tables
	result = convertTablesToMarkdown(result);

	// Remove <span> tags but keep inner text
	result = result.replace(/<span[^>]*>/g, "");
	result = result.replace(/<\/span>/g, "");

	// Convert <unknown> tags with URLs to markdown links, strip the rest
	result = result.replace(/<unknown\s+url="?\{\{([^}]+)\}\}"?[^/]*\/>/g, (_m, url: string) => {
		return `[Notion link](${url})`;
	});
	result = result.replace(/<unknown[^/]*\/>/g, "");

	// Remove <empty-block/> tags
	result = result.replace(/<empty-block\/>/g, "");

	// Remove <page>, </page>, <ancestor-path>...</ancestor-path>, <properties>...</properties>
	result = result.replace(/<ancestor-path>[\s\S]*?<\/ancestor-path>/g, "");
	result = result.replace(/<properties>[\s\S]*?<\/properties>/g, "");
	result = result.replace(/<\/?page[^>]*>/g, "");
	result = result.replace(/<\/?content>/g, "");

	// Strip {{...}} wrappers around URLs (Notion's internal format)
	result = result.replace(/\{\{(https?:\/\/[^}]+)\}\}/g, "$1");

	// Unescape backslash-escaped characters from Notion (e.g., \~ \$ \`)
	result = result.replace(/\\([~$`*_{}[\]()#+\-.!|])/g, "$1");

	// Clean up excessive blank lines
	result = result.replace(/\n{3,}/g, "\n\n");

	return result.trim();
}

/**
 * Convert Notion's custom <table> XML to markdown tables.
 */
function convertTablesToMarkdown(content: string): string {
	return content.replace(/<table[^>]*>([\s\S]*?)<\/table>/g, (_match, tableBody: string) => {
		const rows: string[][] = [];
		const rowRegex = /<tr>([\s\S]*?)<\/tr>/g;
		let rowMatch;

		while ((rowMatch = rowRegex.exec(tableBody)) !== null) {
			const cells: string[] = [];
			const cellRegex = /<td>([\s\S]*?)<\/td>/g;
			let cellMatch;
			const rowContent = rowMatch[1] ?? "";

			while ((cellMatch = cellRegex.exec(rowContent)) !== null) {
				const cell = (cellMatch[1] ?? "")
					.replace(/<[^>]+>/g, "")
					.replace(/\n/g, " ")
					.trim();
				cells.push(cell);
			}

			rows.push(cells);
		}

		if (rows.length === 0) return "";

		const header = rows[0]!;
		const lines: string[] = [];
		// First row is the header
		lines.push("| " + header.join(" | ") + " |");
		lines.push("| " + header.map(() => "---").join(" | ") + " |");

		for (let i = 1; i < rows.length; i++) {
			lines.push("| " + rows[i]!.join(" | ") + " |");
		}

		return "\n" + lines.join("\n") + "\n";
	});
}
