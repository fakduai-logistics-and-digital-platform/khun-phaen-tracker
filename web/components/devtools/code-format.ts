import type { CodeLanguage } from "./shiki-highlight";

async function prettierFormat(code: string, lang: Exclude<CodeLanguage, "python" | "go" | "rust">) {
  const prettier = await import("prettier/standalone");
  const plugins =
    lang === "html"
      ? [import("prettier/plugins/html"), import("prettier/plugins/postcss"), import("prettier/plugins/babel"), import("prettier/plugins/estree")]
      : lang === "markdown"
        ? [import("prettier/plugins/markdown")]
        : lang === "javascript"
          ? [import("prettier/plugins/babel"), import("prettier/plugins/estree")]
          : [import("prettier/plugins/typescript"), import("prettier/plugins/estree")];
  const parser = { html: "html", markdown: "markdown", javascript: "babel", typescript: "typescript" }[lang];
  return prettier.format(code, { parser, plugins: await Promise.all(plugins) });
}

/** prettier-plugin-rust only works with Prettier 2, so Rust uses its own copy of Prettier. */
async function rustFormat(code: string) {
  const [{ default: prettier }, rust] = await Promise.all([
    import("prettier2/esm/standalone.mjs"),
    import("prettier-plugin-rust"),
  ]);
  return prettier.format(code, { parser: "jinx-rust", plugins: [rust] });
}

async function goFormat(code: string) {
  const [{ default: init, format }, { default: wasmUrl }] = await Promise.all([
    import("@wasm-fmt/gofmt/web"),
    import("@wasm-fmt/gofmt/gofmt.wasm?url"),
  ]);
  await init(wasmUrl);
  return format(code);
}

async function pythonFormat(code: string) {
  const [{ default: init, format }, { default: wasmUrl }] = await Promise.all([
    import("@wasm-fmt/ruff_fmt/web"),
    import("@wasm-fmt/ruff_fmt/ruff_fmt_bg.wasm?url"),
  ]);
  await init(wasmUrl);
  return format(code);
}

/** Throws with the formatter's message when the code does not parse. */
export function formatCode(code: string, lang: CodeLanguage): Promise<string> {
  switch (lang) {
    case "go":
      return goFormat(code);
    case "python":
      return pythonFormat(code);
    case "rust":
      return rustFormat(code);
    default:
      return prettierFormat(code, lang);
  }
}
