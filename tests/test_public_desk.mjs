// Regression checks for the versioned, browser-only workbench.
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const root = new URL('../public-desk/', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8');
const sources = ['fallback_index.js', 'assets/i18n.js', 'assets/demo-data.js', 'assets/demo.js'];

function openDesk(location = new URL('file:///desk/index.html')) {
  // No network or shared storage. Calling the practice adapter cannot deliver a real message.
  const ctx = vm.createContext({window:{}, navigator:{}, crypto:webcrypto, URL, location});
  for (const path of sources) vm.runInContext(read(path), ctx, {filename:path});
  const call = async (path, body) => structuredClone(await ctx.window.DarkOpsDemo.request('api/'+path, body));
  const samples = ctx.window.DARKOPS_DEMO_DATA.scenarios;
  async function practice(id) {
    const item = samples.find(s=>s.id===id);
    return call('analyze',{text:item.text,service:item.service,lang:item.lang,input_type:item.type});
  }
  return {call, practice, samples, dictionary:ctx.window.DESK_TEXT};
}

test('each navigation target exists and translated labels provide KO, JA and EN', () => {
  const html = read('index.html'), {dictionary}=openDesk();
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const name of ['navInbox','navIntake','navLibrary','queue','auditScan','caseText','analyze','auditForm','engPanel']) {
    assert.ok(ids.includes(name), name);
  }
  for (const m of html.matchAll(/\saria-controls="([^"]+)"/g)) {
    for (const id of m[1].split(/\s+/)) assert.ok(ids.includes(id), id);
  }
  for (const m of html.matchAll(/\sdata-i18n(?:-aria|-placeholder)?="([^"]+)"/g)) {
    const translations = dictionary[m[1]];
    assert.ok(translations?.length===3 && translations.every(s=>s.trim()), m[1]);
  }
  for (const src of [...sources, 'assets/desk.js', 'assets/desk.css']) assert.ok(html.includes('"'+src+'"'),src);
});

test('a reviewer can preview a fix, put the review on hold and resume; copying remains locked', async () => {
  const {call}=openDesk();
  const initial=await call('workbench');
  const item=initial.items.find(i=>i.kind==='audit');
  assert.ok(item && !item.completed);
  const id=item.id;
  const opened=await call('audit/scan',{});
  assert.equal(opened.review.status,'pending');
  await assert.rejects(call('audit/decision',{id,decision:'revise',reason:''}));
  const {plan}=await call('audit/preview',{id,basis:'EN'});
  assert.equal(plan.target,'JA');
  assert.equal((await call('audit')).review.status,'pending');
  await call('audit/decision',{id,decision:'hold',reason:'확률표의 적용 범위 확인 대기'});
  await assert.rejects(call('audit/reply',{id}));
  assert.equal((await call('workbench')).items.find(i=>i.id===id).workflow_state,'hold');
  await call('audit/decision',{id,decision:'revise',basis:'EN',reason:'연습용 교환 안내 비교'});
  await assert.rejects(call('audit/reply',{id}));
  await call('audit/apply',{id});
  assert.equal((await call('audit/reply',{id})).text,plan.reply_text);
  assert.equal((await call('workbench')).items.find(i=>i.id===id).completed,true);
});

test('all six presets are findable by title, critical drafts stay locked, and completed items leave the open queue', async () => {
  const {call,practice,samples}=openDesk();
  assert.equal(samples.length,6);
  for (const sample of samples) {
    const row=await practice(sample.id);
    const listed=(await call('workbench')).items.find(i=>i.id===row.review_id);
    assert.ok(listed.title?.trim() && listed.title!==listed.id);
    if (sample.id.startsWith('sc_edge')) {
      assert.ok(row.copy_lock && row.tone_locked);
      await assert.rejects(call('cases/'+row.review_id+'/copy',{tone:'easy'}));
    }
    if (sample.id==='sc_normal_faq') {
      assert.equal(row.copy_lock,false);
      const copied=await call('cases/'+row.review_id+'/copy',{tone:'standard'});
      assert.match(copied.text,/SP/);
      await call('evals',{review_id:row.review_id,human_verdict:'APPROVED',tone:'standard'});
      assert.equal((await call('workbench')).items.find(i=>i.id===row.review_id).completed,true);
    }
  }
  assert.equal((await call('evals/live')).sample_count,20);
  assert.equal((await call('search?q=')).items.length,40);
});

test('a shared read-only link cannot run a scan, decide, or send', async () => {
  const {call}=openDesk(new URL('https://demo.invalid/final/#watch='+'1'.repeat(32)));
  for (const path of ['audit/scan','audit/decision','audit/dispatch','evals/run']) {
    await assert.rejects(call(path,{}),/403/);
  }
});
