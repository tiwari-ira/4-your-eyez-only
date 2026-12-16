import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
await mkdir('dist/server', {recursive:true});
for (const directory of ['.openai', 'drizzle']) await cp(directory, 'dist/' + directory, {recursive:true});
const assets = {};
for (const name of ['index.html','app.js','site.css','icon.svg','manifest.webmanifest']) assets[name] = await readFile('web/' + name, 'utf8');
const worker = await readFile('worker/index.js','utf8');
await writeFile('dist/server/index.js', 'const assets = ' + JSON.stringify(assets) + ';\n' + worker);
