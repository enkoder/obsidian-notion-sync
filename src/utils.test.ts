import { describe, it, expect } from "vitest";
import { extractPageId, splitFrontmatterAndBody, joinFrontmatterAndBody } from "./utils";

describe("extractPageId", () => {
	it("extracts ID from standard Notion URL with title slug", () => {
		const url = "https://www.notion.so/workspace/My-Page-Title-abc123def456abc123def456abc123de";
		expect(extractPageId(url)).toBe("abc123de-f456-abc1-23de-f456abc123de");
	});

	it("extracts ID from short Notion URL", () => {
		const url = "https://notion.so/abc123def456abc123def456abc123de";
		expect(extractPageId(url)).toBe("abc123de-f456-abc1-23de-f456abc123de");
	});

	it("extracts ID from URL with query params", () => {
		const url = "https://www.notion.so/workspace/Page-abc123def456abc123def456abc123de?v=some-view";
		expect(extractPageId(url)).toBe("abc123de-f456-abc1-23de-f456abc123de");
	});

	it("extracts UUID-formatted ID", () => {
		const url = "https://notion.so/abc123de-f456-abc1-23de-f456abc123de";
		expect(extractPageId(url)).toBe("abc123de-f456-abc1-23de-f456abc123de");
	});

	it("throws on invalid URL without page ID", () => {
		expect(() => extractPageId("https://notion.so/")).toThrow("Could not extract page ID");
	});

	it("throws on non-Notion URL", () => {
		expect(() => extractPageId("https://google.com/search")).toThrow("Could not extract page ID");
	});
});

describe("splitFrontmatterAndBody", () => {
	it("splits content with frontmatter", () => {
		const content = "---\ntitle: Test\nurl: https://notion.so/abc\n---\nBody content here";
		const result = splitFrontmatterAndBody(content);
		expect(result.frontmatter).toBe("---\ntitle: Test\nurl: https://notion.so/abc\n---\n");
		expect(result.body).toBe("Body content here");
	});

	it("returns empty frontmatter when none exists", () => {
		const content = "Just body content";
		const result = splitFrontmatterAndBody(content);
		expect(result.frontmatter).toBe("");
		expect(result.body).toBe("Just body content");
	});

	it("handles Windows line endings", () => {
		const content = "---\r\ntitle: Test\r\n---\r\nBody";
		const result = splitFrontmatterAndBody(content);
		expect(result.frontmatter).toBe("---\r\ntitle: Test\r\n---\r\n");
		expect(result.body).toBe("Body");
	});

	it("handles empty body", () => {
		const content = "---\ntitle: Test\n---\n";
		const result = splitFrontmatterAndBody(content);
		expect(result.frontmatter).toBe("---\ntitle: Test\n---\n");
		expect(result.body).toBe("");
	});
});

describe("joinFrontmatterAndBody", () => {
	it("joins frontmatter and body", () => {
		const result = joinFrontmatterAndBody("---\ntitle: Test\n---\n", "Body content");
		expect(result).toBe("---\ntitle: Test\n---\nBody content");
	});

	it("returns just body when no frontmatter", () => {
		expect(joinFrontmatterAndBody("", "Body only")).toBe("Body only");
	});

	it("adds newline if frontmatter doesn't end with one", () => {
		const result = joinFrontmatterAndBody("---\ntitle: Test\n---", "Body");
		expect(result).toBe("---\ntitle: Test\n---\nBody");
	});
});
