import prettier from "prettier2/esm/standalone.mjs";

/** prettier-plugin-rust imports Prettier 2's CommonJS doc.js; Vite aliases that import to this ESM copy. */
export default prettier.doc;
