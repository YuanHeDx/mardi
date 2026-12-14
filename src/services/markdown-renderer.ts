import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import css from "highlight.js/lib/languages/css";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import markdownLanguage from "highlight.js/lib/languages/markdown";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import { MarkdownHtml } from "./markdown-html";
import type {
  MarkdownRenderer,
  RenderedMarkdown,
} from "../core/ports/markdown-renderer";

for (const [name, language] of Object.entries({
  bash,
  css,
  html: xml,
  javascript,
  json,
  markdown: markdownLanguage,
  typescript,
  xml,
})) {
  hljs.registerLanguage(name, language);
}

function wrapSelectableText(html: string): string {
  const template = document.createElement("template");
  template.innerHTML = html;
  const walker = document.createTreeWalker(template.content, 4);
  const textNodes: Text[] = [];
  let node: Text | null;

  while ((node = walker.nextNode() as Text | null)) {
    if (/\S/u.test(node.data)) textNodes.push(node);
  }

  for (const textNode of textNodes) {
    const wrapper = document.createElement("span");
    wrapper.className = "markdown-text";
    textNode.replaceWith(wrapper);
    wrapper.append(textNode);
  }

  return template.innerHTML;
}

export class SafeMarkdownRenderer implements MarkdownRenderer {
  private readonly parser = new MarkdownHtml((code, language) =>
    language && hljs.getLanguage(language) ? hljs.highlight(code, { language }).value : "",
  );

  render(source: string): RenderedMarkdown {
    const { html, localImageSources } = this.parser.render(source);
    return { html: wrapSelectableText(html), localImageSources };
  }
}

export const markdownRenderer = new SafeMarkdownRenderer();
