import { cp, mkdir, writeFile } from 'node:fs/promises';
import './build.mjs';

const directory='dist/pages';
await mkdir(directory,{recursive:true});
await cp('dist/server/index.js',directory+'/_worker.js');
await writeFile(directory+'/index.html','<!doctype html><html lang="en"><meta charset="utf-8"><meta name="robots" content="noindex"><title>4 Your Eyez Only</title><p>The archive is starting up.</p></html>\n');
