import { MarkdownView, Notice, Plugin } from "obsidian";
import { NotionSyncSettingTab } from "./settings";
import { NotionMcpClient } from "./mcp-client";
import type { McpAuthData } from "./mcp-client";
import { syncFile, syncAllFiles } from "./sync";

export default class NotionSyncPlugin extends Plugin {
	mcpClient: NotionMcpClient | null = null;
	private _authData: McpAuthData = {};

	async onload() {
		await this.loadAuthData();

		// Ribbon icon — sync all Notion-linked files
		this.addRibbonIcon("refresh-cw", "Sync all Notion-linked files", async () => {
			await this.runSyncAll();
		});

		// Command: connect to Notion
		this.addCommand({
			id: "connect-notion",
			name: "Connect to Notion",
			callback: async () => {
				try {
					await this.connectMcp();
				} catch (e) {
					const msg = e instanceof Error ? e.message : String(e);
					new Notice(`Connection failed: ${msg}`, 8000);
				}
			},
		});

		// Command: sync current file
		this.addCommand({
			id: "sync-current-file",
			name: "Sync current file with Notion",
			checkCallback: (checking: boolean) => {
				const view = this.app.workspace.getActiveViewOfType(MarkdownView);
				if (!view?.file) return false;

				const meta = this.app.metadataCache.getFileCache(view.file);
				if (!meta?.frontmatter?.["url"]) return false;

				if (!checking) {
					this.runSyncFile(view.file);
				}
				return true;
			},
		});

		// Command: sync all files
		this.addCommand({
			id: "sync-all-files",
			name: "Sync all Notion-linked files",
			callback: async () => {
				await this.runSyncAll();
			},
		});

		// Command: list available MCP tools (debug)
		this.addCommand({
			id: "list-tools",
			name: "List available Notion MCP tools (debug)",
			callback: async () => {
				const client = await this.ensureConnected();
				if (!client) return;
				try {
					const tools = await client.listTools();
					console.log("Notion MCP tools:", JSON.stringify(tools, null, 2));
					new Notice("Tools logged to developer console (Cmd+Opt+I)");
				} catch (e) {
					const msg = e instanceof Error ? e.message : String(e);
					new Notice(`Failed to list tools: ${msg}`, 8000);
				}
			},
		});

		// Settings tab
		this.addSettingTab(new NotionSyncSettingTab(this.app, this));

		// Auto-connect if we have stored tokens
		if (this._authData.tokens) {
			try {
				await this.connectMcp();
			} catch (e) {
				const msg = e instanceof Error ? e.message : String(e);
				console.warn("[notion-sync] Auto-connect failed:", msg);
				new Notice("Notion auto-connect failed. Use 'Connect to Notion' to reconnect.", 5000);
			}
		}
	}

	async onunload() {
		await this.mcpClient?.disconnect();
		this.mcpClient = null;
	}

	async connectMcp(): Promise<void> {
		if (this.mcpClient?.isConnected) {
			new Notice("Already connected to Notion.");
			return;
		}

		// Disconnect any existing client
		await this.mcpClient?.disconnect();

		this.mcpClient = new NotionMcpClient(
			this._authData,
			async (data) => {
				this._authData = data;
				await this.saveData(data);
			},
		);

		await this.mcpClient.connect();
	}

	async disconnectMcp(): Promise<void> {
		await this.mcpClient?.disconnect();
		this.mcpClient = null;
	}

	async clearCredentials(): Promise<void> {
		await this.disconnectMcp();
		this._authData = {};
		await this.saveData(this._authData);
	}

	private async ensureConnected(): Promise<NotionMcpClient | null> {
		if (this.mcpClient?.isConnected) {
			return this.mcpClient;
		}

		new Notice("Not connected to Notion. Connecting...");
		try {
			await this.connectMcp();
			return this.mcpClient;
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			new Notice(`Failed to connect to Notion: ${msg}`, 8000);
			return null;
		}
	}

	private async runSyncFile(file: import("obsidian").TFile): Promise<void> {
		const client = await this.ensureConnected();
		if (!client) return;

		new Notice(`Syncing ${file.basename} with Notion...`);
		const result = await syncFile(this.app, client, file);

		if (result.success) {
			new Notice(`Synced ${file.basename} (${result.direction}) successfully.`);
		} else {
			new Notice(`Failed to sync ${file.basename}: ${result.error}`, 8000);
		}
	}

	private async runSyncAll(): Promise<void> {
		const client = await this.ensureConnected();
		if (!client) return;
		await syncAllFiles(this.app, client);
	}

	private async loadAuthData(): Promise<void> {
		this._authData = (await this.loadData() as McpAuthData) ?? {};
	}
}
