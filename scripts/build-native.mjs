import { mkdir, rm, copyFile, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const out = resolve('native-www');
const assets = ['index.html','supabase.js','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png','muscle-front.png','muscle-back.png','muscle-female-hd.png','Gerion-Demo.otf','Alatsi-Regular.ttf'];
await rm(out,{recursive:true,force:true});
await mkdir(out,{recursive:true});
for (const file of assets) await copyFile(file,resolve(out,file));
const html = await readFile(resolve(out,'index.html'),'utf8');
// Native builds use bundled assets, not the PWA service worker.
const patched = html.replaceAll("'serviceWorker' in navigator","false");
if (patched === html) throw new Error('Expected PWA service worker checks not found; review native build.');
await writeFile(resolve(out,'index.html'),patched);
console.log('Native web bundle ready.');
