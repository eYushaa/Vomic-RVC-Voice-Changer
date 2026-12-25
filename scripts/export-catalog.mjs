// Write the built-in effect catalog as JSON, for `cargo run --example render_effects`.
// Usage: node scripts/export-catalog.mjs [out.json]
import { build } from "esbuild";
import { writeFile } from "node:fs/promises";

const { outputFiles } = await build({
    entryPoints: [new URL("../src/core/effects/catalog.ts", import.meta.url).pathname.replace(/^\/(\w:)/, "$1")],
    bundle: true,
    format: "esm",
    write: false,
});
const { allEffects } = await import(
    "data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64")
);
await writeFile(process.argv[2] ?? "catalog.json", JSON.stringify(allEffects, null, 1));
console.log(`${allEffects.length} effects`);
