// Copies the self-contained Transformers.js browser bundle (Apache-2.0) into public/vendor, where the
// on-device Quran model worker (public/quran-model-worker.js) loads it. Runs before `dev` and `build`.
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const pkgDir = resolve(root, "node_modules/@huggingface/transformers");
const out = resolve(root, "public/vendor");
const { version } = JSON.parse(await readFile(resolve(pkgDir, "package.json"), "utf8"));
await mkdir(out, { recursive: true });
await copyFile(resolve(pkgDir, "dist/transformers.min.js"), resolve(out, "transformers.min.js"));
await copyFile(resolve(pkgDir, "LICENSE"), resolve(out, "transformers.LICENSE.txt"));
await writeFile(resolve(out, "transformers.version.txt"), `${version}\n`);
console.log(`Transformers.js ${version} copied to public/vendor`);
