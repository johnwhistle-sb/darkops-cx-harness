import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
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
  await fs.unlink(outputFile).catch(error => { if (error.code!=='ENOENT') throw error; });
  await fs.rmdir(directory);
}
