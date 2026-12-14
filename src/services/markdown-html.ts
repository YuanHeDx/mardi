import DOMPurify from "dompurify";
import MarkdownIt from "markdown-it";
import type {
  MarkdownIt as MarkdownItInstance,
  RendererRule,
} from "markdown-it";
import taskLists from "markdown-it-task-lists";
import type { RenderedMarkdown } from "../core/ports/markdown-renderer";

function isLocalImage(source: string): boolean {
  return !/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(source);
}

interface MarkdownEnvironment {
  localImageSources: Set<string>;
}

export class MarkdownHtml {
  private readonly parser: MarkdownItInstance;

  constructor(highlight?: (code: string, language: string) => string) {
    this.parser = new MarkdownIt({
      html: false,
      linkify: true,
      typographer: true,
      highlight,
    }).use(taskLists, { enabled: true, label: true, labelAfter: true });

    const originalImageRule: RendererRule =
      this.parser.renderer.rules.image ??
      ((tokens, index, options, _environment, renderer) =>
        renderer.renderToken(tokens, index, options));

    this.parser.renderer.rules.image = (
      tokens,
      index,
      options,
      environment,
      renderer,
    ) => {
      const token = tokens[index];
      const rawImageSource = token.attrGet("src");
      const imageSource =
        typeof rawImageSource === "string" ? rawImageSource : "";

      if (isLocalImage(imageSource)) {
        const markdownEnvironment = environment as unknown as
          | MarkdownEnvironment
          | undefined;
        markdownEnvironment?.localImageSources.add(imageSource);
        token.attrSet("data-local-image", imageSource);
        token.attrSet(
          "src",
          "data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=",
        );
      }

      token.attrSet("loading", "lazy");
      return originalImageRule(
        tokens,
        index,
        options,
        environment,
        renderer,
      );
    };
  }

  render(source: string): RenderedMarkdown {
    const localImageSources = new Set<string>();

    const rendered = this.parser.render(source, { localImageSources });
    const sanitized = DOMPurify.sanitize(rendered, {
      ADD_ATTR: ["data-local-image", "target", "rel"],
    });
    return { html: sanitized, localImageSources: [...localImageSources] };
  }
}
