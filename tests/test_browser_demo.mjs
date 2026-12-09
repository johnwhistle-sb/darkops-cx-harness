// Optional, dependency-free QA: node --test tests/test_browser_demo.mjs (Node 22.13+).
import assert from 'node:assert/strict';
import {createHash, webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const source = name => readFileSync(new URL(name, root), 'utf8');

class MemoryStorage {
  #items = new Map();
  get length() { return this.#items.size; }
  key(i) { return [...this.#items.keys()][i] ?? null; }
  getItem(key) { return this.#items.get(key) ?? null; }
  setItem(key,value) { this.#items.set(key,String(value)); }
  removeItem(key) { this.#items.delete(key); }
}

function openDemo(storage = new MemoryStorage(), platform = {}) {
  // Offline cases have no fetch. The observer test supplies a memory-only room transport.
  const env = vm.createContext({window:{localStorage:storage}, navigator:{}, crypto:webcrypto, URL, ...platform});
  for (const file of ['fallback_index.js','assets/demo-data.js','assets/demo.js']) {
    vm.runInContext(source(file), env, {filename:file});
  }
  const data = env.window.DARKOPS_DEMO_DATA;
  const call = async (path, body) => structuredClone(await env.window.DarkOpsDemo.request(path, body));
  const analyze = id => {
    const s = data.scenarios.find(x=>x.id===id);
    return call('api/analyze',{text:s.text,service:s.service,lang:s.lang,input_type:s.type});
  };
  return {call,analyze,data,env};
}

test('public review displays three vetted context passages, a rights gap and safe human titles', async () => {
  const {call,analyze}=openDemo();
  const stats=(await call('api/load')).stats.catalogue;
  assert.equal(stats.visible,738);
  assert.equal(stats.visible+stats.excluded_internal_sop+stats.excluded_offline_template,747);
  assert.equal(stats.internal_sop,4);
  assert.equal(stats.offline_template,5);
  assert.equal(stats.quarantined,0);
  for(const [scenario,article] of [['sc_edge1_minor','900001189943'],['sc_edge2_drift','28787283282969'],
                                    ['sc_edge3_vip','360037728531'],['sc_edge4_unknown_ip',null]]) {
    const r=await analyze(scenario);
    assert.equal(r.title_key,scenario);
    assert.deepEqual(r.evidence,[]);
    assert.equal(r.copy_lock,true);
    assert.equal(r.tone_locked,true);
    assert.equal(r.related_references.length,article?1:0);
    if(article){
      const ref=r.related_references[0];
      assert.equal(ref.article_id,article);
      assert.equal(ref.usage,'reference_only');
      assert.equal(r.evidence_request.source.article_id,article);
      assert.equal((await call('api/doc/'+ref.id)).doc.body,ref.snip);
    }
  }
  const items=(await call('api/cases')).items;
  assert.equal(items.length,4);
  assert.ok(items.every(r=>r.title && r.title!==r.review_id && !Object.hasOwn(r,'case_text')));
});

test('rights fixture shows exact scope, missing fields and boundary dates without unlocking the case', async () => {
  const demo=openDemo();
  const caseRow=await demo.analyze('sc_edge4_unknown_ip');
  assert.equal(caseRow.evidence_request.reference,caseRow.review_id);
  assert.equal(caseRow.evidence_request.next_action,'confirm_rights');
  const external=await demo.call('api/rights/check?market=KR&use=sale&channel=online_shop&date=2026-12-09');
  assert.deepEqual(external.checks.filter(c=>c.status==='mismatch').map(c=>c.field),['market','use','channel']);
  for(const [date,status] of [['2026-12-31','within'],['2027-01-01','outside'],['','incomplete']]) {
    const r=await demo.call('api/rights/check?market=JP&use=in_app_display&channel=game_banner&date='+date);
    assert.equal(r.status,status);
    assert.equal(r.changes_case,false);
  }
  assert.equal((await demo.call('api/cases/'+caseRow.review_id)).copy_lock,true);
  const banner=await demo.analyze('sc_edge2_drift');
  assert.equal(banner.evidence_request.source.usage,'reference_only');
  assert.equal(banner.evidence_request.source.article_id,'28787283282969');
  await assert.rejects(demo.call('api/rights/check?date=2026-02-30'));
});

test('shared exercise views see 19 → 20, distinct input 21, with reproducible reruns and no duplicate samples', async () => {
  const storage = new MemoryStorage();
  const cs = openDemo(storage), viewer = openDemo(storage);
  const initial = await viewer.call('api/evals/live');
  assert.equal(initial.sample_count,19);
  assert.equal(initial.last_run_count,0);
  const r = await cs.analyze('sc_normal_faq');
  const route = 'api/cases/'+r.review_id+'/copy';
  const value = await cs.call(route,{tone:'standard'});
  assert.match(value.text,/SP/);
  assert.equal((await viewer.call('api/evals/live')).sample_count,19);
  const approval = {review_id:r.review_id,human_verdict:'APPROVED',tone:'standard'};
  await cs.call('api/evals',approval);
  await cs.call('api/evals',approval);
  const fresh = await viewer.call('api/evals/live');
  assert.equal(fresh.sample_count,20);
  assert.equal(fresh.events.length,1);
  assert.deepEqual(Object.keys(fresh.events[0]).sort(),['sample_no','service','lang','event','created_at'].sort());
  assert.equal(fresh.events[0].sample_no,20);
  const run = await viewer.call('api/evals/run',{});
  assert.equal(run.golden.total,19);
  assert.equal(run.live.last_run.total,20);
  assert.equal(run.live.last_run.passed,20);
  const edited = {review_id:r.review_id,human_verdict:'EDITED',tone:'easy',edited_reply:'수정한 연습 안내입니다.'};
  await cs.call('api/evals',edited);
  await cs.call('api/evals',edited);
  assert.equal((await viewer.call('api/evals/live')).sample_count,20);
  const second = await cs.analyze('sc_edge2_drift');
  await cs.call('api/cases/'+second.review_id+'/decision',{action:'approve_interim',reason:'확률 근거 확인 중'});
  assert.equal((await openDemo(storage).call('api/evals/live')).sample_count,21);
  const secondRun = (await cs.call('api/evals/run',{})).live.last_run;
  assert.deepEqual([secondRun.total,secondRun.passed],[21,21]);
  assert.equal((await openDemo().call('api/evals/live')).sample_count,19);
});

test('fragment-only observer on another device uses a sanitized feed and cannot write', async () => {
  const id = 'a'.repeat(32), events = new Map(), sent = [];
  let lastRun = null;
  const transport = async (path,options) => {
    if (path==='/api/final-room/batch') {
      assert.equal(options.method,'POST');
      const body=JSON.parse(options.body);
      sent.push(body);
      for (const e of body.events) {
        assert.deepEqual(Object.keys(e).sort(),['sample_key','event_key','event','service','lang','created_at'].sort());
        events.set(e.event_key,e);
      }
      if (body.last_run) lastRun=body.last_run;
      return {ok:true,json:async()=>({room:id})};
    }
    assert.equal(path,'/api/final-room/'+id);
    assert.equal(options.method,'GET');
    assert.equal(options.credentials,'omit');
    const count = new Set([...events.values()].map(e=>e.sample_key)).size;
    return {ok:true,json:async()=>({live:{sample_count:19+count,added_count:count,events:[...events.values()].map(e=>({event:e.event})),last_run_count:lastRun?.total || 0}})};
  };
  const origin='https://test.invalid';
  const owner=openDemo(new MemoryStorage(),{location:new URL(origin+'/final/'),fetch:transport});
  const watchUrl=await owner.env.window.DarkOpsDemo.share();
  assert.equal(watchUrl,origin+'/final/#watch='+id);
  const external=openDemo(new MemoryStorage(),{location:new URL(watchUrl),fetch:transport});
  const observer=await external.call('api/load');
  assert.equal(observer.role,'observer');
  assert.deepEqual(observer.scenarios,[]);
  assert.equal(observer.live.sample_count,19);
  assert.equal(Object.values(observer.capabilities).some(Boolean),false);
  const r=await owner.analyze('sc_normal_faq');
  const privateText='합성 메모 TEST-NOT-FOR-OBSERVERS';
  await owner.call('api/evals',{review_id:r.review_id,human_verdict:'EDITED',tone:'easy',edited_reply:privateText});
  const next=await external.call('api/evals/live');
  assert.equal(next.sample_count,20);
  assert.equal(next.events[0].event,'EDITED');
  assert.equal(JSON.stringify(sent).includes(privateText),false);
  await assert.rejects(external.call('api/evals/run',{}),/403/);
  await assert.rejects(external.call('api/cases'),/403/);
  await assert.rejects(external.env.window.DarkOpsDemo.share(),/403/);
  await owner.call('api/evals/run',{});
  assert.equal((await external.call('api/evals/live')).last_run_count,20);
});

test('tone variants retain the verified general and SP ticket conditions and source', async () => {
  const {analyze,call} = openDemo();
  const result = await analyze('sc_normal_faq');
  assert.equal(result.decision,'AUTO_DRAFT_READY');
  assert.deepEqual(Object.keys(result.tone_options).sort(),['easy','polite','standard']);
  const wordings = [];
  for (const tone of ['easy','standard','polite']) {
    const out = await call('api/cases/'+result.review_id+'/copy',{tone});
    assert.equal(out.kind,'draft');
    assert.equal(out.tone,tone);
    assert.equal(out.text,result.tone_options[tone]);
    assert.match(out.text,/SP/);
    assert.match(out.text,/레어 이상/);
    assert.ok(out.text.includes(result.evidence[0].url));
    wordings.push(out.text);
  }
  assert.equal(new Set(wordings).size,3);
  assert.equal(result.evidence[0].article_id,'16024185050265');
  await assert.rejects(call('api/evals',{review_id:result.review_id,human_verdict:'EDITED',
    tone:'polite',edited_reply:result.tone_options.polite}),/422/);
});

test('all four risk examples remain locked; approved interim wording is fixed and adds one input', async () => {
  const {analyze,call} = openDemo();
  for (const id of ['sc_edge1_minor','sc_edge2_drift','sc_edge3_vip','sc_edge4_unknown_ip']) {
    const r = await analyze(id);
    assert.equal(r.copy_lock,true);
    assert.equal(r.tone_locked,true);
    assert.equal(r.public_reply,'');
    assert.deepEqual(r.tone_options,{});
    await assert.rejects(call('api/cases/'+r.review_id+'/copy',{tone:'easy'}),/409/);
    if (id !== 'sc_edge1_minor') continue;
    const approve = {action:'approve_interim',reason:'담당자 연습 확인',unused_confirmed:true};
    const base = 'api/cases/'+r.review_id;
    await assert.rejects(call(base+'/decision',{...approve,unused_confirmed:false}),/422/);
    const decision = await call(base+'/decision',approve);
    assert.equal(decision.workflow_state,'interim_approved');
    assert.equal(decision.tone_locked,true);
    const duplicate = await call(base+'/decision',approve);
    assert.equal(duplicate.resolved_at,decision.resolved_at);
    const interim = await call(base+'/copy',{});
    assert.equal(interim.kind,'interim');
    assert.equal(interim.text,decision.interim_preview);
    await assert.rejects(call(base+'/copy',{tone:'polite'}),/409/);
    await assert.rejects(call('api/evals',{review_id:r.review_id,human_verdict:'EDITED',edited_reply:'수정'}),/409/);
    await assert.rejects(call('api/evals',{review_id:r.review_id,human_verdict:'APPROVED',tone:'easy'}),/409/);
    await call('api/evals',{review_id:r.review_id,human_verdict:'APPROVED'});
    const now = await call('api/evals/live');
    assert.equal(now.sample_count,20);
    assert.deepEqual(now.events.map(e=>e.sample_no),[20,20]);
    assert.equal((await call('api/evals/run',{})).live.last_run.passed,20);
  }
});

test('offline nonsensical inquiry refuses generation and cannot enter a decision/approval queue', async () => {
  const {call} = openDemo();
  const unexpected = await call('api/analyze',{text:'달팽이의 우주 정거장에 행운을 몇 톤 보내나요?',service:'Pokecolo',lang:'KO'});
  assert.equal(unexpected.decision,'NO_EVIDENCE');
  assert.equal(unexpected.workflow_state,'refused');
  assert.equal(unexpected.public_reply,'');
  assert.deepEqual(unexpected.evidence,[]);
  assert.deepEqual(unexpected.tone_options,{});
  await assert.rejects(call('api/cases/'+unexpected.review_id+'/copy',{}),/409/);
  assert.equal((await call('api/cases')).items.length,0);
  assert.equal((await call('api/evals/live')).sample_count,19);
});

test('JA and EN excerpts and links match packaged source; ES indicates unavailable; Slack/Jira are drafts', async () => {
  const {call} = openDemo();
  const db = new DatabaseSync(fileURLToPath(new URL('ensapia_cx.db',root)),{readOnly:true});
  try {
    const en = await call('api/localization/edge2?target=EN');
    for (const part of [en.source,en.target]) {
      const article = db.prepare('SELECT url,body FROM docs WHERE tenant=? AND lang=? AND article_id=? AND has_body=1').get(part.tenant,part.locale,part.article_id);
      assert.ok(article);
      assert.equal(part.available,true);
      assert.equal(article.url,part.url);
      assert.equal(new URL(part.url).hostname,part.tenant);
      assert.ok(part.quote && article.body.includes(part.quote));
      assert.equal(createHash('sha256').update(part.quote).digest('hex'),part.paragraph_hash);
    }
    assert.notEqual(en.source.tenant,en.target.tenant);
    assert.equal(en.comparison.approved_policy_verified,false);
    const es = await call('api/localization/edge2?target=ES');
    assert.equal(es.target.locale,'ES');
    assert.equal(es.target.available,false);
    assert.equal(es.target.quote,'');
    assert.equal(es.target.url,'');
    assert.equal(es.comparison.state,'missing_target');
    for (const diff of [en,es]) {
      assert.equal(diff.ticket.draft_only,true);
      assert.ok(diff.ticket.jira.includes(diff.source.article_id));
      assert.ok(diff.ticket.slack.includes(diff.source.tenant));
    }
  } finally { db.close(); }
});

test('public demo exports only public metadata, reviewed snippets and synthetic examples', async () => {
  const {call,data,env} = openDemo();
  const catalogue = env.window.ENSAPIA_PUBLIC_INDEX.docs;
  assert.equal(catalogue.length,738);
  assert.ok(catalogue.every(d=>['legal','faq'].includes(d.doc_type) && !Object.hasOwn(d,'body')));
  const text = JSON.stringify(data);
  for (const privateMarker of ['ltv_30d_krw','past_refund_note','past_refund_cnt','paid_currency',
    'internal_note','UID-9012','UID-3301','UID-7740','#legal-jp-billing','#ip-collab-license']) {
    assert.equal(text.includes(privateMarker),false,privateMarker);
  }
  assert.equal((await call('api/load')).role,'demo');
  const report = await call('api/evals/stress');
  assert.deepEqual(report.profiles.map(p=>[p.retained,p.total,p.rate]),[[16,19,84.2],[18,19,94.7]]);
  assert.deepEqual([report.presets.passed,report.presets.total],[5,5]);
  // Recompute the regression card from the archived snapshot flags, don't echo its expected result.
  const normal = data.panel.find(r=>r.expected==='AUTO_DRAFT_READY');
  normal.has_verified_evidence=false;
  assert.equal((await call('api/evals/run',{})).golden.failed,1);
});

test('snapshot audit provides one review and the scoped local reply stays locked until the approved change is applied', async () => {
  const {call}=openDemo();
  const before=await call('api/audit');
  assert.equal(before.review,null);
  assert.equal(before.practice,true);
  const opened=await call('api/audit/scan',{});
  assert.equal(opened.snapshot.state,'candidate');
  assert.deepEqual(opened.snapshot.sources.map(row=>row.has_recommendation),[false,true,true]);
  assert.equal(opened.snapshot.control_match,true);
  const request={id:opened.review.id};
  assert.deepEqual((await call('api/audit/scan',{})).review,opened.review);
  await assert.rejects(call('api/audit/reply',request),/409/);
  await assert.rejects(call('api/audit/apply',request),/409/);
  await assert.rejects(call('api/audit/decision',{...request,decision:'revise',reason:''}),/422/);
  const approved=await call('api/audit/decision',{...request,decision:'revise',reason:'Link the Japanese guide.'});
  assert.equal(approved.review.status,'revise');
  await assert.rejects(call('api/audit/reply',request),/409/);
  const applied=await call('api/audit/apply',request);
  assert.deepEqual(applied.review.history.map(row=>row.action),['opened','revise','applied']);
  assert.deepEqual((await call('api/audit/apply',request)).review,applied.review);
  assert.match((await call('api/audit/reply',request)).text,/5080628022681/);
});

test('browser audit records a dry-run and marks live unavailable without pretending either was sent', async () => {
  const {call}=openDemo();
  const opened=await call('api/audit/scan',{});
  const id=opened.review.id;
  await assert.rejects(call('api/audit/dispatch',{id,mode:'dry_run',channel:'github'}),/409/);
  await call('api/audit/decision',{id,decision:'revise',reason:'Use the verified guide.'});
  await call('api/audit/apply',{id});
  const simulated=await call('api/audit/dispatch',{id,mode:'dry_run',channel:'github'});
  assert.equal(simulated.delivery_event.status,'dry_run_recorded');
  assert.equal(simulated.delivery_event.sent,false);
  assert.equal(simulated.delivery_event.reason,'Use the verified guide.');
  assert.match(simulated.delivery_event.source_hash,/^[a-f0-9]{64}$/);
  await call('api/audit/dispatch',{id,mode:'dry_run',channel:'github'});
  const unavailable=await call('api/audit/dispatch',{id,mode:'live',channel:'slack'});
  assert.equal(unavailable.delivery_event.status,'unavailable');
  assert.equal(unavailable.delivery_event.sent,false);
  assert.equal((await call('api/audit')).delivery_events.length,2);
});

test('the browser requests only a supported speaker and uses local framing when the server rejects it', async () => {
  const requests=[];
  const active=new URL('https://demo.example/final/');
  const {env}=openDemo(new MemoryStorage(),{location:active,fetch:async (url,options)=>{
    requests.push({url,body:JSON.parse(options.body)});
    return {ok:false};
  }});
  const tone=await env.window.DarkOpsDemo.getTone('ops');
  assert.deepEqual(requests,[{url:'/api/final-tone',body:{voice:'ops'}}]);
  assert.equal(tone.voice,'ops');
  assert.equal(tone.source,'local_fallback');
  assert.ok(tone.opening);
});

test('the browser displays fresh Gemini wording and rejects malformed results', async () => {
  const active=new URL('https://demo.example/final/');
  const wording={
    voice:'ops',
    opening:'アイテム交換の案内内容を共有します。',
    closing:'案内にあたっては公式ガイドを確認してください。',
    source:'gemini', reason:null,
  };
  const {env}=openDemo(new MemoryStorage(),{location:active,fetch:async ()=>
    ({ok:true,json:async()=>wording})});
  const received=await env.window.DarkOpsDemo.getTone('ops');
  for (const [key,value] of Object.entries(wording)) assert.equal(received[key],value);
  wording.opening='Invalid because the line has no sentence terminator';
  assert.equal((await env.window.DarkOpsDemo.getTone('ops')).reason,'invalid_output');
});
