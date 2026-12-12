/* Isolated browser exercise. All source data is an exported public/fictional snapshot.
   Never contact the real workflow, an LLM, Slack or Jira from this adapter. */
(() => {
  'use strict';
  const data = window.DARKOPS_DEMO_DATA;
  if (!data) return;
  const ns = 'darkops-final-lab-v1:';
  const base = data.panel.length;
  const memory = new Map();
  let storage;
  try {
    storage = window.localStorage;
    storage.setItem(ns + 'check','1'); storage.removeItem(ns + 'check');
  } catch { storage = null; }
  const stamp = () => new Date().toISOString();
  const normalize = s => String(s || '').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
  const copy = obj => JSON.parse(JSON.stringify(obj));
  const key = () => Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');
  const get = k => {
    const raw = storage ? storage.getItem(ns+k) : memory.get(k);
    return raw ? JSON.parse(raw) : null;
  };
  const set = (k,v) => {
    const text = JSON.stringify(v);
    if (storage) storage.setItem(ns+k,text);
    else memory.set(k,text);
  };
  function all(prefix) {
    let keys;
    if (storage) keys = Array.from({length:storage.length},(_,i)=>storage.key(i)).filter(k=>k?.startsWith(ns+prefix)).map(k=>k.slice(ns.length));
    else keys = [...memory.keys()].filter(k=>k.startsWith(prefix));
    return keys.map(get).filter(Boolean);
  }
  const error = msg => {throw new Error(msg);};
  const cases = () => all('case:').sort((a,b)=>b.created_at.localeCompare(a.created_at));
  const saves = () => all('sample:').sort((a,b)=>a.seq-b.seq);
  function addEvent(record,event,signature) {
    const k='sample:'+record.review_id;
    let s=get(k);
    if (!s) s={seq:Math.max(0,...saves().map(x=>x.seq))+1,review_id:record.review_id,
               service:record.service,lang:record.lang,expected:record.decision,events:[]};
    if (!s.events.some(e=>e.signature===signature)) {
      s.events.push({signature,event,event_key:key(),created_at:stamp()});
      set(k,s);
    }
  }
  const basicMetrics = () => {
    const acts=saves().flatMap(s=>s.events).filter(e=>e.event!=='INTERIM_APPROVED');
    const approved=acts.filter(e=>e.event==='APPROVED').length;
    return {total:acts.length,approval_rate:acts.length?Math.round(approved/acts.length*1000)/10:null,
      auto_pass_rate:null,trap_silence_rate:null,blocker_count:cases().filter(c=>c.workflow_state==='pending').length,
      false_positive_count:0};
  };
  function live() {
    const samples=saves(), run=get('run');
    const events=samples.flatMap(s=>s.events.map(e=>({sample_no:base+s.seq,service:s.service,lang:s.lang,
      event:e.event,created_at:e.created_at}))).sort((a,b)=>b.created_at.localeCompare(a.created_at));
    return {base_count:base,added_count:samples.length,sample_count:base+samples.length,event_count:events.length,
      revision:[samples.length,events.length,run?.created_at||''].join(':'),events:events.slice(0,100),
      last_run_count:run?.total||0,last_run:run||{total:0,passed:0,failed:0,created_at:null}};
  }
  function goldenDecision(r) {
    if (r.state==='silent') return 'SILENT_NOOP';
    if (r.risk==='NO_EVIDENCE' || r.state==='refused') return 'NO_EVIDENCE';
    if (['MINOR_DISPUTE','REGIONAL_LAW','PRIVACY_REQUEST','IP_LICENSE','UNCONFIRMED_POLICY'].includes(r.risk)) return 'ABSTAIN_LOCKED';
    return r.has_verified_evidence && !r.copy_lock ? 'AUTO_DRAFT_READY':'HUMAN_REVIEW_DRAFT';
  }
  function goldens() {
    const items=data.panel.map(r=>{const actual=goldenDecision(r);return {...r,actual,passed:actual===r.expected};});
    const passed=items.filter(i=>i.passed).length;
    return {total:items.length,passed,failed:items.length-passed,items,source:'archived_evidence_replay'};
  }
  function matchedScenario(input) {
    return data.scenarios.find(s=>normalize(s.text)===normalize(input.text) && s.lang===input.lang &&
      (!input.service || s.service===input.service) && s.type===(input.input_type||'ticket'));
  }
  function classify(input) {
    const query=normalize(input.text);
    if (!query) error('400');
    const found=matchedScenario(input);
    if (found) return copy(data.examples[found.id]);
    // Free text in a static page has no live retrieval. Keep high-risk signals on hold.
    const risk = /환불|chargeback|refund|返金|미성년.{0,25}결제/.test(query)?'REGIONAL_LAW':
      /굿즈|팬아트|저작권|版權|著作権|fan\s*art|license/.test(query)?'IP_LICENSE':
      /가챠.{0,8}확률|drop rate|提供割合|배너.{0,12}미번역/.test(query)?'UNCONFIRMED_POLICY':null;
    return {decision:risk?'ABSTAIN_LOCKED':'NO_EVIDENCE',risk_code:risk||'NO_EVIDENCE',
      workflow_state:risk?'pending':'refused',copy_kind:'none',copy_lock:true,tone_locked:true,tone_options:{},
      evidence:[],public_reply:'',owner_code:risk||'',owner:risk?{code:risk}:null,minor_override:false,
      detected_service:input.service||'',service:input.service||'',lang:input.lang||'KO',template:null,drift:null,
      interim_preview:risk?({KO:'적용 근거를 확인한 뒤 안내드리겠습니다.',EN:'We will check the applicable guidance before replying.',JA:'適用される案内を確認いたします。',ES:'Revisaremos la información aplicable.','ZH-TW':'我們會先確認適用的說明。'}[input.lang]||''):''
    };
  }
  function replay() {
    const g=goldens(), extra=saves().map(s=>{
      const r=get('case:'+s.review_id);
      const actual=r?classify(r.input).decision:'MISSING';
      return {sample_no:base+s.seq,expected:s.expected,actual,passed:actual===s.expected};
    });
    const passed=g.passed+extra.filter(i=>i.passed).length;
    const total=base+extra.length;
    set('run',{total,passed,failed:total-passed,base_count:base,base_passed:g.passed,
      replay_count:extra.length,replay_matched:extra.filter(i=>i.passed).length,created_at:stamp(),items:extra});
    return {evals:[],golden:g,kpi:basicMetrics(),live:live()};
  }
  function priority(row) {
    if(row.needs_reanalysis || row.minor_override || ['MINOR_DISPUTE','REGIONAL_LAW','PRIVACY_REQUEST','IP_LICENSE','ACCOUNT_REVIEW'].includes(row.risk_code))return 'P0';
    if(row.decision==='ABSTAIN_LOCKED' && row.risk_code!=='UNCONFIRMED_POLICY')return 'P0';
    return row.workflow_state==='ready' && row.decision==='AUTO_DRAFT_READY'?'P2':'P1';
  }
  function presented(row) {
    row={...row}; delete row.receipt_ack;
    const scenario=row.input && matchedScenario(row.input);
    const fixture=scenario && data.examples[scenario.id];
    const [title_key,title]=data.title_topics[row.risk_code]||data.title_topics[row.decision]||data.title_topics.default;
    // Old receipts retain their recorded decision. Display current demo reference suggestions separately.
    const lang=Object.hasOwn(data.receipt_acks||{},row.lang)?row.lang:'EN';
    const receipt=row.copy_lock && (row.workflow_state==='pending'||row.needs_reanalysis) && priority(row)==='P0' && data.receipt_acks?.[lang];
    return {...row,title:fixture?.title||row.title||title,title_key:fixture?.title_key||row.title_key||title_key,
      related_references:fixture?.related_references||[],context_source:fixture?.context_source||null,
      needs_reanalysis:Boolean(row.needs_reanalysis),...(receipt?{receipt_ack:{text:receipt,lang}}:{})};
  }
  function stored(id) {return presented(get('case:'+id)||error('404'));}
  function evidencePacket(r) {
    const [next_action,missing]=data.request_rules[r.risk_code]||data.request_rules[r.decision]||data.request_rules.default;
    const known=[['service',r.service],['language',r.lang]].filter(([,value])=>value).map(([field,value])=>({field,value}));
    const first=(r.evidence||[]).find(e=>e.url && ['faq','legal'].includes(e.doc_type));
    const source=first?{...Object.fromEntries(['title','url','article_id','tenant'].map(k=>[k,first[k]||''])),
      usage:'verified_claim',quote_hash:first.quote_hash||''}:(r.context_source||null);
    if (source) known.push({field:'source',value:source.title});
    return {owner_code:r.owner_code||'',known,missing:[...missing],next_action,source,reference:r.review_id||''};
  }
  function demoRights(params) {
    const request={...data.rights.request}, grant={...data.rights.grant};
    for(const [field,value] of params) {
      if(!Object.hasOwn(request,field) || value.length>160)error('400');
      request[field]=value.trim();
    }
    if(request.date){
      const value=request.date, d=new Date(value+'T00:00:00Z');
      if(!/^\d{4}-\d\d-\d\d$/.test(value)||value.startsWith('0000')||Number.isNaN(+d)||d.toISOString().slice(0,10)!==value)error('400');
    }
    const checks=Object.entries(request).map(([field,requested])=>{
      const isDate=field==='date', permitted=isDate?grant.start+' / '+grant.end:grant[field];
      const match=isDate?grant.start<=requested && requested<=grant.end:permitted===requested;
      return {field,status:!requested?'missing':match?'match':'mismatch',requested,permitted};
    });
    const status=checks.some(c=>c.status==='mismatch')?'outside':checks.some(c=>c.status==='missing')?'incomplete':'within';
    return {status,request,grant,checks,fixture:true,changes_case:false,provenance:'synthetic_fixture',
      missing_record_fields:[],rows:[{status,grant,checks,missing_record_fields:[]}]};
  }
  function auditError(status, code) {
    throw Object.assign(new Error(String(status)),{status,code});
  }
  function auditBasis(value) {
    if (value === undefined) value = '';
    if (typeof value!=='string' || value.length>12) auditError(400,'invalid_basis');
    const basis=value.trim();
    if (!basis) auditError(422,'audit_basis_required');
    if (!['JA','EN'].includes(basis)) auditError(400,'invalid_audit_basis');
    return basis;
  }
  function auditScope(snapshot) {
    const scope=data.audit_scope;
    if (snapshot?.state!=='candidate' || !scope?.policy_signature ||
        scope.policy_signature!==snapshot.policy_signature ||
        scope.service!==snapshot.service || scope.article_id!==snapshot.article_id ||
        !Array.isArray(scope.locales) ||
        scope.locales.join(',')!==snapshot.sources.map(row=>row.lang).join(',')) return null;
    return scope;
  }
  function currentAuditPlan(snapshot,basis) {
    if (!['JA','EN'].includes(basis) || !auditScope(snapshot)) return null;
    const plan=data.audit_plans?.[basis], target=basis==='JA'?'EN':'JA';
    const source=snapshot.sources.find(row=>row.lang===basis);
    const destination=snapshot.sources.find(row=>row.lang===target);
    if (!plan || !source || !destination?.content_sha256 ||
        plan.basis!==basis || plan.target!==target || plan.source_hash!==snapshot.source_hash ||
        plan.source_url!==source.url || plan.target_url!==destination.url ||
        plan.target_sha256!==destination.content_sha256) return null;
    return plan;
  }
  function approvedAuditPlan(snapshot,review) {
    if (!review?.plan) return null;
    const current=currentAuditPlan(snapshot,review.basis);
    // The deterministic bundle lets us compare the complete saved plan, including its output drafts.
    return current && JSON.stringify(current)===JSON.stringify(review.plan) ? current : null;
  }
  function auditExceptionScope(snapshot,review) {
    const scoped=review.history?.findLast(row=>row.action==='exception')?.scope;
    return scoped ?? review.scope ?? (snapshot?.id===review.id ? auditScope(snapshot) : null);
  }
  function audit(path, body) {
    const snapshot = data.audit;
    if (!snapshot) error('404');
    const storageKey = 'audit:' + snapshot.id;
    const scope = auditScope(snapshot);
    let review = get(storageKey);
    if (scope && (!review || ['pending','stale'].includes(review.status))) {
      const saved = all('audit:').find(row=>row.status==='exception' &&
        JSON.stringify(auditExceptionScope(snapshot,row))===JSON.stringify(scope));
      if (saved) review={...saved,id:snapshot.id,source_id:saved.id};
    }
    if (review) {
      // The history preserves the basis even if an incomplete stored row loses its current fields.
      const recorded=review.history?.findLast(row=>['JA','EN'].includes(row.basis))?.basis;
      review={...review,basis:recorded??review.basis??review.plan?.basis??null};
    }
    const deliveriesKey = 'audit-deliveries:' + snapshot.id;
    const envelope = () => copy({snapshot, review:review ? {...review,
      basis:review.basis??null, plan:approvedAuditPlan(snapshot,review),
      scope:review.status==='exception'?auditExceptionScope(snapshot,review):null,
      ...(review.status==='exception'?{source_id:review.source_id??review.id}:{}),
      ...(review.status==='exception'&&review.source_id&&review.source_id!==review.id
        ? {inherited_from:review.source_id}:{}),
    } : null, can_review:true, practice:true, delivery_events:get(deliveriesKey)||[]});
    if (path === '/api/audit') return envelope();

    const event = (action, actor) => ({action, actor, at:stamp()});
    if (path === '/api/audit/scan') {
      if (snapshot.state === 'candidate' && !review) {
        review = {id:snapshot.id, status:'pending', reason:'', actor:'demo',
                  history:[event('opened','demo')]};
        set(storageKey,review);
      }
      return envelope();
    }
    if (!['/api/audit/preview','/api/audit/reply','/api/audit/dispatch',
          '/api/audit/decision','/api/audit/apply'].includes(path)) error('404');
    if (typeof body?.id!=='string' || !body.id.trim() || body.id.length>32) auditError(400,'invalid_id');
    const previewBasis=path==='/api/audit/preview'?auditBasis(body.basis):null;
    if (snapshot.state !== 'candidate' || body.id.trim() !== snapshot.id) {
      auditError(409,'audit_snapshot_changed');
    }
    if (!review) auditError(409,'audit_not_started');

    if (path === '/api/audit/preview') {
      if (!['pending','hold','revise'].includes(review.status)) auditError(409,'audit_preview_locked');
      const plan=currentAuditPlan(snapshot,previewBasis);
      if (!plan) auditError(409,'audit_plan_unavailable');
      return copy({plan});
    }

    const approved=approvedAuditPlan(snapshot,review);
    if (path === '/api/audit/reply') {
      if (review.status !== 'applied' || review.basis==='JA') auditError(409,'audit_reply_locked');
      if (review.basis === null) return {text:snapshot.candidate_text + '\n' + snapshot.reference.url};
      if (!approved) auditError(409,'audit_plan_changed');
      if (approved.target!=='JA' || !approved.reply_text) auditError(409,'audit_reply_locked');
      return {text:approved.reply_text};
    }

    if (path === '/api/audit/dispatch') {
      if (review.status !== 'applied') auditError(409,'audit_dispatch_not_applied');
      if (review.basis !== null && !approved) auditError(409,'audit_plan_changed');
      const {mode,channel}=body;
      if (!['dry_run','live'].includes(mode) || !['slack','github'].includes(channel)) error('400');
      const existing=get(deliveriesKey)||[];
      let delivery=existing.find(row=>row.mode===mode && row.channel===channel);
      if (!delivery) {
        delivery={id:key(),mode,channel,actor:'demo reviewer',at:stamp(),source_id:snapshot.id,
          source_hash:snapshot.source_hash,reason:review.reason,target:'unconfigured',
          status:mode==='dry_run'?'dry_run_recorded':'unavailable',sent:false};
        set(deliveriesKey,[...existing,delivery]);
      }
      return {...envelope(),delivery_event:copy(delivery)};
    }

    let target, reason, basis=null, plan=null;
    if (path === '/api/audit/decision') {
      target = body.decision;
      reason = typeof body.reason === 'string' ? body.reason.trim() : '';
      if (!['keep','revise','hold','exception'].includes(target) ||
          (body.reason!==undefined && typeof body.reason!=='string') || body.reason?.length>800) error('400');
      if (!reason) auditError(422,'audit_reason_required');
      if (target === 'revise') basis=auditBasis(body.basis);
      if (target === review.status && reason === review.reason && basis === review.basis) {
        if (basis && !approved) auditError(409,'audit_plan_changed');
        return envelope();
      }
      const legacyRevision=target==='revise' && review.status==='revise' && review.basis===null;
      if (!legacyRevision && !['pending','hold'].includes(review.status)) auditError(409,'audit_already_decided');
      if (target === 'exception' && !scope) auditError(409,'audit_snapshot_changed');
      if (basis) {
        plan=currentAuditPlan(snapshot,basis);
        if (!plan) auditError(409,'audit_plan_unavailable');
      }
    } else {
      if (!['revise','applied'].includes(review.status)) auditError(409,'audit_revision_not_approved');
      if (review.basis===null && review.status!=='applied') auditError(409,'audit_plan_required');
      if (review.basis!==null && !approved) auditError(409,'audit_plan_changed');
      if (review.status==='applied') return envelope();
      target = 'applied';
      reason = review.reason;
      basis = review.basis;
      plan = approved;
    }

    const actor = 'demo reviewer';
    const decisionEvent=event(target,actor);
    if (basis) decisionEvent.basis=basis;
    if (target==='exception') decisionEvent.scope=scope;
    review = {...review,status:target,reason,actor,basis,plan,history:[...review.history,decisionEvent]};
    set(storageKey,review);
    return envelope();
  }

  function workbench() {
    const auditEnvelope=audit('/api/audit'), snap=auditEnvelope.snapshot, review=auditEnvelope.review;
    const copied=new Set(saves().filter(s=>s.events.some(e=>['APPROVED','EDITED'].includes(e.event))).map(s=>s.review_id));
    const items=cases().map(c=>{
      const row=presented(c), completed=!row.needs_reanalysis && (copied.has(row.review_id)||['rejected','refused','silent'].includes(row.workflow_state));
      const fields=['review_id','title','title_key','service','lang','risk_code','decision','owner_code','workflow_state','created_at','minor_override','requires_unused_confirmation','copy_lock','needs_reanalysis'];
      return {...Object.fromEntries(fields.map(k=>[k,row[k]])),key:'case:'+row.review_id,kind:'case',id:row.review_id,
        priority:priority(row),stage:completed||row.workflow_state==='interim_approved'?4:3,completed};
    });
    const status=review?.status||'', unavailable=snap.state==='unavailable'||status==='stale';
    const completed=!unavailable && (['applied','keep','exception'].includes(status)||snap.state==='aligned');
    items.push({key:'audit:'+snap.id,kind:'audit',id:snap.id,priority:unavailable?'P0':(snap.severity||'P1'),
      stage:completed||status==='revise'?4:review?3:2,completed,needs_reanalysis:unavailable,
      workflow_state:status||snap.state,title:'일본어판 교환 기능 안내 대조',title_key:'wb.auditTitle',
      service:snap.service,lang:'JA↔EN/ZH-TW',created_at:review?.history?.[0]?.at||''});
    items.sort((a,b)=>Number(a.completed)-Number(b.completed)||a.priority.localeCompare(b.priority)||a.created_at.localeCompare(b.created_at)||a.key.localeCompare(b.key));
    return {items,audit:auditEnvelope,practice:true,completed_count:items.filter(i=>i.completed).length,
      counts:Object.fromEntries(['P0','P1','P2'].map(p=>[p,items.filter(i=>!i.completed&&i.priority===p).length]))};
  }
  function api(path,body) {
    const url=new URL(path,'https://exercise.invalid/'), p=url.pathname;
    if(p==='/api/load')return {role:'demo',owner_code:'',stats:data.stats,capabilities:{analyze:true,approve:true,eval:true,quarantine:false},
      scenarios:data.scenarios,evals:[],initial_docs:[],dri_routing:[],golden:goldens(),eval_kpi:basicMetrics(),
      live:live(),demo_storage:storage?'browser':'memory'};
    if(p==='/api/audit'||p.startsWith('/api/audit/'))return audit(p,body);
    if(p==='/api/workbench')return workbench();
    if(p==='/api/policy-memory')return {practice:true,items:all('audit:').filter(r=>r.status==='exception').map(r=>({
      review_id:r.id,reason:r.reason,actor:r.actor,active:true,created_at:r.history?.at(-1)?.at||'',
      scope:auditExceptionScope(data.audit,r)
    }))};
    if(p==='/api/localization/edge2')return copy(data.diff[url.searchParams.get('target')||'ES']||error('400'));
    if(p==='/api/rights/check')return body?error('403'):demoRights(url.searchParams);
    if(p==='/api/evals/stress')return copy(data.stress);
    if(p==='/api/evals/live')return live();
    if(p==='/api/evals/run')return replay();
    if(p==='/api/analyze') {
      if(typeof body?.text!=='string'||body.text.length>12000)error('400');
      const r=classify(body);
      Object.assign(r,{review_id:key(),created_at:stamp(),case_text:body.text,input:{text:body.text,
                      service:body.service||'',lang:body.lang||'KO',input_type:body.input_type||'ticket'}});
      set('case:'+r.review_id,r);
      return presented(copy(r));
    }
    if(p==='/api/evals' && !body)return {evals:[],kpi:basicMetrics(),golden:goldens(),live:live()};
    if(p==='/api/evals' && body) {
      const r=stored(body.review_id), v=body.human_verdict;
      if (!['APPROVED','EDITED','ABSTAINED','REJECTED_FALSE_POSITIVE'].includes(v))error('400');
      if (['APPROVED','EDITED'].includes(v)) {
        if (r.copy_lock) error('409');
        if (r.copy_kind==='interim' && (v==='EDITED' || body.tone!=null))error('409');
        const tone=body.tone||'standard';
        if(!['easy','standard','polite'].includes(tone))error('400');
        const shown=r.copy_kind==='interim'?r.public_reply:r.tone_options[tone];
        if (v==='EDITED' && (!body.edited_reply?.trim() || body.edited_reply.trim()===shown))error('422');
        if (v!=='EDITED' && body.edited_reply)error('400');
        addEvent(r,v,JSON.stringify([r.workflow_state,v,body.tone||'',body.edited_reply||'']));
      }
      return {ok:true,live:live()};
    }
    if(p==='/api/cases')return {items:cases().filter(c=>['pending','interim_approved','rejected'].includes(c.workflow_state)).map(c=>{
      const row=presented(c);
      return Object.fromEntries(['review_id','title','title_key','service','lang','risk_code','decision','owner_code','workflow_state','created_at','minor_override','requires_unused_confirmation'].map(k=>[k,row[k]]));
    })};
    const m=p.match(/^\/api\/cases\/([a-f0-9]+)(?:\/(copy|decision|memo))?$/);
    if(m){
      const r=stored(m[1]);
      if (!m[2])return copy(r);
      if(m[2]==='memo') {
        if(r.workflow_state!=='pending')error('409');
        return {text:({KO:'적용 시장, 이벤트와 효력 기간을 담당자에게 확인해 주세요.',JA:'対象地域とイベント、適用期間を担当者に確認してください。',EN:'Ask the reviewer to verify the market, event and effective period.'}[r.lang]||'Check the source and effective period.'),mode:'offline_template'};
      }
      if(m[2]==='decision'){
        if(!['approve_interim','reject'].includes(body?.action) || !body?.reason?.trim())error('422');
        if(r.workflow_state!=='pending'){
          const same=body.action==='approve_interim'?'interim_approved':'rejected';
          if(r.workflow_state===same && r.action_reason===body.reason.trim() && r.unused_confirmed===(body.unused_confirmed===true))return copy(r);
          error('409');
        }
        if(body.action==='approve_interim' && (r.requires_unused_confirmation||r.minor_override) && body.unused_confirmed!==true)error('422');
        if(body.action==='approve_interim' && !r.interim_preview)error('422');
        r.workflow_state=body.action==='approve_interim'?'interim_approved':'rejected';
        r.copy_kind=r.workflow_state==='interim_approved'?'interim':'none';
        r.copy_lock=r.copy_kind==='none';r.tone_locked=true;r.tone_options={};
        r.public_reply=r.copy_lock?'':r.interim_preview;r.action_reason=body.reason.trim();r.resolved_at=stamp();
        r.unused_confirmed=body.unused_confirmed===true;
        delete r.receipt_ack;
        set('case:'+r.review_id,r);
        if(r.copy_kind==='interim')addEvent(r,'INTERIM_APPROVED','interim');
        return copy(r);
      }
      if(body?.kind==='receipt'){
        if(!r.receipt_ack)error('409');
        const eventKey='receipt:'+r.review_id;
        if(!get(eventKey))set(eventKey,{review_id:r.review_id,actor:'browser_practice',created_at:stamp(),lang:r.receipt_ack.lang});
        return {...r.receipt_ack,kind:'receipt'};
      }
      if(r.copy_lock)error('409');
      if(r.copy_kind==='interim' && body?.tone)error('409');
      const tone=body?.tone||'standard';
      if(!['easy','standard','polite'].includes(tone))error('400');
      const text=r.copy_kind==='interim'?r.public_reply:(r.tone_options[tone]||r.public_reply);
      return {text,kind:r.copy_kind,tone:r.copy_kind==='draft'?tone:null};
    }
    const docs=window.ENSAPIA_PUBLIC_INDEX?.docs||[];
    if(p==='/api/search'){
      const q=normalize(url.searchParams.get('q'));
      const items=docs.filter(d=>['service','lang','doc_type'].every(k=>!url.searchParams.get(k)||url.searchParams.get(k)===d[k]) &&
        (!q || normalize([d.title,d.article_id,d.tenant,d.url].join(' ')).includes(q))).slice(0,40);
      return {items,count:items.length};
    }
    const docId=p.match(/^\/api\/doc\/(\d+)$/);
    if(docId){
      const d=docs.find(x=>String(x.id)===docId[1])||error('404');
      const evidence=Object.values(data.examples).flatMap(r=>[...(r.evidence||[]),...(r.related_references||[])]).find(e=>e.id===d.id);
      const stored=d.has_body && typeof d.body==='string'?d.body:'';
      const body=stored||evidence?.snip||'';
      return {doc:{...d,body,body_kind:stored?'snapshot':body?'excerpt':'missing'},siblings:docs.filter(x=>d.tenant===x.tenant && d.service===x.service && d.article_id &&
        x.article_id===d.article_id && x.id!==d.id)};
    }
    error('404');
  }
  const published=globalThis.location?.protocol==='https:' && globalThis.location.pathname.startsWith('/final/');
  const viewing=published && globalThis.location.hash.startsWith('#watch=');
  const watchId=viewing?globalThis.location.hash.slice(7):'';
  async function roomRequest(path, body) {
    const res=await fetch('/api/final-room/'+path,{method:body?'POST':'GET',
      credentials:body?'same-origin':'omit',cache:'no-store',
      ...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
    if(!res.ok)error(String(res.status));
    return res.json();
  }
  let sentRevision='', sending=null;
  async function transmit(force) {
    if(sending){await sending;return transmit(force);}
    const current=live();
    if(!force && (!get('room') || sentRevision===current.revision))return;
    sending=(async()=>{
      // Explicitly allowlist non-text fields; no notes, edits, names or inquiry contents leave this device.
      const entries=saves().flatMap(s=>{
        let changed=false;
        const out=s.events.map(e=>{
          if(!e.event_key){e.event_key=key();changed=true;}
          return {sample_key:s.review_id,event_key:e.event_key,event:e.event,service:s.service,lang:s.lang,created_at:e.created_at};
        });
        if(changed)set('sample:'+s.review_id,s);
        return out;
      });
      let response;
      for(let offset=0;offset<Math.max(1,entries.length);offset+=40) {
        const batch={events:entries.slice(offset,offset+40)};
        if(offset+40>=entries.length && current.last_run_count) {
          const {total,passed,failed}=current.last_run;
          batch.last_run={total,passed,failed};
        }
        response=await roomRequest('batch',batch);
      }
      set('room',response.room);sentRevision=current.revision;
    })();
    try{await sending;}finally{sending=null;}
  }
  async function getTone(voice) {
    if (viewing) error('403');
    const options=data.audit_tones||{};
    if (!Object.hasOwn(options,voice)) error('400');
    const {opening,closing}=options[voice];
    const fallback=reason=>({voice,opening:opening[0],closing:closing[0],source:'local_fallback',reason});
    if (!published) return fallback('offline');
    try {
      const response=await fetch('/api/final-tone',{method:'POST',credentials:'same-origin',cache:'no-store',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({voice})});
      if (!response.ok) return fallback('provider_unavailable');
      const result=await response.json();
      if (result.voice!==voice || !['gemini','gemini_cache','local_fallback'].includes(result.source) ||
          ![result.opening,result.closing].every(line=>typeof line==='string' && line.length>=6 &&
            line.length<=72 && line.endsWith('。') && !/[\r\n]/.test(line))) return fallback('invalid_output');
      return {voice,opening:result.opening,closing:result.closing,source:result.source,reason:result.reason||null};
    } catch {
      return fallback('provider_unavailable');
    }
  }

  window.DarkOpsDemo={
    getTone,
    share:async()=>{
      if(!published||viewing)error('403');
      await transmit(true);
      return new URL('/final/#watch='+get('room'),location.origin).href;
    },
    request:async(path,body)=>{
      if(viewing){
        if(!/^[0-9a-f]{32}$/.test(watchId))error('404');
        if(body)error('403');
        if(path==='api/evals/stress')return copy(data.stress);
        if(path==='api/evals/live'||path==='api/load'){
          const remote=await roomRequest(watchId);
          return path==='api/evals/live'?remote.live:{...api('api/load'),role:'observer',
            capabilities:{analyze:false,approve:false,eval:false,quarantine:false},scenarios:[],
            eval_kpi:{total:remote.live.event_count||0},live:remote.live};
        }
        error('403');
      }
      const preview=new URL(path,'https://exercise.invalid/').pathname==='/api/audit/preview';
      const writes=body && !preview;
      const result=writes && navigator.locks?.request ?
        await navigator.locks.request(ns+'write',()=>api(path,body)) : api(path,body);
      if(published && get('room') && (writes||path==='api/evals/live')) {
        try{await transmit(false);}catch{/* Keep the local receipt; the next refresh retries. */}
      }
      if(result?.review_id && result.decision)result.evidence_request=evidencePacket(result);
      return result;
    }
  };
})();
