import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const project = path.dirname(here);
const publicFiles = [
  'index.html','fallback_index.js','assets/desk.css','assets/desk.js',
  'assets/i18n.js','assets/demo-data.js','assets/demo.js'
];

export async function build(file = path.join(here,'dist/server/index.js')) {
  const assets = {};
  for (const name of publicFiles) {
    const type = name.endsWith('.html') ? 'text/html' : name.endsWith('.css') ? 'text/css' : 'application/javascript';
    const asset = [type + '; charset=utf-8', await fs.readFile(path.join(project,name),'utf8')];
    assets['/final/' + name] = asset;
    if (name === 'index.html') assets['/final/'] = asset;
  }
  // The tagged Windows release includes its immutable source identity. A development checkout
  // intentionally has no published version until the private release is packaged.
  try {
    const raw = await fs.readFile(path.join(project, 'release.json'), 'utf8');
    const stamp = JSON.parse(raw);
    if (!/^v\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(stamp.version) ||
        !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(stamp.commit)) throw new Error('Invalid source manifest');
    assets['/final/release.json'] = ['application/json; charset=utf-8', raw];
    const files = Object.fromEntries([...publicFiles, 'release.json'].map(name => [
      name, createHash('sha256').update(assets['/final/' + name][1], 'utf8').digest('hex')
    ]));
    assets['/final/integrity.json'] = ['application/json; charset=utf-8',
      JSON.stringify({version:stamp.version, commit:stamp.commit, algorithm:'sha256', files}) + '\n'];
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  const modules = await Promise.all(['http.js','final-room.js','entry.js'].map(name =>
    fs.readFile(path.join(here,'worker',name),'utf8')));
  const tone = (await fs.readFile(path.join(here,'worker/reply-tone.js'),'utf8'))
    .replace(/^export (?=async function auditReplyTone)/gm,'');
  const voices = JSON.parse(await fs.readFile(path.join(project,'data/public_reply_tones.json'),'utf8'));
  const source = ['const ASSETS = ' + JSON.stringify(assets) + ';',
    'const AUDIT_TONES = ' + JSON.stringify(voices) + ';', tone, ...modules].join('\n');
  await fs.mkdir(path.dirname(file),{recursive:true});
  await fs.writeFile(file,source,'utf8');
  return file;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(await build());
}
