// Checks every product's input schema with Apify's own validator. In an empty folder: npm i @apify/input_schema ajv@8, then
// node vault/tools/check_input.mjs <that folder>
import { createRequire } from 'node:module'; import { readFileSync, readdirSync } from 'node:fs'; import { fileURLToPath, pathToFileURL } from 'node:url';
const req = createRequire(`${process.argv[2]}/x.js`); const Ajv = req('ajv/dist/2019').default;
const { validateInputSchema } = await import(pathToFileURL(req.resolve('@apify/input_schema')));
const V = fileURLToPath(new URL('..', import.meta.url));
for (const d of readdirSync(V).filter((x) => x.startsWith('actor-'))) {
    try { validateInputSchema(new Ajv({ strict: false }), JSON.parse(readFileSync(`${V}/${d}/.actor/input_schema.json`))); console.log(d, 'valid'); } catch (e) { console.log(d, 'INVALID', e.message); process.exitCode = 1; }
}
