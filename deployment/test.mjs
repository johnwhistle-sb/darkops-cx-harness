import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from './build.mjs';

const directory = await fs.mkdtemp(path.join(os.tmpdir(),'darkops-final-worker-'));
const outputFile = path.join(directory,'index.mjs');
const connection = new DatabaseSync(':memory:');
try {
  await build(outputFile);
  const worker = (await import(pathToFileURL(outputFile))).default;
  connection.exec(await fs.readFile(new URL('migrations/0001_final_room.sql',import.meta.url),'utf8'));
  const db = {
    withSession() { return this; },
    prepare(sql) {
      const statement = connection.prepare(sql);
      return {bind(...values) { return {
        first:async()=>statement.get(...values),
        run:async()=>({meta:{changes:statement.run(...values).changes}})
      }; }};
    }
  };
  const base = 'https://room.example';
  const call = (url, options={}) => worker.fetch(new Request(base+url,options),{DB:db});
  const publicFiles = ['index.html','fallback_index.js','assets/desk.css','assets/desk.js',
    'assets/i18n.js','assets/demo-data.js','assets/demo.js'];
  const existingStamp = await call('/final/release.json');
  assert.equal((await call('/final/integrity.json')).status, existingStamp.status);
  const tone = await call('/api/final-tone',{
    method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:'{"voice":"cx"}'
  });
  assert.equal(tone.status,200);
  assert.equal((await tone.json()).source,'local_fallback');

  // A stamped fixture exercises release builds even in development checkouts.
  const fixture = path.join(directory, 'fixture');
  const buildDir = path.join(fixture, 'deployment');
  await fs.mkdir(path.join(fixture, 'assets'), {recursive:true});
  await fs.mkdir(buildDir, {recursive:true});
  await fs.mkdir(path.join(fixture,'data'), {recursive:true});
  await fs.copyFile(new URL('../data/public_reply_tones.json',import.meta.url),
                    path.join(fixture,'data','public_reply_tones.json'));
  await fs.copyFile(new URL('build.mjs',import.meta.url), path.join(buildDir,'build.mjs'));
  await fs.cp(new URL('worker/',import.meta.url), path.join(buildDir,'worker'), {recursive:true});
  for (const name of publicFiles) await fs.copyFile(new URL('../'+name,import.meta.url),path.join(fixture,name));
  await fs.appendFile(path.join(fixture,'index.html'), '\r\n<!-- 원본 해시 검사 -->\r\n');
  const identity = {version:'v1.1.1',commit:'c'.repeat(40)};
  await fs.writeFile(path.join(fixture,'release.json'),JSON.stringify(identity)+'\n');
  const fixtureBuild = await import(pathToFileURL(path.join(buildDir,'build.mjs')));
  const fixtureOut = path.join(directory,'stamped.mjs');
  await fixtureBuild.build(fixtureOut);
  const releaseWorker = (await import(pathToFileURL(fixtureOut))).default;
  const fetchAsset = name=>releaseWorker.fetch(new Request(base+'/final/'+name),{DB:db});
  const integrity = await fetchAsset('integrity.json');
  assert.equal(integrity.status,200);
  assert.match(integrity.headers.get('Content-Type'),/^application\/json/);
  const manifest = await integrity.json();
  const expectedFiles = {};
  for (const name of [...publicFiles,'release.json']) {
    const bytes = await fs.readFile(path.join(fixture,name));
    assert.deepEqual(Buffer.from(await (await fetchAsset(name)).arrayBuffer()),bytes);
    expectedFiles[name] = createHash('sha256').update(bytes).digest('hex');
  }
  assert.deepEqual(manifest,{...identity,algorithm:'sha256',files:expectedFiles});
  const page = await call('/final/');
  assert.equal(page.status,200);
  assert.match(await page.text(),/assets\/demo\.js/);
  const cookie=page.headers.get('Set-Cookie').split(';')[0];
  assert.match(page.headers.get('Set-Cookie'), /HttpOnly; Secure; SameSite=Lax/);
  for (const route of ['/final/assets/desk.css','/final/assets/demo.js','/final/fallback_index.js']) {
    assert.equal((await call(route)).status,200);
  }
  for (const route of ['/api/ops/bootstrap','/final/data/faqs.csv','/final/ensapia_cx.db','/api/analyze']) {
    assert.equal((await call(route)).status,404);
  }
  const post=(data, cookieValue=cookie, url='/api/final-room/batch') => call(url,{
    method:'POST',headers:{Origin:base, 'Content-Type':'application/json',Cookie:cookieValue},body:JSON.stringify(data)});
  const start=await (await post({events:[]})).json();
  assert.equal(start.live.sample_count,19);
  const event={sample_key:'a'.repeat(24),event_key:'b'.repeat(32),event:'INTERIM_APPROVED',
    service:'HelloKittySweetDays',lang:'KO',created_at:'2026-12-09T00:00:00.000Z'};
  assert.equal((await post({events:[event]})).status,200);
  assert.equal((await post({events:[event]})).status,200);
  const readPath='/api/final-room/'+start.room;
  const reader=await call(readPath);
  assert.equal(reader.headers.get('Set-Cookie'),null);
  const result=(await reader.json()).live;
  assert.equal(result.sample_count,20);
  assert.equal(result.event_count,1);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].sample_no,20);
  assert.equal(result.events[0].sample_key,undefined);
  assert.equal((await post({events:[]},'',readPath)).status,405);
  const isolated=await (await post({events:[]},'')).json();
  assert.notEqual(isolated.room,start.room);
  assert.equal(isolated.live.sample_count,19);
  assert.equal((await post({events:[{...event,note:'unexpected free text'}]})).status,400);
  console.log('Standalone final Worker passed: public assets, read-only room 19→20, retry, and writer isolation.');
} finally {
  connection.close();
  if (path.dirname(path.resolve(directory)) !== path.resolve(os.tmpdir()) ||
      !path.basename(directory).startsWith('darkops-final-worker-')) throw new Error('Unexpected test directory.');
  await fs.rm(directory,{recursive:true,force:true,maxRetries:3});
}
