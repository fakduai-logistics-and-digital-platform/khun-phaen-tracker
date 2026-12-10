import type { HighlighterCore, LanguageInput } from "shiki/core";

export const CODE_LANGUAGES = ["html", "markdown", "javascript", "typescript", "python", "go", "rust"] as const;
export type CodeLanguage = (typeof CODE_LANGUAGES)[number];

const GRAMMARS: Record<CodeLanguage | "css", LanguageInput> = {
  html: () => import("shiki/langs/html.mjs"),
  css: () => import("shiki/langs/css.mjs"),
  markdown: () => import("shiki/langs/markdown.mjs"),
  javascript: () => import("shiki/langs/javascript.mjs"),
  typescript: () => import("shiki/langs/typescript.mjs"),
  python: () => import("shiki/langs/python.mjs"),
  go: () => import("shiki/langs/go.mjs"),
  rust: () => import("shiki/langs/rust.mjs"),
};

/** HTML embeds CSS and JavaScript, so those grammars load with it. */
const DEPENDENCIES: Partial<Record<CodeLanguage, (CodeLanguage | "css")[]>> = {
  html: ["css", "javascript"],
};

let highlighterPromise: Promise<HighlighterCore> | null = null;
const loaded = new Map<string, Promise<void>>();

function getHighlighter() {
  highlighterPromise ??= (async () => {
    const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([
      import("shiki/core"),
      import("shiki/engine/javascript"),
    ]);
    return createHighlighterCore({
      themes: [import("shiki/themes/github-light.mjs"), import("shiki/themes/github-dark.mjs")],
      langs: [],
      engine: createJavaScriptRegexEngine(),
    });
  })();
  return highlighterPromise;
}

function loadLanguage(highlighter: HighlighterCore, lang: CodeLanguage | "css") {
  let promise = loaded.get(lang);
  if (!promise) {
    promise = highlighter.loadLanguage(GRAMMARS[lang]);
    loaded.set(lang, promise);
  }
  return promise;
}

export async function highlightCode(code: string, lang: CodeLanguage) {
  const highlighter = await getHighlighter();
  await Promise.all([lang, ...(DEPENDENCIES[lang] ?? [])].map((l) => loadLanguage(highlighter, l)));
  const html = highlighter.codeToHtml(code, {
    lang,
    themes: { light: "github-light", dark: "github-dark" },
    defaultColor: false,
  });
  return html.replace(' tabindex="0"', "");
}
