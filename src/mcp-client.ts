import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js";
import type { OAuthClientMetadata, OAuthClientInformationMixed, OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import { Notice } from "obsidian";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { shell } = require("electron") as { shell: { openExternal: (url: string) => Promise<void> } };
import * as http from "http";
import { extractPageId } from "./utils";

const NOTION_MCP_URL = "https://mcp.notion.com/mcp";
const CALLBACK_PORT_START = 38391;
const CALLBACK_PORT_END = 38399;
const CALLBACK_PATH = "/callback";

/**
 * Persistent data stored via plugin.saveData() / plugin.loadData().
 */
export interface McpAuthData {
	tokens?: OAuthTokens;
	clientInfo?: OAuthClientInformationMixed;
	codeVerifier?: string;
}

type SaveDataFn = (data: McpAuthData) => Promise<void>;
type LoadDataFn = () => Promise<McpAuthData>;

/**
 * OAuthClientProvider implementation for Obsidian (Electron).
 *
 * - Opens the authorization URL in the system browser
 * - Spins up a temporary local HTTP server to capture the OAuth callback
 * - Persists tokens and client registration via plugin data
 */
class ObsidianOAuthProvider implements OAuthClientProvider {
	private _data: McpAuthData;
	private _saveFn: SaveDataFn;
	private _authResolve?: (code: string) => void;
	private _callbackServer?: http.Server;
	private _activePort: number = CALLBACK_PORT_START;

	constructor(data: McpAuthData, saveFn: SaveDataFn) {
		this._data = data;
		this._saveFn = saveFn;
	}

	private get _redirectUri(): string {
		return `http://localhost:${this._activePort}${CALLBACK_PATH}`;
	}

	get redirectUrl(): string {
		return this._redirectUri;
	}

	get clientMetadata(): OAuthClientMetadata {
		return {
			redirect_uris: [`http://localhost:${this._activePort}${CALLBACK_PATH}`],
			client_name: "Obsidian Notion Sync",
			grant_types: ["authorization_code", "refresh_token"],
			response_types: ["code"],
			token_endpoint_auth_method: "none",
		} as OAuthClientMetadata;
	}

	async clientInformation(): Promise<OAuthClientInformationMixed | undefined> {
		return this._data.clientInfo;
	}

	async saveClientInformation(info: OAuthClientInformationMixed): Promise<void> {
		this._data.clientInfo = info;
		await this._saveFn(this._data);
	}

	async tokens(): Promise<OAuthTokens | undefined> {
		return this._data.tokens;
	}

	async saveTokens(tokens: OAuthTokens): Promise<void> {
		this._data.tokens = tokens;
		await this._saveFn(this._data);
	}

	async redirectToAuthorization(authorizationUrl: URL): Promise<void> {
		// Start local callback server before opening the browser
		await this._startCallbackServer();

		// Open in system browser via Electron
		shell.openExternal(authorizationUrl.toString());
		new Notice("Notion authorization opened in your browser. Please approve access.");
	}

	async saveCodeVerifier(codeVerifier: string): Promise<void> {
		this._data.codeVerifier = codeVerifier;
		await this._saveFn(this._data);
	}

	async codeVerifier(): Promise<string> {
		return this._data.codeVerifier ?? "";
	}

	async invalidateCredentials(scope: "all" | "client" | "tokens" | "verifier"): Promise<void> {
		if (scope === "all" || scope === "tokens") {
			delete this._data.tokens;
		}
		if (scope === "all" || scope === "client") {
			delete this._data.clientInfo;
		}
		if (scope === "all" || scope === "verifier") {
			delete this._data.codeVerifier;
		}
		await this._saveFn(this._data);
	}

	/**
	 * Wait for the OAuth callback to arrive. Returns the authorization code.
	 */
	waitForCallback(): Promise<string> {
		return new Promise((resolve, reject) => {
			this._authResolve = resolve;

			// Timeout after 5 minutes
			setTimeout(() => {
				this._stopCallbackServer();
				reject(new Error("OAuth callback timed out after 5 minutes"));
			}, 5 * 60 * 1000);
		});
	}

	private async _startCallbackServer(): Promise<void> {
		if (this._callbackServer) return;

		const server = http.createServer((req, res) => {
			const url = new URL(req.url ?? "/", `http://localhost:${this._activePort}`);

			if (url.pathname !== CALLBACK_PATH) {
				res.writeHead(404);
				res.end("Not found");
				return;
			}

			const code = url.searchParams.get("code");
			const error = url.searchParams.get("error");

			if (error) {
				res.writeHead(200, { "Content-Type": "text/html" });
				res.end("<html><body><h2>Authorization failed</h2><p>You can close this tab.</p></body></html>");
				this._stopCallbackServer();
				return;
			}

			if (code) {
				res.writeHead(200, { "Content-Type": "text/html" });
				res.end("<html><body><h2>Authorization successful!</h2><p>You can close this tab and return to Obsidian.</p></body></html>");
				this._authResolve?.(code);
				this._stopCallbackServer();
			} else {
				res.writeHead(400);
				res.end("Missing authorization code");
			}
		});

		// Try ports in range until one is available
		for (let port = CALLBACK_PORT_START; port <= CALLBACK_PORT_END; port++) {
			try {
				await new Promise<void>((resolve, reject) => {
					server.once("error", reject);
					server.listen(port, "127.0.0.1", () => {
						server.removeAllListeners("error");
						resolve();
					});
				});
				this._activePort = port;
				this._callbackServer = server;
				return;
			} catch {
				// Port in use, try next
			}
		}

		throw new Error(`No available port in range ${CALLBACK_PORT_START}-${CALLBACK_PORT_END} for OAuth callback`);
	}

	private _stopCallbackServer(): void {
		this._callbackServer?.close();
		this._callbackServer = undefined;
	}

	destroy(): void {
		this._stopCallbackServer();
	}
}

/**
 * Wrapper around the MCP Client that handles connection lifecycle and tool calls.
 */
export class NotionMcpClient {
	private _client: Client | null = null;
	private _transport: StreamableHTTPClientTransport | null = null;
	private _authProvider: ObsidianOAuthProvider;
	private _connected = false;

	constructor(data: McpAuthData, saveFn: SaveDataFn) {
		this._authProvider = new ObsidianOAuthProvider(data, saveFn);
	}

	get isConnected(): boolean {
		return this._connected;
	}

	get isAuthenticated(): boolean {
		return this._authProvider !== undefined;
	}

	/**
	 * Connect to the Notion MCP server.
	 * If no tokens exist, this will trigger the OAuth flow (browser redirect).
	 */
	async connect(): Promise<void> {
		this._client = new Client(
			{ name: "obsidian-notion-sync", version: "1.0.0" },
		);

		this._transport = new StreamableHTTPClientTransport(
			new URL(NOTION_MCP_URL),
			{ authProvider: this._authProvider },
		);

		try {
			await this._client.connect(this._transport);
			this._connected = true;
			new Notice("Connected to Notion MCP server.");
		} catch (e: unknown) {
			// If we get an UnauthorizedError, the OAuth redirect was triggered.
			// Wait for the callback and finish auth.
			if (e instanceof UnauthorizedError) {

				new Notice("Waiting for Notion authorization...");
				const code = await this._authProvider.waitForCallback();
				await this._transport.finishAuth(code);

				// Retry connection
				await this._client.connect(this._transport);
				this._connected = true;
				new Notice("Connected to Notion MCP server.");
			} else {
				throw e;
			}
		}
	}

	/**
	 * Disconnect from the MCP server and clean up.
	 */
	async disconnect(): Promise<void> {
		if (this._transport) {
			try {
				await this._transport.terminateSession();
			} catch {
				// Ignore errors during cleanup
			}
			await this._transport.close();
		}
		this._client = null;
		this._transport = null;
		this._connected = false;
		this._authProvider.destroy();
	}

	/**
	 * Call an MCP tool by name with the given arguments.
	 */
	async callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
		if (!this._client || !this._connected) {
			throw new Error("Not connected to Notion MCP server. Please connect first.");
		}

		console.log(`[notion-sync] callTool: ${name}`, args);
		const result = await this._client.callTool({ name, arguments: args });
		console.log(`[notion-sync] result: ${name}`, JSON.stringify(result, null, 2));

		if (result.isError) {
			const content = result.content as Array<{ type: string; text?: string }> | undefined;
			const errorText = content
				?.map((c) => c.type === "text" ? c.text : JSON.stringify(c))
				.join("\n") ?? "Unknown MCP tool error";
			throw new Error(`MCP tool '${name}' failed: ${errorText}`);
		}

		return result;
	}

	/**
	 * Fetch a Notion page's content via the MCP server.
	 * Returns the text content from the tool response.
	 */
	async fetchPage(notionUrl: string): Promise<string> {
		const result = await this.callTool("notion-fetch", { id: notionUrl }) as {
			content?: Array<{ type: string; text?: string }>;
		};

		return result.content
			?.filter((c) => c.type === "text")
			.map((c) => c.text ?? "")
			.join("\n") ?? "";
	}

	/**
	 * Update a Notion page's content via the MCP server.
	 * Uses two calls: replace_content for the body, update_properties for the title.
	 */
	async updatePage(notionUrl: string, title: string, markdown: string): Promise<void> {
		const pageId = extractPageId(notionUrl);

		// Replace page content with new markdown
		await this.callTool("notion-update-page", {
			data: {
				page_id: pageId,
				command: "replace_content",
				new_str: markdown,
			},
		});

		// Update the page title
		await this.callTool("notion-update-page", {
			data: {
				page_id: pageId,
				command: "update_properties",
				properties: { title: title },
			},
		});
	}

	/**
	 * List available tools on the server (useful for debugging).
	 */
	async listTools(): Promise<unknown> {
		if (!this._client || !this._connected) {
			throw new Error("Not connected to Notion MCP server.");
		}
		return await this._client.listTools();
	}
}
