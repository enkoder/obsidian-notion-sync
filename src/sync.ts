import { App, Notice, TFile } from "obsidian";
import { NotionMcpClient } from "./mcp-client";
import { preprocessForNotion, notionResponseToMarkdown, extractNotionTitle } from "./converter";
import { splitFrontmatterAndBody, joinFrontmatterAndBody } from "./utils";

export type SyncDirection = "push" | "pull";

interface SyncResult {
	file: string;
	direction?: SyncDirection;
	success: boolean;
	error?: string;
}

function getSyncDirection(frontmatter: Record<string, unknown> | undefined): SyncDirection {
	const dir = frontmatter?.["sync"];
	if (dir === "push") return "push";
	if (dir === "pull") return "pull";
	throw new Error('Frontmatter must include sync: "push" or "pull"');
}

/**
 * Sync a single file with Notion via MCP.
 */
export async function syncFile(app: App, client: NotionMcpClient, file: TFile): Promise<SyncResult> {
	try {
		const metadata = app.metadataCache.getFileCache(file);
		const notionUrl = metadata?.frontmatter?.["url"];
		if (!notionUrl) {
			return { file: file.path, success: false, error: "No url in frontmatter" };
		}

		const direction = getSyncDirection(metadata?.frontmatter);
		const content = await app.vault.read(file);
		const { frontmatter, body } = splitFrontmatterAndBody(content);

		if (direction === "push") {
			const preprocessed = preprocessForNotion(body);
			await client.updatePage(notionUrl, file.basename, preprocessed);
		} else {
			const notionRaw = await client.fetchPage(notionUrl);
			const notionContent = notionResponseToMarkdown(notionRaw);
			const title = extractNotionTitle(notionRaw);

			// Update frontmatter with title if extracted
			let updatedFrontmatter = frontmatter;
			if (title) {
				if (updatedFrontmatter.includes("title:")) {
					updatedFrontmatter = updatedFrontmatter.replace(/^title:.*$/m, `title: "${title}"`);
				} else {
					// Insert title before the closing ---
					updatedFrontmatter = updatedFrontmatter.replace(/---\n?$/, `title: "${title}"\n---\n`);
				}
			}

			const newContent = joinFrontmatterAndBody(updatedFrontmatter, notionContent);
			await app.vault.modify(file, newContent);
		}

		return { file: file.path, direction, success: true };
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return { file: file.path, success: false, error: msg };
	}
}

/**
 * Find all vault files that have a notion_url in their frontmatter.
 */
export function findNotionLinkedFiles(app: App): TFile[] {
	const files: TFile[] = [];
	for (const file of app.vault.getMarkdownFiles()) {
		const meta = app.metadataCache.getFileCache(file);
		if (meta?.frontmatter?.["url"]) {
			files.push(file);
		}
	}
	return files;
}

/**
 * Sync all Notion-linked files with progress notices.
 */
export async function syncAllFiles(app: App, client: NotionMcpClient): Promise<void> {
	const files = findNotionLinkedFiles(app);

	if (files.length === 0) {
		new Notice("No files with url found.");
		return;
	}

	new Notice(`Syncing ${files.length} Notion-linked file(s)...`);

	const results: SyncResult[] = [];
	for (let i = 0; i < files.length; i++) {
		const file = files[i]!;
		new Notice(`Syncing (${i + 1}/${files.length}): ${file.basename}`);
		const result = await syncFile(app, client, file);
		results.push(result);
	}

	const succeeded = results.filter((r) => r.success);
	const failed = results.filter((r) => !r.success);

	if (failed.length === 0) {
		const summary = succeeded.map((r) => `  ${r.file} (${r.direction})`).join("\n");
		new Notice(`Notion sync complete: ${succeeded.length}/${results.length} files synced.\n${summary}`);
	} else {
		new Notice(
			`Notion sync done: ${succeeded.length} succeeded, ${failed.length} failed.\n` +
				failed.map((f) => `  ${f.file}: ${f.error}`).join("\n"),
			10000,
		);
	}
}
