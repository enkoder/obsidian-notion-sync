import { describe, it, expect } from "vitest";
import { preprocessForNotion, notionResponseToMarkdown, extractNotionTitle } from "./converter";

describe("preprocessForNotion", () => {
	it("converts image embeds", () => {
		expect(preprocessForNotion("![[photo.png]]")).toBe("![photo.png](photo.png)");
	});

	it("converts aliased wikilinks", () => {
		expect(preprocessForNotion("[[My Page|click here]]")).toBe("[click here](My Page)");
	});

	it("converts plain wikilinks", () => {
		expect(preprocessForNotion("[[My Page]]")).toBe("[My Page](My Page)");
	});

	it("removes .base embeds", () => {
		expect(preprocessForNotion("![[Something.base]]")).toBe("");
	});

	it("removes block IDs", () => {
		expect(preprocessForNotion("Some text ^block-123")).toBe("Some text");
	});

	it("cleans excessive blank lines", () => {
		expect(preprocessForNotion("a\n\n\n\nb")).toBe("a\n\nb");
	});

	it("handles mixed content", () => {
		const input = [
			"# Title",
			"",
			"See [[Other Page|the link]] and ![[image.png]]",
			"",
			"![[data.base]]",
			"",
			"",
			"",
			"End ^ref-123",
		].join("\n");

		const result = preprocessForNotion(input);
		expect(result).toContain("[the link](Other Page)");
		expect(result).toContain("![image.png](image.png)");
		expect(result).not.toContain(".base");
		expect(result).not.toContain("^ref-123");
		expect(result).not.toContain("\n\n\n");
	});
});

describe("notionResponseToMarkdown", () => {
	it("extracts content from XML response", () => {
		const raw = '<page><content>Hello **world**</content></page>';
		expect(notionResponseToMarkdown(raw)).toBe("Hello **world**");
	});

	it("handles JSON-wrapped response", () => {
		const raw = JSON.stringify({ text: "<page><content>Test content</content></page>" });
		expect(notionResponseToMarkdown(raw)).toBe("Test content");
	});

	it("strips span tags", () => {
		const raw = "<content><span style='bold'>text</span></content>";
		expect(notionResponseToMarkdown(raw)).toBe("text");
	});

	it("converts unknown tags with URLs to links", () => {
		const raw = '<content><unknown url="{{https://example.com}}"/></content>';
		expect(notionResponseToMarkdown(raw)).toBe("[Notion link](https://example.com)");
	});

	it("removes empty-block tags", () => {
		const raw = "<content>before<empty-block/>after</content>";
		expect(notionResponseToMarkdown(raw)).toBe("beforeafter");
	});

	it("unwraps URL wrappers", () => {
		const raw = "<content>{{https://example.com}}</content>";
		expect(notionResponseToMarkdown(raw)).toBe("https://example.com");
	});

	it("unescapes backslash-escaped characters", () => {
		const raw = "<content>\\~strikethrough\\~ and \\$math\\$</content>";
		expect(notionResponseToMarkdown(raw)).toBe("~strikethrough~ and $math$");
	});

	it("strips ancestor-path and properties blocks", () => {
		const raw = "<page><ancestor-path>Some / Path</ancestor-path><properties>key: val</properties><content>Body</content></page>";
		expect(notionResponseToMarkdown(raw)).toBe("Body");
	});

	it("converts tables to markdown", () => {
		const raw = "<content><table><tr><td>A</td><td>B</td></tr><tr><td>1</td><td>2</td></tr></table></content>";
		const result = notionResponseToMarkdown(raw);
		expect(result).toContain("| A | B |");
		expect(result).toContain("| --- | --- |");
		expect(result).toContain("| 1 | 2 |");
	});

	it("falls back to stripping XML when no content block", () => {
		const raw = "Just <span>plain</span> text";
		expect(notionResponseToMarkdown(raw)).toBe("Just plain text");
	});
});

describe("extractNotionTitle", () => {
	it("extracts title from properties block", () => {
		const raw = '<page><properties><property name="title">My Page Title</property></properties><content>Body</content></page>';
		expect(extractNotionTitle(raw)).toBe("My Page Title");
	});

	it("strips HTML from title", () => {
		const raw = '<page><properties><property name="title"><span>Styled Title</span></property></properties><content>Body</content></page>';
		expect(extractNotionTitle(raw)).toBe("Styled Title");
	});

	it("falls back to first heading", () => {
		const raw = "<page><content># Page Heading\n\nBody text</content></page>";
		expect(extractNotionTitle(raw)).toBe("Page Heading");
	});

	it("handles JSON-wrapped response", () => {
		const raw = JSON.stringify({ text: '<page><properties><property name="title">JSON Title</property></properties><content>x</content></page>' });
		expect(extractNotionTitle(raw)).toBe("JSON Title");
	});

	it("returns null when no title found", () => {
		const raw = "<page><content>No heading here</content></page>";
		expect(extractNotionTitle(raw)).toBeNull();
	});
});
