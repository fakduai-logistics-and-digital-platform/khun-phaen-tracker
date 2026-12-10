declare module "prettier2/esm/standalone.mjs" {
  const prettier: {
    format(source: string, options: { parser: string; plugins: unknown[] }): string;
    doc: unknown;
  };
  export default prettier;
}

declare module "*.wasm?url" {
  const url: string;
  export default url;
}
