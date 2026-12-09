import type { HighlighterCore } from "shiki/core";

let highlighterPromise: Promise<HighlighterCore> | null = null;

function getHighlighter() {
  highlighterPromise ??= (async () => {
    const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([
      import("shiki/core"),
      import("shiki/engine/javascript"),
    ]);
    return createHighlighterCore({
      themes: [import("shiki/themes/github-light.mjs"), import("shiki/themes/github-dark.mjs")],
      langs: [import("shiki/langs/html.mjs"), import("shiki/langs/css.mjs"), import("shiki/langs/javascript.mjs")],
      engine: createJavaScriptRegexEngine(),
    });
  })();
  return highlighterPromise;
}

export async function highlightHtml(code: string) {
  const highlighter = await getHighlighter();
  const html = highlighter.codeToHtml(code, {
    lang: "html",
    themes: { light: "github-light", dark: "github-dark" },
    defaultColor: false,
  });
  return html.replace(' tabindex="0"', "");
}
