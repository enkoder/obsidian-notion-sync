import { App, PluginSettingTab, Setting, Notice } from "obsidian";
import type NotionSyncPlugin from "./main";

export interface NotionSyncSettings {
	// OAuth data is stored separately via McpAuthData in plugin data
	// This interface is for any future non-auth settings
}

export const DEFAULT_SETTINGS: NotionSyncSettings = {};

export class NotionSyncSettingTab extends PluginSettingTab {
	plugin: NotionSyncPlugin;

	constructor(app: App, plugin: NotionSyncPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		containerEl.createEl("h2", { text: "Notion Sync Settings" });

		const isConnected = this.plugin.mcpClient?.isConnected ?? false;

		new Setting(containerEl)
			.setName("Notion Connection")
			.setDesc(
				isConnected
					? "Connected to Notion via MCP. You can disconnect and re-authorize if needed."
					: "Connect to Notion using OAuth. This will open your browser for authorization."
			)
			.addButton((btn) => {
				btn.setButtonText(isConnected ? "Disconnect" : "Connect to Notion")
					.setCta()
					.onClick(async () => {
						if (isConnected) {
							await this.plugin.disconnectMcp();
							new Notice("Disconnected from Notion.");
							this.display(); // refresh UI
						} else {
							try {
								await this.plugin.connectMcp();
								this.display(); // refresh UI
							} catch (e) {
								const msg = e instanceof Error ? e.message : String(e);
								new Notice(`Connection failed: ${msg}`, 8000);
							}
						}
					});
			});

		if (isConnected) {
			new Setting(containerEl)
				.setName("Clear stored credentials")
				.setDesc("Remove stored OAuth tokens. You will need to re-authorize on next connect.")
				.addButton((btn) => {
					btn.setButtonText("Clear credentials")
						.setWarning()
						.onClick(async () => {
							await this.plugin.clearCredentials();
							new Notice("Credentials cleared.");
							this.display();
						});
				});
		}
	}
}
