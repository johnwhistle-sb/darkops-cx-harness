'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const dictionary = window.DESK_TEXT;
  const languages = ['ko','ja','en'];
  const watchRequested = location.pathname.startsWith('/final/') && location.hash.startsWith('#watch=');
  const rawIndex = window.ENSAPIA_PUBLIC_INDEX || {docs: []};
  let ui = 'ko';
  try { ui = languages.includes(localStorage.getItem('darkops-ui')) ? localStorage.getItem('darkops-ui') : 'ko'; } catch {}
  const state = {online:false, demo:false, load:null, pane:'cs', result:null, selected:null, cases:[],
    evaluation:null, live:null, stress:null, liveRequest:0, evalBusy:false, diff:null, diffVersion:0, diffFormat:'slack',
    docs:[], drawer:null, siblings:[], version:0, searchVersion:0, drawerVersion:0, panelVersion:0, edits:'', replyTone:'standard',
    audit:null, auditError:'', auditBusy:false, auditReply:null, reverify:null,
    auditVoice:'cx', auditTone:null, auditToneBusy:false, deliveryAsk:null};
  const services = ['HelloKittySweetDays','LivlyIsland','Pokecolo','PokecoloTwin','ENSAPIA'];
  const locales = ['KO','JA','EN','ZH-TW','ES'];
  const safeId = id => encodeURIComponent(String(id));
  function t(key, ...vars) {
    const row = dictionary[key];
    if (!row) return key || '';
    return (row[languages.indexOf(ui)] ?? row[0]).replace(/\{(\d+)\}/g, (_, n) => String(vars[Number(n)] ?? ''));
  }
  const text = (id, str) => { $(id).textContent = str ?? ''; };
  const hidden = (id, yes) => { $(id).hidden = Boolean(yes); };
  const list = val => Array.isArray(val) ? val : [];
  const caps = () => state.online ? (state.load?.capabilities || {}) : {};
  const can = key => (!watchRequested || key==='observe') && Boolean(caps()[key]);
  const observer = () => watchRequested || (state.demo && (state.load?.role==='observer' || (can('observe')&&!can('approve')&&!can('analyze'))));
  const tone = decision => ({ABSTAIN_LOCKED:'danger',HUMAN_REVIEW_DRAFT:'warn',AUTO_DRAFT_READY:'ok',NO_EVIDENCE:'refused'}[decision] || 'neutral');
  const printableId = base => base?.review_id ? t('recordId',base.review_id) : '';
  const allowedUrl = value => {
    try { const u = new URL(value); return u.protocol === 'https:' ? u.href : ''; } catch { return ''; }
  };
  function make(tag, val, cls) {
    const el = document.createElement(tag);
    if (val !== undefined) el.textContent = val;
    if (cls) el.className = cls;
    return el;
  }
  const squash = value => String(value ?? '').replace(/\s+/g,' ').trim();
  const plain = value => typeof value === 'string' || typeof value === 'number' ? squash(value) : '';
  const tally = value => Number.isInteger(value) && value >= 0 ? value : null;
  function choices(id, pairs, fallback) {
    const select = $(id), old = select.value;
    select.replaceChildren(...pairs.map(([value, label]) => new Option(label, value)));
    select.value = pairs.some(([v]) => v === old) ? old : fallback;
  }
  async function request(path, body) {
    if (state.demo) return window.DarkOpsDemo.request(path,body);
    const options = {cache:'no-store',credentials:'same-origin'};
    if (body !== undefined) Object.assign(options,{method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    let res;
    try { res = await fetch(path, options); } catch { throw new Error(t('failed')); }
    if (!res.ok) {
      const err = new Error(t(({400:'badRequest',401:'noPermission',403:'noPermission',404:'notFound',409:'changed',422:'badRequest'})[res.status] || 'failed') + ' (' + res.status + ')');
      // An audit source conflict says what changed since the last review. Only that body is kept; other errors stay message-only.
      if (res.status === 409) {
        try {
          const detail = await res.json();
          if (detail?.error === 'audit_snapshot_changed' && detail.reverify && typeof detail.reverify === 'object') err.reverify = detail.reverify;
        } catch {}
      }
      throw err;
    }
    try { return await res.json(); } catch { throw new Error(t('failed')); }
  }
  function formatTime(value) {
    if (!value) return '';
    // Old SQLite rows are stored in local KST, newer rows include an explicit offset.
    const v = String(value).replace(' ','T');
    const date = new Date(/(?:Z|[+-]\d\d:\d\d)$/.test(v) ? v : v + '+09:00');
    return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat(
      {ko:'ko-KR',ja:'ja-JP',en:'en-GB'}[ui],{timeZone:'Asia/Seoul',dateStyle:'short',timeStyle:'short',hourCycle:'h23'}
    ).format(date) + ' UTC+9';
  }
  const panes = [['audit','navAudit'],['cs','navCs'],['ops','navOps'],['eng','navEng']];
  function rolePermits(pane) {
    if (!state.online) return false;
    if (observer()) return pane==='eng';
    if (pane === 'audit') return true;
    if (pane === 'cs') return can('analyze') && state.load.role!=='ops';
    if (pane === 'ops') return state.demo || state.load?.role === 'ops' || state.load?.role === 'hq';
    return pane==='eng';
  }
  function showPane(pane, focus=false) {
    state.pane = rolePermits(pane) ? pane : ['cs','ops','eng','audit'].find(rolePermits) || null;
    for (const [key,nav] of panes) {
      const active = state.pane === key;
      hidden(nav,observer()&&key!=='eng');
      $(nav).disabled=!rolePermits(key); $(nav).setAttribute('aria-pressed',String(active));
      if(active)$(nav).setAttribute('aria-current','page');else $(nav).removeAttribute('aria-current');
      $(nav).classList.toggle('active',active);
      hidden(key+'Panel',!active);
    }
    document.querySelector('.worknav').hidden=!state.online || observer();
    hidden('kbPanel',observer());
    if (focus && state.pane) $(({audit:'auditTitle',cs:'caseText',ops:'queueRefresh'})[state.pane] || 'engTitle').focus();
  }
  function renderChrome() {
    document.documentElement.lang = ui;
    $('uiLang').value = ui;
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.dataset.i18n;
      if (!dictionary[key]) return;
      if (el.children.length) {
        const child = Array.from(el.childNodes).find(n => n.nodeType===3 && n.textContent.trim());
        if (child) child.textContent = ' ' + t(key) + ' ';
      } else el.textContent = t(key);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => el.placeholder=t(el.dataset.i18nPlaceholder));
    document.querySelectorAll('[data-i18n-aria]').forEach(el=>el.setAttribute('aria-label',t(el.dataset.i18nAria)));
    document.title = $('title').textContent.trim();
    text('mode',t(observer()?'sharedView':state.demo?'demoMode':state.online?'live':'offline')); text('sessionRole',t(observer()?'sharedView':state.demo?'practiceRole':state.online?state.load.role:'catalogue'));
    $('mode').dataset.tone=state.online?'ok':'warn';
    const s = state.load?.stats || {}, k = state.evaluation?.kpi || state.load?.eval_kpi || {};
    const golden = state.evaluation?.golden || state.load?.golden || {};
    const g = golden.total ? golden.passed + '/' + golden.total : '—';
    renderCatalogue(s,g);
    text('metricReview',k.total ?? '—'); text('metricGolden',g);
    text('kbMode',t(state.online&&!state.demo?'liveHint':'staticHint'));
    const ss = services.map(v=>[v,v]), ll = locales.map(v=>[v,v]);
    choices('service',[['',t('infer')],...ss],''); choices('locale',ll,'KO');
    choices('kbService',[['',t('anyService')],...ss],'');choices('kbLocale',[['',t('anyLang')],...ll],'');
    const types = state.online&&!state.demo ? (state.load?.role !== 'bpo' ? ['faq','legal','internal_sop','offline_template'] : ['faq','legal','offline_template']) : ['faq','legal'];
    choices('docType',[['',t('typeAll')],...types.map(key=>[key,t(key)])],'');
    choices('preset',[['',t('chooseSample')],...list(state.load?.scenarios).map(v=>[String(v.id),dictionary[v.id]?t(v.id):v.title])],'');
    updateScope();
    $('staleOnly').disabled=!state.online||state.demo; $('driftOnly').disabled=!state.online||state.demo;
    if (!state.online || state.demo) { $('staleOnly').checked=false; $('driftOnly').checked=false; }
    showPane(state.pane);
    if (!state.online) text('notice',t(watchRequested?'observerUnavailable':'offlineInfo'));
    renderLive();
  }
  // Index arithmetic comes only from stats.catalogue. Counts that do not add up are not printed as an equation.
  function catalogueView() {
    const c = state.online ? state.load?.stats?.catalogue : null;
    if (!c || typeof c !== 'object') return null;
    const total=tally(c.total), pub=tally(c.public_refs), sop=tally(c.internal_sop), tpl=tally(c.offline_template);
    if ([total,pub,sop,tpl].includes(null) || pub+sop+tpl!==total) return null;
    return {total,pub,sop,tpl,visible:tally(c.visible),exSop:tally(c.excluded_internal_sop),exTpl:tally(c.excluded_offline_template),
      quarantined:tally(c.quarantined),scope:['public','bpo','full'].includes(c.scope)?c.scope:''};
  }
  function renderCatalogue(s,g) {
    const c=catalogueView(), segments=[], notes=[], offlineCount=list(rawIndex.docs).length;
    if (!state.online) {
      segments.push([t('statOffline',offlineCount)]);notes.push(t('cat.offline'));
    } else {
      if (c) {
        const demo=c.sop+c.tpl, excluded=c.exSop==null || c.exTpl==null ? null : c.exSop+c.exTpl;
        const who=c.scope ? t('cat.who',t('cat.scope.'+c.scope)) : t('cat.whoBare');
        segments.push([t('cat.sum',c.total,c.pub,demo)]);
        notes.push(t('cat.demoParts',demo,c.sop,c.tpl));
        if (c.visible!=null && excluded!=null && c.visible===c.total-excluded)
          notes.push(excluded ? t('cat.access',who,c.visible,c.total,excluded,c.exSop,c.exTpl) : t('cat.accessAll',who,c.total));
        else if (c.visible!=null)
          notes.push([t('cat.visibleOnly',who,c.visible),excluded ? t('cat.excluded',excluded,c.exSop,c.exTpl) : ''].filter(Boolean).join(' · '));
        notes.push(t('cat.publicNote'));
      } else {
        segments.push([t('cat.fallback',s.visible_total ?? '—',s.total ?? '—')]);notes.push(t('cat.missing'));
      }
      segments.push([t('cat.quarantined',c?.quarantined ?? s.stale_cnt ?? '—')],[t('cat.regression',g),'kpi-fit']);
    }
    $('statsSummary').replaceChildren(...segments.map(([label,cls])=>make('span',label,'kpi-seg'+(cls?' '+cls:''))));
    $('catalogueNote').replaceChildren(...notes.map(note=>make('p',note)));
    hidden('catalogueNote',!notes.length);
    text('metricDocs',state.online ? (c?.visible ?? s.visible_total ?? s.total ?? '—') : offlineCount);
    text('metricStale',state.online ? (c?.quarantined ?? s.stale_cnt ?? '—') : '—');
  }
  function identity(d) {
    return [d.tenant || '',d.service,d.lang || d.locale,d.article_id].filter(Boolean).join(' · ');
  }
  function sourceRow(d) {
    const button = make('button',undefined,'doc-row'); button.type='button';
    const title=d.doc_type==='offline_template' ? String(d.title||'').replace(/^\[오프라인 템플릿\]\s*|\(LLM 장애 대비\)/gi,'').trim() : d.title;
    button.append(make('span',title || d.article_id || String(d.id),'row-title'),
      make('span',[identity(d),t(d.doc_type || 'faq'), d.is_stale?t('stale'):'',d.has_body===false?t('metaOnly'):''].filter(Boolean).join(' · '),'row-meta'));
    button.addEventListener('click',()=>openDoc(d,button));
    return button;
  }
  function renderSources(el, values, emptyKey) {
    const items = list(values);
    el.replaceChildren(...(items.length ? items.map(sourceRow) : [make('p',t(emptyKey),'muted')]));
  }
  // Related official guidance is context only. row.evidence stays the decision claim list, and these
  // rows never change the outcome, tone, copy lock or permissions. Each row shows only its own scope.
  // The first three codes are the ones the backend sends (API-CONTRACT.md); the rest are earlier brief aliases.
  const refNoteCodes = ['guardian_purchase_process','same_os_currency_rule','rarity_option_description',
    'minor_payment','paid_transfer','banner_options','general_rights'];
  const noSourceDecision = row => ['NO_EVIDENCE','SILENT_NOOP'].includes(row?.decision);
  const refSnip = ref => typeof ref?.snip === 'string' ? ref.snip.trim() : '';
  const refDoc = ref => ({id:ref.id,doc_type:ref.doc_type,title:ref.title,url:ref.url,lang:ref.lang,locale:ref.locale,
    article_id:ref.article_id,tenant:ref.tenant,service:ref.service});
  function relatedRefs(row) {
    if (!row || noSourceDecision(row)) return [];
    const claimed = new Set(list(row.evidence).slice(0,1).map(d => d && d.id != null ? String(d.id) : '').filter(Boolean));
    return list(row.related_references).filter(ref => ref && typeof ref === 'object' && ref.usage === 'reference_only' &&
      (plain(ref.title) || refSnip(ref)) && !(ref.id != null && claimed.has(String(ref.id))));
  }
  function refIdentity(ref) {
    const lang = plain(ref.lang), locale = plain(ref.locale);
    return [plain(ref.tenant),plain(ref.service),lang,locale && locale.toLowerCase() !== lang.toLowerCase() ? locale : '',
      plain(ref.article_id)].filter(Boolean).join(' · ');
  }
  function refScopeList(ref) {
    const code = refNoteCodes.includes(ref?.scope_note_code) ? ref.scope_note_code : 'generic';
    const facts = make('dl',undefined,'ref-scope');
    for (const part of ['can','must']) {
      const line = make('div');
      line.append(make('dt',t('ref.'+part)),make('dd',t('ref.scope.'+code+'.'+part)));
      facts.append(line);
    }
    return facts;
  }
  function refCard(ref) {
    const card = make('div',undefined,'ref-card'), head = make('div',undefined,'ref-head');
    const title = plain(ref.title) || plain(ref.article_id) || t('ref.untitled');
    const snip = refSnip(ref), lang = plain(ref.lang) || plain(ref.locale);
    // The source title stays in its original language; only the scope note below follows the UI language.
    const heading = make('h5',title,'row-title');
    if (lang && plain(ref.title)) heading.lang = lang.toLowerCase();
    head.append(heading,make('span',t('ref.usage'),'tag'));
    card.append(head);
    const meta = [refIdentity(ref),typeof ref.doc_type === 'string' && Array.isArray(dictionary[ref.doc_type]) ? t(ref.doc_type) : ''].filter(Boolean).join(' · ');
    if (meta) card.append(make('p',meta,'row-meta'));
    if (snip) {
      const quote = make('blockquote',snip,'source-quote');
      if (lang) quote.lang = lang.toLowerCase();
      card.append(quote);
    } else card.append(make('p',t('ref.noSnip'),'hint'));
    card.append(refScopeList(ref));
    const actions = make('div',undefined,'ref-actions'), open = make('button',t('ref.open'),'subtle');
    open.type = 'button'; open.setAttribute('aria-haspopup','dialog'); open.setAttribute('aria-label',t('ref.open')+' · '+title);
    open.addEventListener('click',() => openDoc(refDoc(ref),open,ref));
    actions.append(open);
    const href = allowedUrl(ref.url);
    if (href) {
      const link = make('a',t('drawer.link'),'doc-link');
      link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.setAttribute('aria-label',t('drawer.link')+' · '+title);
      actions.append(link);
    } else actions.append(make('span',t('ref.noLink'),'hint'));
    card.append(actions);
    return card;
  }
  // listId holds the claim evidence; groupId is the reference group, whose list is groupId + 'List'.
  function renderEvidence(listId, groupId, row) {
    const refs = relatedRefs(row);
    const rightsGap = row.risk_code === 'IP_LICENSE' && row.workflow_state === 'pending' && !noSourceDecision(row);
    renderSources($(listId),list(row.evidence).slice(0,1),refs.length ? 'ref.noClaim' : rightsGap ? 'ref.rightsRequest' : 'noEvidence');
    const nodes = refs.slice(0,3).map(refCard), rest = refs.slice(3);
    if (rest.length) {
      const more = make('details',undefined,'ref-more');
      more.append(make('summary',t('ref.more',rest.length)),...rest.map(refCard));
      nodes.push(more);
    }
    $(groupId+'List').replaceChildren(...nodes);
    hidden(groupId,!refs.length);
  }
  // List label order: backend title_key (preset or queue topic), then a plain title, then a topic fallback.
  // Raw inquiry text, identifiers and hashes are never used as a label.
  const topicByRisk = {MINOR_DISPUTE:'payment',IP_LICENSE:'rights',PRIVACY_REQUEST:'privacy',ACCOUNT_REVIEW:'account'};
  function caseTitle(item) {
    const key = typeof item?.title_key === 'string' ? item.title_key : '';
    if (/^(?:sc_[a-z0-9_]+|queue\.topic\.[a-z0-9_]+)$/.test(key) && Array.isArray(dictionary[key])) return t(key);
    const title = typeof item?.title === 'string' ? squash(item.title) : '';
    const sameCase = item && state.selected && state.selected.review_id === item.review_id ? state.selected : null;
    const raw = squash(item?.case_text ?? sameCase?.case_text).toLowerCase(), probe = title.replace(/[….\s]+$/,'').toLowerCase();
    const unsafe = title.length < 2 || title.length > 80 || /[\u0000-\u001f\u007f]/.test(title) ||
      /[0-9a-f]{12,}/i.test(title) || /^[\w.:#-]{20,}$/.test(title) || /[\w.+-]+@[\w-]+\.[\w.-]+/.test(title) ||
      [item?.review_id,item?.uid,item?.user_id].some(id => plain(id) && title.includes(plain(id))) ||
      (raw && probe.length >= 6 && raw.includes(probe));
    return unsafe ? t('queue.topic.'+(topicByRisk[item?.risk_code] || 'generic')) : title;
  }
  function localizedOwner(row) {
    const code = row?.owner?.code || row?.owner_code || row?.risk_code || row?.code;
    const key = ({MINOR_DISPUTE:'ownerLaw',REGIONAL_LAW:'ownerLaw',IP_LICENSE:'ownerIp',UNCONFIRMED_POLICY:'ownerLoc',VIP_ESCALATION:'ownerCx',SENIOR_CX:'ownerCx',CX_REVIEW:'ownerGeneral',EVIDENCE_MISSING:'ownerGeneral',ACCOUNT_REVIEW:'ownerGeneral'})[code];
    return key ? t(key) : (row?.owner?.dri || row?.dri || code || '');
  }
  function ownerDisplay(row) {
    const name=localizedOwner(row), hours=String(row?.owner?.sla || '').match(/\d+/)?.[0];
    return [name,hours?t('demoDeadline',hours+' h'):''].filter(Boolean).join(' · ');
  }
  function evidenceRequestView(row) {
    const req = row && row.evidence_request;
    if (!req || row.workflow_state !== 'pending' || observer()) return null;
    const fieldText = key => dictionary['evidence.field.' + key] ? t('evidence.field.' + key) : '';
    const known = list(req.known).map(pair => {
      const label = fieldText(pair?.field);
      return label && (typeof pair.value === 'string' || typeof pair.value === 'number') ? label + ' · ' + pair.value : '';
    }).filter(Boolean);
    const missing = list(req.missing).map(fieldText).filter(Boolean);
    const nextKey = 'evidence.next.' + req.next_action;
    const next = dictionary[nextKey] ? t(nextKey) : '';
    const source = req.source;
    const href = allowedUrl(source?.url);
    const origin = source?.usage === 'verified_claim' ? t('evidence.verified') : t('evidence.reference');
    const sources = href && source?.title ? [{title:origin + ' · ' + source.title, url:href,
      identity:[source.tenant,source.article_id].filter(Boolean).join(' / '),
      quoteHash:/^[a-f0-9]{64}$/i.test(source.quote_hash || '') ? source.quote_hash : ''}] : [];
    return { known, missing, next, owner:localizedOwner({owner_code:req.owner_code}) || '',
      receipt:typeof req.reference === 'string' ? req.reference : '', sources };
  }

  function handoffView(row) {
    if (!row || observer() || row.workflow_state !== 'pending' || ['NO_EVIDENCE','SILENT_NOOP'].includes(row.decision)) return null;
    const view = evidenceRequestView(row);
    return view && (view.missing.length || view.next) ? view : null;
  }
  function handoffRequestText(view) {
    const out = [t('handoff.reqHead')];
    const group = (label,items) => { if (items.length) out.push('',label+':',...items.map(item => '- '+item)); };
    if (view.receipt) out.push(t('handoff.reqReceipt',view.receipt));
    if (view.owner) out.push(t('handoff.owner')+': '+view.owner);
    group(t('handoff.known'),view.known);
    group(t('handoff.missing'),view.missing);
    if (view.next) out.push('',t('handoff.next')+':',view.next);
    group(t('handoff.sources'),view.sources.map(source => [source.title, source.identity, allowedUrl(source.url),
      source.quoteHash ? 'SHA-256 ' + source.quoteHash : ''].filter(Boolean).join(' · ')));
    out.push('',t('handoff.reqFoot'));
    return out.join('\n');
  }
  function handoffSource(source) {
    const li = make('li'), href = allowedUrl(source.url), label = source.title || href;
    if (!href) { li.textContent = label; return li; }
    const link = make('a',label,'doc-link');
    link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer';
    li.append(link);
    return li;
  }
  // prefix is the section id: 'handoff' (CS result) or 'reviewHandoff' (reviewer form).
  function renderHandoff(prefix, row) {
    const view = handoffView(row), box = $(prefix);
    const caseKey = view ? [row.review_id || view.receipt,ui].join('|') : '';
    if (box.dataset.caseKey !== caseKey) { box.dataset.caseKey = caseKey; text(prefix+'Status',''); $(prefix+'Preview').open = false; }
    box.hidden = !view;
    const groups = {
      Known: list(view?.known).map(item => make('li',item)),
      Missing: list(view?.missing).map(item => make('li',item)),
      Sources: list(view?.sources).map(handoffSource)
    };
    for (const [part,nodes] of Object.entries(groups)) { $(prefix+part).replaceChildren(...nodes); hidden(prefix+part+'Row',!nodes.length); }
    for (const [part,value] of [['Owner',view?.owner],['Next',view?.next],['Receipt',view?.receipt]]) { text(prefix+part,value); hidden(prefix+part+'Row',!value); }
    $(prefix+'Text').value = view ? handoffRequestText(view) : '';
    $(prefix+'Copy').disabled = !view;
  }
  // Copies the internal request only. It calls no API, sends nothing and leaves the customer-reply lock alone.
  async function copyHandoff(prefix) {
    const box = $(prefix), field = $(prefix+'Text'), value = field.value, caseKey = box.dataset.caseKey;
    if (box.hidden || !value) return;
    let copied = false;
    try { await navigator.clipboard.writeText(value); copied = true; }
    catch {
      if (box.dataset.caseKey !== caseKey) return;
      $(prefix+'Preview').open = true; field.focus(); field.select();
      try { copied = document.execCommand('copy'); } catch {}
    }
    if (box.dataset.caseKey !== caseKey) return;
    $(prefix+'Status').dataset.tone = copied ? 'ok' : 'warn';
    text(prefix+'Status',t(copied ? 'handoff.copied' : 'handoff.manual'));
  }
  const rightsFields = ['market','use','channel','date'];
  const rightsValues = {market:['JP','KR'], use:['in_app_display','sale'], channel:['game_banner','online_shop']};
  function rightsText(value) {
    return value && dictionary['rights.' + value] ? t('rights.' + value) : value || t('rights.unknown');
  }
  function renderRightsScope(host, row) {
    const eligible = row && row.workflow_state === 'pending' && row.risk_code === 'IP_LICENSE' && !observer();
    host.hidden = !eligible;
    if (!eligible) { host.dataset.view = ''; host.replaceChildren(); return; }
    const view = String(row.review_id || '') + ':' + ui;
    if (host.dataset.view === view) return;
    host.dataset.view = view;
    const details = make('details', undefined, 'rights-scope'), summary = make('summary',t('rights.heading'));
    const body = make('div',undefined,'rights-body'), fields = make('div',undefined,'rights-fields');
    const status = make('p',undefined,'rights-status'), rows = make('table',undefined,'rights-results'), grant = make('p',undefined,'rights-ref');
    status.setAttribute('role','status'); status.setAttribute('aria-live','polite');
    const inputs = {};
    const defaults = {market:'KR',use:'sale',channel:'online_shop',date:'2026-12-09'};
    for (const field of rightsFields) {
      const label = make('label'), control = make(field==='date' ? 'input' : 'select');
      label.append(make('span',rightsText(field)));
      if (field==='date') control.type='date';
      else for (const val of ['',...rightsValues[field]]) control.append(new Option(val ? rightsText(val) : t('rights.unknown'),val));
      control.value=defaults[field];control.dataset.scope=field;inputs[field]=control;
      label.append(control);fields.append(label);
    }
    body.append(make('p',t('rights.fixture'),'rights-fixture'),fields,status,rows,grant);
    details.append(summary,body);host.replaceChildren(details);
    let version=0;
    async function compare() {
      const seq=++version;
      const params=new URLSearchParams({asset:'ribbon-fox'});
      for(const field of rightsFields)params.set(field,inputs[field].value);
      rows.replaceChildren();grant.textContent='';status.textContent=t('working');status.dataset.scopeStatus='loading';
      try {
        const result=await request('api/rights/check?'+params);
        if(seq!==version || !details.isConnected || host.dataset.view!==view)return;
        if(!result.fixture || result.changes_case!==false || !['within','outside','incomplete'].includes(result.status))throw new Error(t('failed'));
        status.textContent=t('rights.'+result.status);status.dataset.scopeStatus=result.status;
        const head=rows.createTHead().insertRow();
        for(const label of ['field','requested','permitted','verdict']) {
          const th=make('th',t('rights.'+label)); th.scope='col';head.append(th);
        }
        const tbody=rows.createTBody();
        for (const check of list(result.checks)) {
          const item=tbody.insertRow();item.dataset.match=check.status;
          const field=make('th',rightsText(check.field));field.scope='row';
          item.append(field,make('td',rightsText(check.requested)),make('td',rightsText(check.permitted)),
            make('td',rightsText(check.status),'rights-check-state'));
        }
        grant.textContent=t('rights.grantRef')+' · '+String(result.grant?.ref || '');
      } catch(err) {
        if(seq===version && details.isConnected) {status.dataset.scopeStatus='unavailable';status.textContent=t('rights.unavailable');}
      }
    }
    details.addEventListener('toggle',()=>{if(details.open)compare();}); fields.addEventListener('change',compare);
  }
  function renderResult() {
    const d = state.result;
    hidden('result',!d);
    renderHandoff('handoff',d);
    renderRightsScope($('csRights'),d);
    if (!d) return;
    const refused=d.decision==='NO_EVIDENCE';
    $('result').classList.toggle('refused',refused); hidden('refusalNote',!refused); hidden('replyBlock',refused);
    hidden('compareBanner',!hasBannerComparison(d));
    text('decision',t(d.decision)); $('decision').dataset.tone=tone(d.decision);
    text('caseRef',[d.review_id,d.detected_service,t('target',d.lang || d.target_lang || $('locale').value),t(d.workflow_state)].filter(Boolean).join(' · '));
    const reason = d.risk_code && d.risk_code!=='NONE' ? t(d.risk_code) : '';
    text('reason',[d.minor_override?t('minorFlag'):reason,d.copy_kind==='interim'?t('interim'):''].filter(Boolean).join(' · '));
    hidden('reason',!$('reason').textContent);
    const own = d.owner || d.owner_code ? ownerDisplay(d) : '';
    text('assignment',own); hidden('assignment',!own || !!handoffView(d));
    const drift=d.drift;
    const compared=drift?.values ? Object.entries(drift.values).map(([locale,value])=>locale+' '+value).join(' / ') : '';
    const driftLine=drift && drift.state && drift.state!=='not_applicable' ? [t(drift.state),drift.field,compared,list(drift.missing_locales).length?t('missingLocales',drift.missing_locales.join(', ')):''].filter(Boolean).join(' · ') : '';
    text('drift',driftLine);hidden('drift',!driftLine);
    const c = d.user_ctx || {};
    const extras = state.load.role !== 'bpo' ? [c.ltv_30d_krw != null ? 'LTV (30d): '+Number(c.ltv_30d_krw).toLocaleString()+' KRW':'',c.paid_currency != null ? t('paid')+': '+c.paid_currency:'',c.past_refund_cnt != null ? t('past')+': '+c.past_refund_cnt:''].filter(Boolean).join(' · ') : '';
    text('userContext',extras); hidden('userContext',!extras);
    hidden('internal',state.load.role==='bpo'||!d.internal_note); text('internal',state.load.role==='bpo'?'':d.internal_note);
    $('reply').value = state.edits; $('reply').readOnly = d.copy_lock!==false || d.copy_kind!=='draft';
    $('reply').lang = String(d.lang || $('locale').value || 'ko').toLowerCase();
    for(const btn of document.querySelectorAll('[data-tone-choice]')){
      const choice=btn.dataset.toneChoice;
      btn.disabled=d.tone_locked!==false || !d.tone_options?.[choice] || d.copy_kind!=='draft';
      btn.setAttribute('aria-pressed',String(choice===state.replyTone));
    }
    hidden('toneHint',d.tone_locked===false);
    hidden('reply',d.copy_lock && !d.public_reply);
    text('replyHint',t(d.copy_lock?'waitingReply':'cs.reply.hint'));
    $('copy').disabled = d.copy_lock!==false || !['draft','interim'].includes(d.copy_kind) || !d.review_id || !state.edits.trim();
    $('refresh').disabled=!d.review_id;
    renderEvidence('evidence','relatedRefs',d);
    $('template').replaceChildren(...(d.template?[sourceRow(d.template)]:[]));hidden('template',!d.template);
    for (const id of ['reason','assignment','drift']) $(id).parentElement.hidden=$(id).hidden;
    for(const id of ['userContext','internal','template']) { const block=$(id).closest('.block');if(block)block.hidden=$(id).hidden; }
    $('abstain').parentElement.hidden=refused || d.decision==='SILENT_NOOP';
  }
  function acceptResult(d) {
    state.result=d; state.replyTone='standard';state.edits=d.public_reply || ''; text('copyStatus','');renderResult();
  }
  function chooseTone(choice) {
    const d=state.result;
    if(!d || d.copy_kind!=='draft' || d.tone_locked!==false || !d.tone_options?.[choice] || state.replyTone===choice) return;
    if(state.edits!==d.tone_options[state.replyTone] && !window.confirm(t('toneEditConfirm')))return;
    state.replyTone=choice;state.edits=d.tone_options[choice];text('copyStatus','');renderResult();
  }
  function updateScope() {
    text('scopeSummary',[t('cs.scope'),$('service').value || t('infer'),$('locale').value].filter(Boolean).join(' · '));
  }
  function invalidate() {
    state.version++; state.result=null; state.edits=''; text('copyStatus','');$('analyze').disabled=!can('analyze');updateScope();renderResult();
  }
  async function analyze(ev) {
    ev.preventDefault();if (!can('analyze')) return;
    const caseText=$('caseText').value.trim(); if (!caseText) {text('notice',t('invalidInput'));$('caseText').focus();return;}
    invalidate(); const v=state.version;
    $('analyze').disabled=true;text('notice',t('working'));
    try {
      const data=await request('api/analyze',{text:caseText,uid:$('uid').value.trim(),service:$('service').value,lang:$('locale').value,input_type:$('inputType').value});
      if (v!==state.version) return;
      acceptResult(data);text('notice','');$('result').focus({preventScroll:true});$('result').scrollIntoView({block:'start'});
    } catch(e){if(v===state.version)text('notice',e.message);}
    finally {if(v===state.version)$('analyze').disabled=false;}
  }
  async function refreshResult() {
    const id=state.result?.review_id, v=state.version;
    if (!id) return;
    try {const d=await request('api/cases/'+safeId(id));if(v===state.version){acceptResult(d);text('copyStatus',t('refreshed'));}}
    catch(e){if(v===state.version)text('copyStatus',e.message);}
  }
  async function logAction(verdict, edited) {
    const d=state.result, v=state.version;
    if (!d?.review_id) return;
    try {
      await request('api/evals',{review_id:d.review_id,human_verdict:verdict,notes:'',...(edited?{edited_reply:edited}:{}),...(d.copy_kind==='draft'&&['APPROVED','EDITED'].includes(verdict)?{tone:state.replyTone}:{})});
      await syncLive();
      if(v===state.version)text('copyStatus',t(['EDITED','APPROVED'].includes(verdict)?'copyLogged':'saved'));
    } catch(e){if(v===state.version)text('copyStatus',['EDITED','APPROVED'].includes(verdict)?t('copyUnlogged'):e.message);}
  }
  async function copyResult() {
    const d=state.result, v=state.version;
    if (!d?.review_id || $('copy').disabled) return;
    $('copy').disabled=true;
    try {
      const selectedTone=state.replyTone;
      const authorized=await request('api/cases/'+safeId(d.review_id)+'/copy',d.copy_kind==='draft'?{tone:selectedTone}:{});
      if (v!==state.version) return;
      const expectedText=d.copy_kind==='draft'?d.tone_options?.[selectedTone]||d.public_reply:d.public_reply;
      if(state.replyTone!==selectedTone || authorized.kind!==d.copy_kind || authorized.text!==expectedText) throw new Error(t('changed'));
      const value = authorized.kind==='interim' ? authorized.text : state.edits;
      if (!value || !['draft','interim'].includes(authorized.kind)) throw new Error(t('changed'));
      $('reply').value=value;
      let copied=false;
      try {await navigator.clipboard.writeText(value); copied=true;} catch { $('reply').focus();$('reply').select();try{copied=document.execCommand('copy');}catch{} }
      if(v!==state.version) return;
      if (!copied) {text('copyStatus',t('copyManual'));return;}
      await logAction(value===authorized.text?'APPROVED':'EDITED',value===authorized.text?null:value);
    } catch(e){if(v===state.version) {await refreshResult();text('copyStatus',e.message);}}
    finally {if(v===state.version)renderResult();}
  }
  function renderQueue() {
    const container=$('queue');container.replaceChildren();
    if (observer()) return;
    if (!state.cases.length) {container.append(make('p',t('empty'),'muted'));return;}
    for(const item of state.cases) {
      // The label is the human title. The row still opens its own record through the actual review_id.
      const button=make('button',undefined,'doc-row');button.type='button';
      button.setAttribute('aria-pressed',String(item.review_id===state.selected?.review_id));
      const meta=make('span',undefined,'row-meta'), status=item.workflow_state?t(item.workflow_state):'';
      const rest=[item.service,item.lang,localizedOwner(item),formatTime(item.created_at)].filter(Boolean).join(' · ');
      if(status)meta.append(make('span',status,'row-state'));
      if(rest)meta.append((status?' · ':'')+rest);
      button.append(make('span',caseTitle(item),'row-title'),meta);
      button.addEventListener('click',()=>selectCase(item.review_id));
      container.append(button);
    }
  }
  function renderCase() {
    const item=observer()?null:state.selected;hidden('reviewForm',!item);
    renderHandoff('reviewHandoff',item);
    renderRightsScope($('opsRights'),item);
    if(!item){
      for(const id of ['reviewCaseTitle','reviewState','reviewRef','reviewText','caseReported','previewText','memoText'])text(id,'');
      $('reviewEvidence').replaceChildren();$('reviewRelatedList').replaceChildren();hidden('reviewRelated',true);
      return;
    }
    hidden('compareReview',!hasBannerComparison(item));
    text('reviewCaseTitle',caseTitle(item));
    text('reviewState',item.workflow_state?t(item.workflow_state):'');hidden('reviewState',!item.workflow_state);
    $('reviewState').dataset.tone=({pending:'warn',interim_approved:'ok',ready:'ok'})[item.workflow_state] || 'neutral';
    text('reviewRef',plain(item.review_id) || '—');
    text('reviewText',[t(item.risk_code),ownerDisplay(item),item.service || item.detected_service,item.lang].filter(Boolean).join(' · '));
    text('caseReported',item.case_text || '');
    $('caseReported').lang=String(item.lang || 'ko').toLowerCase();hidden('reportedBlock',!item.case_text);
    renderEvidence('reviewEvidence','reviewRelated',item);
    text('previewText',item.interim_preview);$('previewText').lang=String(item.lang||'ko').toLowerCase();
    hidden('previewBlock',!item.interim_preview);
    hidden('memoBlock',item.workflow_state!=='pending'||!rolePermits('ops'));
    const memo=state.memo;
    text('memoText',memo?.text||'');hidden('memoText',!memo?.text);
    text('memoStatus',memo?.mode?t(memo.mode):'');
    $('makeMemo').disabled=Boolean(state.memoBusy);
    const writable=can('approve') && item.workflow_state==='pending' && (state.demo ||
      (state.load?.role==='ops' && (!item.owner_code || !state.load.owner_code || item.owner_code===state.load.owner_code)));
    hidden('minorLine',!writable||!(item.requires_unused_confirmation || item.minor_override));
    $('unused').disabled=!writable || !(item.requires_unused_confirmation || item.minor_override);
    $('approve').disabled=!writable;$('reject').disabled=!writable;$('reviewReason').readOnly=!writable;
  }
  async function selectCase(id) {
    if(observer())return;
    const stamp=++state.panelVersion;
    try {
      const item=await request('api/cases/'+safeId(id));
      if(stamp!==state.panelVersion)return;
      state.selected=item;state.memo=null;state.memoBusy=false;$('reportedBlock').open=false;$('reviewReason').value=item.action_reason || item.reason || item.review_reason || '';$('unused').checked=false;
      text('reviewFeedback','');renderQueue();renderCase();
    }catch(e){if(stamp===state.panelVersion)text('reviewFeedback',e.message);}
  }
  async function loadQueue() {
    if(!rolePermits('ops'))return;
    try {
      const data=await request('api/cases');state.cases=list(data.items);
      renderQueue();
      if(state.selected) await selectCase(state.selected.review_id);
    } catch(e){text('reviewFeedback',e.message);}
  }
  async function decide(action) {
    const item=state.selected;if(!item || !can('approve')) return;
    const reason=$('reviewReason').value.trim();
    if(!reason){text('reviewFeedback',t('needReason'));$('reviewReason').focus();return;}
    if(action==='approve_interim' && (item.requires_unused_confirmation || item.minor_override) && !$('unused').checked){text('reviewFeedback',t('needCheck'));$('unused').focus();return;}
    const stamp=++state.panelVersion;
    $('approve').disabled=true;$('reject').disabled=true;text('reviewFeedback',t('working'));
    try {
      const updated=await request('api/cases/'+safeId(item.review_id)+'/decision',{action,reason,unused_confirmed:$('unused').checked});
      if(stamp!==state.panelVersion)return;
      state.selected=updated; state.cases=state.cases.map(x=>x.review_id===updated.review_id?{...x,...updated}:x);
      renderQueue();renderCase();text('reviewFeedback',t('saved')+' '+t(updated.workflow_state));
      await syncLive();
    }catch(e){if(stamp===state.panelVersion){renderCase();text('reviewFeedback',e.message);}}
  }
  async function draftMemo() {
    const item=state.selected, stamp=state.panelVersion;
    if(!item || item.workflow_state!=='pending' || !rolePermits('ops') || state.memoBusy)return;
    state.memoBusy=true;$('makeMemo').disabled=true;text('memoStatus',t('working'));
    try {
      const memo=await request('api/cases/'+safeId(item.review_id)+'/memo',{});
      if(stamp!==state.panelVersion)return;
      state.memo=memo;renderCase();
    } catch(e){if(stamp===state.panelVersion)text('memoStatus',e.message);}
    finally {if(stamp===state.panelVersion){state.memoBusy=false;$('makeMemo').disabled=false;}}
  }
  async function search(ev) {
    if(ev)ev.preventDefault();
    const v=++state.searchVersion;
    const q=$('query').value.trim(), service=$('kbService').value,lang=$('kbLocale').value,docType=$('docType').value;
    const drift=$('driftOnly').checked,stale=$('staleOnly').checked;
    text('searchStatus',t('searching'));
    try {
      let items;
      if(state.online){
        const p=new URLSearchParams({q,service,lang,doc_type:docType,drift_only:drift?'1':'0',stale_only:stale?'1':'0'});
        const r=await request('api/search?'+p);
        items=list(r.items).filter(d=>!stale||d.is_stale);
      }else{
        const query=q.normalize('NFKC').toLocaleLowerCase();
        items=list(rawIndex.docs).filter(d=>(!service||service===d.service)&&(!lang||lang===d.lang)&&(!docType||docType===d.doc_type)&&
          (!query||[d.title,d.article_id,d.tenant,d.url].join(' ').normalize('NFKC').toLocaleLowerCase().includes(query))).slice(0,40);
      }
      if(v!==state.searchVersion)return;
      state.docs=items;renderSources($('docs'),items,'noResults');
      text('searchStatus',items.length===40?t('limitHint',40):t('showing',items.length));
    }catch(e){if(v===state.searchVersion){state.docs=[];$('docs').replaceChildren();text('searchStatus',e.message);}}
  }
  function markText(el,body) {
    const q=$('query').value.trim();
    const terms=[...new Set([...(q.length>1?[q]:[]),'미성년','환불','권리','확률','返金','未成年','有償','refund','drop rate','minor','license'])].map(x=>x.replace(/[$.*+?^{}()|[\]\\]/g,'\\$&'));
    const re=new RegExp('('+terms.join('|')+')','gi');
    const frag=document.createDocumentFragment();
    body.split(re).forEach((piece,i)=>frag.append(i%2?make('mark',piece):document.createTextNode(piece)));
    el.replaceChildren(frag);
  }
  // The selected reference excerpt is shown from the case row itself, so it survives an empty or missing API body.
  function renderDrawerRef() {
    const ref=state.drawerRef;
    hidden('drawerRef',!ref);
    if(!ref){text('drawerRefQuote','');$('drawerRefScope').replaceChildren();return;}
    const snip=refSnip(ref), lang=plain(ref.lang) || plain(ref.locale);
    text('drawerRefQuote',snip);hidden('drawerRefQuote',!snip);hidden('drawerRefEmpty',Boolean(snip));
    if(lang)$('drawerRefQuote').lang=lang.toLowerCase();else $('drawerRefQuote').removeAttribute('lang');
    $('drawerRefScope').replaceChildren(refScopeList(ref));
  }
  function renderDrawer() {
    renderDrawerRef();
    const d=state.drawer;if(!d)return;
    const ref=state.drawerRef, snip=refSnip(ref), body=typeof d.body==='string'?d.body:'';
    text('drawerTitle',d.title || (d.id!=null?String(d.id):t('ref.untitled')));
    text('drawerMeta',[identity(d),t(d.doc_type || (state.drawerLocal?'':'faq')),d.is_stale?t('stale'):''].filter(Boolean).join(' · '));
    // A body that is empty or only repeats the excerpt is not printed a second time.
    if(snip && (!body.trim() || squash(body)===squash(snip)))text('drawerBody',t('ref.snipOnly'));
    else markText($('drawerBody'),d.body || (state.online?t('missingBody'):t('staticBody')));
    const href=(ref && allowedUrl(ref.url)) || allowedUrl(d.url);hidden('drawerLink',!href);
    if(href){$('drawerLink').href=href;$('drawerLink').rel='noopener noreferrer';$('drawerLink').target='_blank';}else $('drawerLink').removeAttribute('href');
    hidden('quarantineBox',!can('quarantine') || !d.id || state.drawerLocal);text('quarantine',t(d.is_stale?'staleOff':'staleOn'));
    $('siblings').replaceChildren();
    if(state.siblings.length){
      $('siblings').append(make('h3',t('related')),...state.siblings.map(other=>sourceRow({...other,service:other.service||d.service,doc_type:other.doc_type||d.doc_type})));
    }
  }
  let drawerOpener;
  // ref is the related_references row the reader picked. It adds a read-only excerpt and no action.
  async function openDoc(d,opener,ref) {
    const v=++state.drawerVersion;
    if(!$('drawer').open){drawerOpener=opener;$('drawer').showModal();$('drawerClose').focus();}
    state.drawer=null;state.siblings=[];state.drawerRef=ref || null;state.drawerLocal=false;
    text('drawerTitle',plain(d.title));text('drawerMeta','');text('drawerBody',t('searching'));text('drawerFeedback','');$('siblings').replaceChildren();
    hidden('quarantineBox',true);hidden('drawerLink',true);$('quarantineReason').value='';
    renderDrawerRef();
    // Without a loaded document the drawer falls back to the reference row itself: excerpt, scope and source link.
    const local=()=>{state.drawer=refDoc(ref);state.siblings=[];state.drawerLocal=true;renderDrawer();};
    try{
      const response=state.online && !(ref && d.id==null) ? await request('api/doc/'+safeId(d.id)) : {doc:d,siblings:[]};
      if(v!==state.drawerVersion)return;
      if(ref && !response?.doc){local();return;}
      state.drawer=response.doc;state.siblings=list(response.siblings);renderDrawer();
    }catch(e){
      if(v!==state.drawerVersion)return;
      if(ref)local();else text('drawerBody',e.message);
    }
  }
  async function quarantine() {
    const doc=state.drawer, version=state.drawerVersion, reason=$('quarantineReason').value.trim(), ref=state.drawerRef;
    if(!doc || !can('quarantine') || state.drawerLocal)return;
    if(!reason){text('drawerFeedback',t('needReason'));$('quarantineReason').focus();return;}
    $('quarantine').disabled=true;
    try{
      await request('api/stale',{doc_id:doc.id,is_stale:!doc.is_stale,reason});
      if(version!==state.drawerVersion)return;
      await openDoc(doc,drawerOpener,ref || undefined);text('drawerFeedback',t('staleSaved'));
      await search();
    }catch(e){if(version===state.drawerVersion)text('drawerFeedback',e.message);}
    finally{$('quarantine').disabled=false;}
  }
  function appendRecord(parent,head,body) {
    const el=make('div',undefined,'record');el.append(make('strong',head,'record-head'));
    if(body)el.append(make('p',body,'row-meta'));parent.append(el);
  }
  function hasBannerComparison(row) {
    return row?.risk_code==='UNCONFIRMED_POLICY' && (row.service || row.detected_service)==='HelloKittySweetDays' &&
      (row.drift?.field==='banner_or_rate.approved_version' || row.drift?.state==='unverified');
  }
  let diffOpener;
  function renderDiff() {
    const info=state.diff;
    if(!info)return;
    const sources=$('diffSources');
    sources.replaceChildren(...[info.source,info.target].map(side=>{
      const section=make('section',undefined,'diff-source');
      section.append(make('h3',side.locale));
      if(side.available){
        section.append(make('h4',side.title),make('p',[side.tenant,side.article_id].filter(Boolean).join(' · '),'row-meta'));
        const quote=make('blockquote',side.quote,'source-quote');quote.lang=side.locale.toLowerCase();section.append(quote);
        if(side.context_quote){
          const details=make('details'), additional=make('blockquote',side.context_quote,'source-quote');
          additional.lang=side.locale.toLowerCase(); details.append(make('summary',t('relatedClause')),additional);section.append(details);
        }
        const href=allowedUrl(side.url);
        if(href){const link=make('a',t('original'),'doc-link');link.href=href;link.target='_blank';link.rel='noopener noreferrer';section.append(link);}
      } else {
        section.classList.add('source-absent');section.append(make('p',t('diffGap'),'missing-evidence'));
      }
      return section;
    }));
    text('diffStatus',dictionary[info.comparison?.state]?t(info.comparison.state):t('diffScope'));
    $('locMemo').value=info.ticket?.[state.diffFormat] || '';
    $('locTicket').disabled=!info.ticket;
    text('locTicket',t('locTicket')+(info.ticket?.key?' · '+info.ticket.key:''));
    $('formatSlack').setAttribute('aria-pressed',String(state.diffFormat==='slack'));
    $('formatJira').setAttribute('aria-pressed',String(state.diffFormat==='jira'));
    $('copyLoc').disabled=!$('locMemo').value;
  }
  async function loadDiff() {
    const version=++state.diffVersion;
    state.diff=null;$('diffSources').replaceChildren();text('diffStatus',t('searching'));text('locFeedback','');
    hidden('locSummary',true);$('locTicket').disabled=true;$('locTicket').setAttribute('aria-expanded','false');
    try{
      const info=await request('api/localization/edge2?target='+encodeURIComponent($('diffTarget').value));
      if(version!==state.diffVersion)return;
      state.diff=info;renderDiff();
    }catch(e){if(version===state.diffVersion)text('diffStatus',e.message);}
  }
  function openDiff(button) {
    diffOpener=button;$('diffTarget').value='ES';state.diffFormat='slack';
    $('diffDrawer').showModal();$('diffClose').focus();loadDiff();
  }
  async function copyLoc(){
    const field=$('locMemo'), value=field.value;
    if(!value)return;
    try{await navigator.clipboard.writeText(value);text('locFeedback',t('copied'));}
    catch{field.focus();field.select();let ok=false;try{ok=document.execCommand('copy');}catch{}text('locFeedback',t(ok?'copied':'copyManual'));}
  }
  // Shadow audit: one stored public document and its language variants. Everything shown is the api/audit
  // envelope. The browser fetches nothing live and never opens a decision, an apply or a reply on its own.
  const auditOrder = ['JA','EN','ZH-TW'];
  const auditSnapStates = ['candidate','aligned','unavailable'];
  const auditStatuses = ['pending','keep','revise','hold','applied','exception'];
  const auditChannels = ['slack','github'];
  const auditVoices = ['cx','ops','notice'];
  const auditToneSources = ['gemini','gemini_cache','local_fallback'];
  function auditStage(review, status) {
    if (!review) return {current:'scan',done:[],skipped:[]};
    // An approved exception closes the review the way keep does: nothing is applied and no reply is drafted.
    if (status === 'keep' || status === 'exception') return {current:'',done:['scan','review'],skipped:['apply','reply']};
    if (status === 'revise') return {current:'apply',done:['scan','review'],skipped:[]};
    if (status === 'applied') return {current:'reply',done:['scan','review','apply'],skipped:[]};
    return {current:'review',done:['scan'],skipped:[]};
  }
  // flag is the one server-reported fact for this document: {label,tone}. Titles and quotes keep their own language.
  function auditCard(src, flag) {
    const card = make('article',undefined,'audit-src'), head = make('div',undefined,'audit-src-head');
    const lang = plain(src.lang), title = plain(src.title) || t('ref.untitled');
    const quote = typeof src.quote === 'string' ? src.quote.trim() : '';
    head.append(make('span',lang.toUpperCase() || '—','audit-lang'));
    if (flag) {
      const tag = make('span',flag.label,'tag');
      tag.dataset.tone = flag.tone; card.dataset.tone = flag.tone; head.append(tag);
    }
    const heading = make('h4',title,'row-title');
    if (lang && plain(src.title)) heading.lang = lang.toLowerCase();
    card.append(head,heading);
    if (quote) {
      const block = make('blockquote',quote,'source-quote');
      if (lang) block.lang = lang.toLowerCase();
      card.append(block);
    } else card.append(make('p',t('ref.noSnip'),'hint'));
    const stamp = formatTime(src.updated_at);
    if (stamp) card.append(make('p',t('audit.updated',stamp),'row-meta'));
    const href = allowedUrl(src.url);
    if (href) {
      const link = make('a',t('drawer.link'),'doc-link');
      link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.setAttribute('aria-label',t('drawer.link')+' · '+title);
      card.append(link);
    } else card.append(make('p',t('ref.noLink'),'hint'));
    return card;
  }
  function factRow(label, value, cls) {
    const row = make('div');
    row.append(make('dt',label),make('dd',value,cls));
    return row;
  }
  // The recorded run and the batch figures are saved demo data, not part of the audit envelope. Only the fields
  // named here are printed; anything else a saved event carries is left out.
  function savedProof(key) {
    const value = window.DARKOPS_DEMO_DATA?.[key];
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  }
  function matchTag(key, value) {
    if (typeof value !== 'boolean') return null;
    const tag = make('span',t(key+(value?'Yes':'No')),'tag');
    tag.dataset.tone = value ? 'ok' : 'warn';
    return tag;
  }
  function renderAuditTrace() {
    const trace = savedProof('audit_trace');
    hidden('auditTraceBlock',!trace);
    if (!trace) return;
    const events = list(trace.events).filter(ev => ev && typeof ev === 'object');
    text('auditTraceCount',t('audit.trace.count',events.length));
    $('auditTraceFacts').replaceChildren(...[['mode',trace.mode],['model',trace.model],['article',trace.article_id],
      ['related',trace.related_article_id],['severity',trace.severity],['status',trace.status]]
      .filter(([,value]) => plain(value)).map(([key,value]) => factRow(t('audit.trace.'+key),plain(value))));
    $('auditTraceEvents').replaceChildren(...events.map(ev => {
      const li = make('li'), head = make('p',undefined,'trace-head');
      const name = tally(ev.step) == null ? plain(ev.step) : '', tool = plain(ev.tool);
      // A numbered step keeps its recorded number; otherwise the list order is the order the events were saved in.
      if (tally(ev.step) != null) li.value = ev.step;
      if (name) head.append(make('strong',name));
      if (tool) head.append(make('code',tool));
      if (!name && !tool) head.append(make('strong','—'));
      li.append(head);
      const ids = list(ev.article_ids).map(plain).filter(Boolean);
      const meta = [ids.length ? t('audit.trace.articles',ids.join(', ')) : '',
        tally(ev.result_count) == null ? '' : t('audit.trace.results',ev.result_count)].filter(Boolean).join(' · ');
      if (meta) li.append(make('p',meta,'row-meta'));
      const checks = [matchTag('audit.trace.citation',ev.citation_match),matchTag('audit.trace.guide',ev.related_guide_match)].filter(Boolean);
      if (checks.length) {
        const line = make('p',undefined,'trace-checks');
        line.append(...checks); li.append(line);
      }
      return li;
    }));
    hidden('auditTraceEvents',!events.length); hidden('auditTraceEmpty',Boolean(events.length));
  }
  // A rate is read as a 0–1 share. A value above 1, or one that fits its own counts only as a percentage, is
  // already a percentage. Anything else that is not a usable number prints as unmeasured.
  function auditRate(value, part, rest) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) return t('notMeasured');
    const total = tally(part) != null && tally(rest) != null ? part + rest : 0;
    const percent = value > 1 || (total > 0 && Math.abs(value - part/total) > 0.005 && Math.abs(value/100 - part/total) <= 0.005);
    return (percent ? value : value * 100).toFixed(1) + '%';
  }
  // Two separate blocks: counts over everything screened, and metrics from the independently labelled sample.
  // No ratio is derived from the alert counts, and a missing figure prints as unmeasured rather than as zero.
  function renderAuditSummary() {
    const sum = savedProof('audit_summary');
    hidden('auditSummaryBlock',!sum);
    if (!sum) return;
    const count = value => tally(value) == null ? t('notMeasured') : String(value);
    const stamp = formatTime(sum.computed_at);
    text('auditSummaryAt',stamp ? t('audit.batch.computedAt',stamp) : '');
    $('auditCoverage').replaceChildren(...[['eligible',sum.eligible],['completed',sum.completed],['unresolved',sum.unresolved],
      ['beforeAlerts',sum.before_alerts],['afterAlerts',sum.after_alerts]].map(([key,value]) => factRow(t('audit.batch.'+key),count(value))));
    text('auditSampleSize',t('audit.batch.reviewed',count(sum.reviewed)));
    const metrics = sum.metrics && typeof sum.metrics === 'object' ? sum.metrics : null;
    const table = $('auditMetrics');
    table.replaceChildren();
    hidden('auditMetrics',!metrics); hidden('auditMetricsNone',Boolean(metrics));
    if (!metrics) return;
    const side = key => metrics[key] && typeof metrics[key] === 'object' ? metrics[key] : {};
    const before = side('before'), after = side('after'), head = table.createTHead().insertRow();
    for (const key of ['metric','before','after']) {
      const th = make('th',t('audit.batch.'+key)); th.scope = 'col'; head.append(th);
    }
    const body = table.createTBody();
    const rows = [['fpr',m => auditRate(m.fpr,m.fp,m.tn)],['ffr',m => auditRate(m.flagged_false_rate,m.fp,m.tp)],
      ...['tn','fp','tp','fn'].map(key => [key,m => count(m[key])])];
    for (const [key,cell] of rows) {
      const row = body.insertRow(), th = make('th',t('audit.batch.'+key));
      th.scope = 'row'; row.append(th,make('td',cell(before)),make('td',cell(after)));
    }
  }
  // Delivery audit log. An event reads as sent only when it says sent === true and status 'succeeded'; a dry run
  // and an unavailable channel are worded as nothing sent, and any other combination as not confirmed.
  const channelName = value => auditChannels.includes(value) ? {slack:'Slack',github:'GitHub'}[value] : plain(value);
  const deliveryMode = mode => ['dry_run','live'].includes(mode) ? t('audit.delivery.mode.'+mode) : plain(mode) || '—';
  function deliveryOutcome(ev) {
    const status = plain(ev.status);
    if (ev.sent === true && status === 'succeeded') return {label:t('audit.delivery.status.succeeded'),tone:'ok'};
    if (ev.sent !== true && status === 'dry_run_recorded') return {label:t('audit.delivery.status.dry_run_recorded'),tone:'neutral'};
    if (ev.sent !== true && status === 'unavailable') return {label:t('audit.delivery.status.unavailable'),tone:'warn'};
    return {label:t('audit.delivery.status.unconfirmed',status || '—'),tone:'warn'};
  }
  function deliveryItem(ev) {
    const li = make('li'), head = make('p',undefined,'delivery-head'), facts = make('dl',undefined,'audit-kv');
    const badge = make('span',deliveryMode(ev.mode),'delivery-mode'), outcome = deliveryOutcome(ev);
    const status = make('strong',outcome.label,'delivery-status'), hash = plain(ev.source_hash);
    badge.dataset.mode = ['dry_run','live'].includes(ev.mode) ? ev.mode : 'other';
    status.dataset.tone = outcome.tone;
    head.append(badge,status);
    const version = factRow(t('audit.delivery.fact.source'),
      [plain(ev.source_id),/^[a-f0-9]{16,}$/i.test(hash) ? hash.slice(0,12)+'…' : hash].filter(Boolean).join(' · ') || '—','mono-id');
    if (hash) version.lastChild.title = hash;
    facts.append(factRow(t('audit.delivery.fact.channel'),[channelName(ev.channel),plain(ev.target)].filter(Boolean).join(' · ') || '—'),
      factRow(t('audit.delivery.fact.actor'),plain(ev.actor) || '—'),factRow(t('audit.delivery.fact.at'),formatTime(ev.at) || '—'),
      version,factRow(t('audit.delivery.fact.reason'),plain(ev.reason) || '—'));
    li.append(head,facts);
    return li;
  }
  // The tone draft belongs to one approved reply on one stored source: the review id plus the snapshot id.
  function auditReplyKey() {
    const review = state.audit?.review, reply = state.auditReply;
    return review && review.status === 'applied' && reply && reply.id === review.id ? [review.id,plain(state.audit.snapshot?.id)].join('|') : '';
  }
  // Opening, then the approved reply exactly as it was loaded, then closing. Nothing else goes into the tone draft.
  const auditToneText = made => [made.opening,state.auditReply.text,made.closing].filter(Boolean).join('\n\n');
  function renderAudit() {
    const env=state.audit, snap=env?.snapshot || {}, busy=state.auditBusy;
    const review=env?.review && typeof env.review==='object' ? env.review : null;
    const status=review ? (auditStatuses.includes(review.status) ? review.status : 'unknown') : '';
    const snapState=auditSnapStates.includes(snap.state) ? snap.state : 'unavailable';
    const reviewer=Boolean(env?.can_review), stage=auditStage(review,status);
    const statusLabel=review ? t('audit.status.'+status) : t('audit.noReview');
    text('auditState',!env ? t(state.auditError?'audit.state.offline':'audit.state.loading') :
      review ? statusLabel : t('audit.state.'+snapState)+' · '+statusLabel);
    $('auditState').dataset.tone=!env ? (state.auditError?'warn':'neutral') :
      review ? ({applied:'ok',keep:'neutral',exception:'neutral',unknown:'neutral'})[status] || 'warn' : ({candidate:'warn',aligned:'ok'})[snapState] || 'neutral';
    const reviewId=review ? plain(review.id) : '';
    text('auditId',[plain(snap.id),reviewId && reviewId!==plain(snap.id) ? t('audit.reviewId',reviewId) : ''].filter(Boolean).join(' → ') || '—');
    const role=state.load?.role, roleName=Array.isArray(dictionary[role]) ? t(role) : plain(role);
    text('auditRole',!env ? '' : env.practice ? t(reviewer?'audit.rolePractice':'audit.rolePracticeView') : t(reviewer?'audit.roleReviewer':'audit.roleView',roleName));
    hidden('auditRole',!env);
    text('auditNote',!env && state.auditError ? t('audit.unavailable')+' '+state.auditError : '');
    hidden('auditNote',Boolean(env) || !state.auditError);
    hidden('auditBody',!env);$('auditRefresh').disabled=busy;
    if(!env)return;
    for(const step of $('auditSteps').children){
      const key=step.dataset.step;
      if(key===stage.current)step.setAttribute('aria-current','step');else step.removeAttribute('aria-current');
      step.toggleAttribute('data-done',stage.done.includes(key));step.toggleAttribute('data-skipped',stage.skipped.includes(key));
    }
    text('auditSnapState',t('audit.state.'+snapState));
    $('auditSnapState').dataset.tone=({candidate:'warn',aligned:'ok'})[snapState] || 'neutral';
    text('auditScope',[t('audit.archive'),plain(snap.service),plain(snap.article_id) ? t('audit.article',plain(snap.article_id)) : ''].filter(Boolean).join(' · '));
    const rank=src=>{const at=auditOrder.indexOf(plain(src.lang).toUpperCase());return at<0?auditOrder.length:at;};
    const sources=list(snap.sources).filter(src=>src && typeof src==='object').sort((a,b)=>rank(a)-rank(b));
    $('auditSources').replaceChildren(...(sources.length ? sources.map(src=>auditCard(src,typeof src.has_recommendation==='boolean' ?
      {label:t(src.has_recommendation?'audit.recYes':'audit.recNo'),tone:src.has_recommendation?'ok':'warn'} : null)) : [make('p',t('audit.noSources'),'muted')]));
    const reference=snap.reference && typeof snap.reference==='object' ? snap.reference : null;
    // control_match is the positive control over the three variants: whether all of them prohibit account transfer or sale.
    const control=typeof snap.control_match==='boolean' ? snap.control_match : null;
    text('auditControl',control===null ? '' : t(control?'audit.controlYes':'audit.controlNo'));
    $('auditControl').dataset.tone=control?'ok':'warn';hidden('auditControl',control===null);
    $('auditReference').replaceChildren(reference ? auditCard(reference,null) : make('p',t('audit.noReference'),'muted'));
    const candidate=typeof snap.candidate_text==='string' ? snap.candidate_text.trim() : '';
    text('auditCandidate',candidate);hidden('auditCandidateBlock',!candidate);
    text('auditCandidateTitle',t(status==='applied'?'audit.candidateApplied':['keep','exception'].includes(status)?'audit.candidateKept':'audit.candidate'));
    hidden('auditCandidateNote',status!=='applied');
    text('auditStepTitle',t('audit.stepTitle.'+(stage.current || 'closed')));
    const lineKey=!review ? 'audit.line.'+snapState : status==='pending' ? (reviewer?'':'audit.line.waiting') :
      status==='hold' ? (reviewer?'audit.line.hold':'audit.line.waiting') : status==='revise' ? (reviewer?'audit.line.revise':'audit.line.reviseWait') : 'audit.line.'+status;
    text('auditLine',lineKey?t(lineKey):'');hidden('auditLine',!lineKey);
    const decided=Boolean(review) && status!=='pending';
    // An exception is an intended difference: its reason is shown as the approved reason for leaving the source as it is.
    text('auditReasonLabel',t(status==='exception'?'audit.fact.exceptionReason':'audit.fact.reason'));
    text('auditReasonText',decided?plain(review.reason):'');text('auditActor',decided?plain(review.actor):'');
    for(const id of ['auditReasonText','auditActor'])$(id).parentElement.hidden=!$(id).textContent;
    hidden('auditFacts',!$('auditReasonText').textContent && !$('auditActor').textContent);
    hidden('auditScan',Boolean(review));$('auditScan').disabled=busy;
    const formKey=review ? reviewId+'|'+status : '';
    if($('auditForm').dataset.key!==formKey){$('auditForm').dataset.key=formKey;$('auditForm').reset();}
    hidden('auditForm',!reviewer || !['pending','hold'].includes(status));$('auditDecide').disabled=busy;
    hidden('auditApplyBlock',!reviewer || status!=='revise');$('auditApply').disabled=busy;
    // The draft is whatever api/audit/reply returned for this review id while it is applied; any other state shows the lock.
    const reply=status==='applied' && state.auditReply && state.auditReply.id===review.id ? state.auditReply.text : '';
    hidden('auditReplyBlock',status!=='applied');
    hidden('auditReplyLoad',Boolean(reply));$('auditReplyLoad').disabled=busy;
    hidden('auditReplyBox',!reply);$('auditReply').value=reply;
    // Tone draft: offered only for a loaded approved reply. A draft made for another review or source version is dropped.
    const toneKey=reply ? auditReplyKey() : '';
    if(state.auditTone && state.auditTone.key!==toneKey)state.auditTone=null;
    if($('auditToneBlock').dataset.key!==toneKey){$('auditToneBlock').dataset.key=toneKey;text('auditToneStatus','');}
    const toneReady=Boolean(toneKey) && typeof window.DarkOpsDemo?.getTone==='function', made=toneReady ? state.auditTone : null;
    hidden('auditToneBlock',!toneReady);
    for(const input of document.querySelectorAll('input[name="auditVoice"]')){input.checked=input.value===state.auditVoice;input.disabled=state.auditToneBusy;}
    $('auditToneRun').disabled=state.auditToneBusy;
    hidden('auditToneResult',!made);
    // The source tag is what getTone reported: a fresh Gemini draft, a saved Gemini draft, or the local fallback.
    text('auditToneSource',made?t('audit.tone.source.'+made.source):'');
    $('auditToneSource').dataset.source=made?made.source:'';
    $('auditToneSource').dataset.tone=made ? ({gemini:'ok',gemini_cache:'neutral',local_fallback:'warn'})[made.source] : 'neutral';
    text('auditToneReason',made && made.reason ? t('audit.tone.reason',made.reason) : '');
    text('auditToneOpening',made?made.opening:'');text('auditToneClosing',made?made.closing:'');
    for(const id of ['auditToneOpening','auditToneClosing'])$(id).parentElement.hidden=!$(id).textContent;
    text('auditTonePreviewLabel',made?t('audit.tone.preview',t('audit.tone.voice.'+made.voice)):'');
    $('auditTonePreview').value=made?auditToneText(made):'';
    const faq=status==='applied' ? allowedUrl(reference?.url) : '';
    hidden('auditFaqLink',!faq);
    if(faq)$('auditFaqLink').href=faq;else $('auditFaqLink').removeAttribute('href');
    text('auditLock',status==='applied'?'':t('audit.locked',statusLabel));hidden('auditLock',status==='applied');
    // The log is read-only for everyone. The dry-run and live buttons exist only for a reviewer on an applied review.
    const deliveries=list(env.delivery_events).filter(item=>item && typeof item==='object');
    hidden('auditDeliveryBlock',status!=='applied' && !deliveries.length);
    hidden('auditDeliveryControls',!reviewer || status!=='applied');
    for(const id of ['auditChannel','auditDryRun','auditLiveOpen'])$(id).disabled=busy;
    $('auditDeliveries').replaceChildren(...deliveries.map(deliveryItem));
    hidden('auditDeliveries',!deliveries.length);hidden('auditDeliveryEmpty',Boolean(deliveries.length));
    const history=list(review?.history).filter(item=>item && typeof item==='object');
    $('auditHistory').replaceChildren(...history.map(item=>{
      const key='audit.action.'+plain(item.action), li=make('li');
      li.append(make('strong',Array.isArray(dictionary[key])?t(key):plain(item.action)),
        make('span',[plain(item.actor),formatTime(item.at)].filter(Boolean).join(' · '),'row-meta'));
      return li;
    }));
    hidden('auditHistoryBlock',!history.length);
    renderAuditTrace();renderAuditSummary();
  }
  // Stale-source re-verification: the reverify body of a 409 audit_snapshot_changed. Read-only. It prints the earlier
  // decision and the changed excerpts exactly as sent; a code without a label here is printed as sent.
  let reverifyOpener;
  function renderReverify() {
    const info=state.reverify;
    if(!info)return;
    const previous=info.previous && typeof info.previous==='object' ? info.previous : {};
    const label=(codes,prefix,value)=>codes.includes(plain(value)) ? t(prefix+plain(value)) : plain(value);
    const reason=typeof previous.reason==='string' ? previous.reason.trim() : '';
    const facts=[['reverifyDecision',label(auditStatuses,'audit.status.',previous.status)],
      ['reverifyReason',reason || t('reverify.noReason')],['reverifyPrevId',plain(previous.id)],
      ['reverifyCurrent',[label(auditSnapStates,'audit.state.',info.current_state),plain(info.current_id)].filter(Boolean).join(' · ')]];
    for(const [id,value] of facts){text(id,value);$(id).parentElement.hidden=!value;}
    const changes=list(info.changes).filter(change=>change && typeof change==='object' &&
      typeof change.unified_diff==='string' && change.unified_diff.trim());
    $('reverifyChanges').replaceChildren(...changes.map(change=>{
      const item=make('div',undefined,'reverify-change'), scope=plain(change.scope);
      const diff=make('pre',change.unified_diff.replace(/\s+$/,''),'reverify-diff');
      // A scope that is a language code marks the excerpt's language, as the source quotes do.
      if(/^[a-z]{2}(?:-[a-z]{2,4})?$/i.test(scope))diff.lang=scope.toLowerCase();
      item.append(make('h4',t('reverify.scope',scope || '—')),diff);
      return item;
    }));
    hidden('reverifyChanges',!changes.length);hidden('reverifyLegend',!changes.length);
    // Two separate facts: the earlier excerpts were not kept, and nothing is available to show as changed.
    // Neither one means the source is unchanged, so the notes say the source still has to be checked.
    hidden('reverifyBefore',info.before_available!==false);hidden('reverifyEmpty',Boolean(changes.length));
  }
  function openReverify(info, opener) {
    const dialog=$('reverifyDialog');
    state.reverify=info;renderReverify();
    if(dialog.open)return;
    reverifyOpener=opener;dialog.returnValue='';
    dialog.showModal();dialog.querySelector('.drawer-scroll').scrollTop=0;$('reverifyTitle').focus();
  }
  // Escape and the close button only give focus back. The reload button alone asks for the latest audit, through
  // the same GET as the refresh button: nothing is decided, approved or applied from this dialog.
  function reverifyClosed() {
    const reload=$('reverifyDialog').returnValue==='reload', opener=reverifyOpener;
    state.reverify=null;reverifyOpener=null;
    if(reload){loadAudit(true).then(()=>$('auditStepTitle').focus({preventScroll:true}));return;}
    if(opener?.isConnected && !opener.disabled && opener.getClientRects().length)opener.focus();
    else $('auditStepTitle').focus({preventScroll:true});
  }
  // Every audit endpoint except reply answers with the same envelope, so each call replaces the whole view.
  // done is the feedback after success: a string, or a function of the new envelope.
  async function auditCall(path, body, done, focus) {
    if(state.auditBusy || !rolePermits('audit'))return false;
    const opener=document.activeElement;
    state.auditBusy=true;if(!state.audit)state.auditError='';
    text('auditFeedback',state.audit?t('working'):'');renderAudit();
    let ok=false, stale=null;
    try{
      const env=await request(path,body);
      if(!env || typeof env!=='object' || !env.snapshot || typeof env.snapshot!=='object')throw new Error(t('failed'));
      state.audit=env;state.auditError='';ok=true;
      text('auditFeedback',typeof done==='function' ? done(env) : done || '');
    }catch(e){
      stale=e.reverify && typeof e.reverify==='object' ? e.reverify : null;
      const message=stale ? t('reverify.feedback') : e.message;
      if(state.audit)text('auditFeedback',message);else state.auditError=message;
    }finally{state.auditBusy=false;renderAudit();}
    // The dialog opens after the pane is interactive again, so closing it can hand focus back to the control that was used.
    if(stale)openReverify(stale,opener);
    if(ok && focus)$('auditStepTitle').focus({preventScroll:true});
    return ok;
  }
  const loadAudit = manual => auditCall('api/audit',undefined,manual?t('refreshed'):'');
  async function decideAudit(ev) {
    ev.preventDefault();
    const review=state.audit?.review;
    if(!review || !state.audit.can_review)return;
    const choice=document.querySelector('input[name="auditDecision"]:checked')?.value;
    if(!['keep','exception','revise','hold'].includes(choice)){text('auditFeedback',t('audit.needChoice'));$('auditRevise').focus();return;}
    // The server requires a trimmed reason of at most 800 characters on every decision.
    const reason=$('auditReason').value.trim();
    if(!reason){text('auditFeedback',t('audit.needReason'));$('auditReason').focus();return;}
    if(reason.length>800){text('auditFeedback',t('audit.reasonTooLong'));$('auditReason').focus();return;}
    await auditCall('api/audit/decision',{id:review.id,decision:choice,reason},t('saved'),true);
  }
  async function loadAuditReply() {
    const review=state.audit?.review;
    if(!review || review.status!=='applied' || state.auditBusy || !rolePermits('audit'))return;
    // A tone draft is tied to the reply text it was made for, so it goes whenever the reply is fetched again.
    state.auditBusy=true;state.auditTone=null;text('auditFeedback',t('working'));text('auditToneStatus','');renderAudit();
    let refusal='';
    try{
      const out=await request('api/audit/reply',{id:review.id});
      if(typeof out?.text!=='string' || !out.text.trim())throw new Error(t('changed'));
      state.auditReply={id:review.id,text:out.text};text('auditFeedback','');
    }catch(e){state.auditReply=null;refusal=e.message;}
    finally{state.auditBusy=false;renderAudit();}
    // A refused draft means the record moved on: reload what the server holds now and keep the refusal on screen.
    if(refusal)await auditCall('api/audit',undefined,refusal);
    else $('auditReply').focus({preventScroll:true});
  }
  async function copyAuditText(field, value, statusId) {
    if(!value)return;
    try{await navigator.clipboard.writeText(value);text(statusId,t('copied'));}
    catch{field.focus();field.select();let ok=false;try{ok=document.execCommand('copy');}catch{}text(statusId,t(ok?'copied':'copyManual'));}
  }
  function copyAuditReply() {
    return copyAuditText($('auditReply'),$('auditReply').value,'auditFeedback');
  }
  // The copy is rebuilt from the approved reply held in state and the draft's own opening and closing, and only
  // while that reply is still the approved one on screen. Copying puts text on the clipboard; it sends nothing.
  function copyAuditTone() {
    const made=state.auditTone, field=$('auditTonePreview');
    if(!made || made.key!==auditReplyKey())return;
    field.value=auditToneText(made);
    return copyAuditText(field,auditToneText(made),'auditToneStatus');
  }
  // Runs only from the tone button. getTone takes the selected speaker and nothing else: no typed prompt, no key.
  async function makeAuditTone() {
    const key=auditReplyKey(), voice=state.auditVoice;
    if(!key || state.auditToneBusy || !auditVoices.includes(voice) || typeof window.DarkOpsDemo?.getTone!=='function')return;
    state.auditToneBusy=true;state.auditTone=null;text('auditToneStatus',t('working'));renderAudit();
    let made=null;
    try{
      const out=await window.DarkOpsDemo.getTone(voice);
      // A draft is used only when it is for the speaker asked for, names a known source and has an opening or a closing.
      if(out && typeof out==='object' && out.voice===voice && auditToneSources.includes(out.source) &&
        typeof out.opening==='string' && typeof out.closing==='string' && (out.opening.trim() || out.closing.trim()))
        made={key,voice,opening:out.opening.trim(),closing:out.closing.trim(),source:out.source,reason:plain(out.reason)};
    }catch{}
    state.auditToneBusy=false;
    // A draft that comes back after the review or the source moved on is dropped.
    const current=key===auditReplyKey() && voice===state.auditVoice;
    if(current){state.auditTone=made;text('auditToneStatus',made?'':t('audit.tone.failed'));}
    renderAudit();
    if(!current)return;
    const target=$(made?'auditTonePreview':'auditToneRun');
    if(target.getClientRects().length)target.focus({preventScroll:true});
  }
  // Delivery test. A dry run is recorded straight from its button; a live send is asked for only by the confirm
  // button of the delivery dialog. The message shown afterwards is the delivery_event the server returned.
  async function dispatchAudit(mode, channel, ask) {
    const env=state.audit, review=env?.review, opener=$(mode==='live'?'auditLiveOpen':'auditDryRun');
    if(!review || review.status!=='applied' || !env.can_review || !auditChannels.includes(channel))return;
    // A live send confirmed for one review and source version is not carried over to another.
    if(ask && (ask.id!==plain(review.id) || ask.version!==plain(env.snapshot?.id))){text('auditFeedback',t('changed'));return;}
    await auditCall('api/audit/dispatch',{id:review.id,mode,channel},done=>{
      const item=done.delivery_event && typeof done.delivery_event==='object' ? done.delivery_event : null;
      return item ? t('audit.delivery.done',deliveryMode(item.mode),deliveryOutcome(item).label) : t('audit.delivery.noEvent');
    });
    if(opener.isConnected && !opener.disabled && opener.getClientRects().length)opener.focus({preventScroll:true});
  }
  function renderDeliveryAsk() {
    const ask=state.deliveryAsk;
    if(!ask)return;
    text('deliveryChannel',channelName(ask.channel));
    text('deliverySource',[ask.service,ask.article ? t('audit.article',ask.article) : ''].filter(Boolean).join(' · ') || '—');
    text('deliveryVersion',ask.version || '—');text('deliveryReview',ask.id);
  }
  function openDeliveryAsk() {
    const env=state.audit, review=env?.review, channel=$('auditChannel').value, dialog=$('deliveryDialog');
    if(!review || review.status!=='applied' || !env.can_review || state.auditBusy || !auditChannels.includes(channel) || dialog.open)return;
    const snap=env.snapshot || {};
    state.deliveryAsk={id:plain(review.id),channel,version:plain(snap.id),service:plain(snap.service),article:plain(snap.article_id)};
    renderDeliveryAsk();dialog.returnValue='';
    // Focus starts on the title, not on a button, so Enter right after opening confirms nothing.
    dialog.showModal();$('deliveryTitle').focus();
  }
  // Escape, the close button and cancel send nothing and give focus back to the button that opened the dialog.
  function deliveryAskClosed() {
    const ask=state.deliveryAsk, send=$('deliveryDialog').returnValue==='send';
    state.deliveryAsk=null;
    if(send && ask)dispatchAudit('live',ask.channel,ask);
    else if($('auditLiveOpen').getClientRects().length)$('auditLiveOpen').focus({preventScroll:true});
  }
  function renderLive(){
    const live=state.live;
    const count=live?.sample_count;
    if (state.load?.role==='observer') text('metricReview',live?.event_count??'—');
    text('sampleNumber',count==null?'n=—':'n='+count);
    text('navEng',t('liveEval')+(count==null?'':' · n='+count));
    text('sampleComposition',live?t('sampleParts',live.base_count,live.added_count):'');
    text('runEval',count==null?t('eng.runEval'):t('sampleRun',count));
    $('runEval').disabled=!can('eval') || !live || state.evalBusy;
    text('runHint',t(can('eval')?'sampleRunHint':'sampleRole'));
    hidden('shareView',!state.demo||observer()||!can('eval')||!location.pathname.startsWith('/final/')||
      !['http:','https:'].includes(location.protocol)||typeof window.DarkOpsDemo?.share!=='function');
    const last=live?.last_run;
    text('sampleRunState',last?.created_at?t('sampleLast',last.passed,last.total,formatTime(last.created_at)):t('notRun'));
    const events=list(live?.events);
    $('sampleEvents').replaceChildren(...(events.length ? events.map(e=>{
      const li=make('li');li.append(make('strong','n='+e.sample_no+' · '+t(e.event)),make('span',[e.service,e.lang,formatTime(e.created_at)].filter(Boolean).join(' · '),'row-meta'));
      return li;
    }) : [make('li',t('sampleNone'),'row-meta')]));
  }
  async function shareEval(){
    const button=$('shareEval'), field=$('shareUrl');
    if(button.disabled || $('shareView').hidden)return;
    button.disabled=true;text('shareStatus',t('working'));hidden('shareUrl',true);
    try{
      const value=await window.DarkOpsDemo.share();
      const address=new URL(value,location.href);
      if(address.origin!==location.origin || !address.hash.startsWith('#watch='))throw new Error(t('failed'));
      field.value=address.href;
      try{await navigator.clipboard.writeText(field.value);text('shareStatus',t('shareCopied'));}
      catch{hidden('shareUrl',false);field.focus();field.select();text('shareStatus',t('shareManual'));}
    }catch(e){text('shareStatus',t('failed'));}
    finally{button.disabled=false;}
  }
  async function syncLive(){
    if(!state.online)return;
    const seq=++state.liveRequest;
    try{
      const live=await request('api/evals/live');
      if(seq!==state.liveRequest)return;
      const changed=!state.live || JSON.stringify(live)!==JSON.stringify(state.live);
      state.live=live;
      if(changed)renderLive();
    }catch(e){if(seq===state.liveRequest && state.pane==='eng')text('sampleRunState',e.message);}
  }
  function renderStress(){
    const profiles=list(state.stress?.profiles);
    const presets=state.stress?.presets;
    text('presetChecks',presets?t('presetChecks',presets.passed,presets.total):'');
    $('stressRows').replaceChildren(...profiles.map(p=>{
      const row=make('div',undefined,'stress-result');
      row.append(make('span',t('stressRow',p.isolated_count)),make('strong',p.rate+'%'),
        make('span',p.retained+' / '+p.total,'row-meta'));
      return row;
    }));
  }
  function renderEvaluation() {
    const e=state.evaluation;
    const golden=e?.golden || {}, k=e?.kpi || {};
    text('evalStats',golden.total?t('gold',golden.passed,golden.total):t('notRun'));
    text('actionStats',t('evalCount',k.total ?? 0)+' · '+t('rate',k.auto_pass_rate==null?'—':k.auto_pass_rate+'%',k.trap_silence_rate==null?'—':k.trap_silence_rate+'%'));
    const box=$('evalList');box.replaceChildren();
    hidden('actionDetail',!can('eval'));hidden('webhookDetail',!can('eval'));$('evalTitle').parentElement.parentElement.hidden=!can('eval');
    if(list(golden.items).length)box.append(make('h3',t('checks')));
    for(const row of list(golden.items)){
      const actual=row.ai_decision ?? row.actual ?? row.decision;
      const expected=row.expected_decision ?? row.expected;
      const match=row.passed ?? row.match ?? actual===expected;
      appendRecord(box,[t(match?'pass':'fail'),row.title||row.case_id||row.id||''].filter(Boolean).join(' · '),
        [row.service,row.lang,expected?t('expected')+' '+t(expected):'',actual?t('actual')+' '+t(actual):''].filter(Boolean).join(' · '));
    }
    if(list(e?.evals).length)box.append(make('h3',t('opActions')));
    for(const row of list(e?.evals))appendRecord(box,[row.review_id || '',t(row.human_verdict),formatTime(row.created_at)].filter(Boolean).join(' · '),row.notes || row.title || '');
    if(!box.children.length)box.append(make('p',t('empty'),'muted'));
    // Owner routing is shown only with rows the backend sent to a full-view evaluator. Otherwise the heading goes too.
    const dri=$('driList'), scope=state.load?.stats?.catalogue?.scope;dri.replaceChildren();
    const driRows=can('eval') && !observer() && (scope==null || scope==='full') ?
      list(state.load?.dri_routing).filter(r=>r && typeof r==='object' && localizedOwner(r)) : [];
    hidden('driBlock',!driRows.length);
    for(const r of driRows){
      const hours=String(r.sla || '').match(/\d+/)?.[0];
      appendRecord(dri,localizedOwner(r),[r.code,r.channel,hours?t('demoDeadline',hours+' h'):''].filter(Boolean).join(' · '));
    }
    renderLive();renderStress();
  }
  async function loadEval(run) {
    if(!state.online || (run&&!can('eval')) || state.evalBusy)return;
    state.evalBusy=true;renderLive();
    try{
      if(can('eval')){state.evaluation=await request(run?'api/evals/run':'api/evals',run?{}:undefined);state.live=state.evaluation.live || state.live;}
      await syncLive();
      if(!state.stress)state.stress=await request('api/evals/stress');
      renderChrome();renderEvaluation();
    }catch(e){text('sampleRunState',e.message);}
    finally{state.evalBusy=false;$('runEval').disabled=!can('eval') || !state.live;}
  }
  function languageChanged() {
    ui=$('uiLang').value;try{localStorage.setItem('darkops-ui',ui);}catch{}
    text('copyStatus','');text('reviewFeedback','');text('drawerFeedback','');text('notice','');text('auditFeedback','');text('auditToneStatus','');
    renderChrome();renderResult();renderQueue();renderCase();renderDrawer();renderEvaluation();renderDiff();renderAudit();renderReverify();renderDeliveryAsk();
    renderSources($('docs'),state.docs,'noResults');text('searchStatus',t('showing',state.docs.length));
  }
  function bind() {
    $('contextOptions').open=window.matchMedia('(min-width: 64rem)').matches;
    $('uiLang').addEventListener('change',languageChanged);
    for(const [key,nav] of panes)$(nav).addEventListener('click',()=>{showPane(key,true);if(key==='audit')loadAudit();if(key==='ops')loadQueue();if(key==='eng')loadEval(false);});
    $('auditRefresh').addEventListener('click',()=>loadAudit(true));
    $('auditScan').addEventListener('click',()=>auditCall('api/audit/scan',{},env=>t(env.review?'audit.scanMade':'audit.scanNone'),true));
    $('auditForm').addEventListener('submit',decideAudit);
    $('auditApply').addEventListener('click',()=>{
      const review=state.audit?.review;
      if(review && state.audit.can_review)auditCall('api/audit/apply',{id:review.id},t('audit.appliedOk'),true);
    });
    $('auditReplyLoad').addEventListener('click',loadAuditReply);$('auditReplyCopy').addEventListener('click',copyAuditReply);
    $('auditToneRun').addEventListener('click',makeAuditTone);$('auditToneCopy').addEventListener('click',copyAuditTone);
    for(const input of document.querySelectorAll('input[name="auditVoice"]'))input.addEventListener('change',()=>{
      if(!auditVoices.includes(input.value))return;
      // A draft made for another speaker is dropped, so the preview always belongs to the speaker shown as selected.
      state.auditVoice=input.value;state.auditTone=null;text('auditToneStatus','');renderAudit();
    });
    $('auditDryRun').addEventListener('click',()=>dispatchAudit('dry_run',$('auditChannel').value));
    $('auditLiveOpen').addEventListener('click',openDeliveryAsk);
    for(const id of ['deliveryClose','deliveryCancel'])$(id).addEventListener('click',()=>$('deliveryDialog').close());
    $('deliveryConfirm').addEventListener('click',()=>$('deliveryDialog').close('send'));
    $('deliveryDialog').addEventListener('close',deliveryAskClosed);
    $('reverifyClose').addEventListener('click',()=>$('reverifyDialog').close());
    $('reverifyReload').addEventListener('click',()=>$('reverifyDialog').close('reload'));
    $('reverifyDialog').addEventListener('close',reverifyClosed);
    $('preset').addEventListener('change',()=>{
      const preset=list(state.load?.scenarios).find(s=>String(s.id)===$('preset').value);
      if(!preset)return;
      $('caseText').value=preset.text||'';$('uid').value=preset.uid||'';$('service').value=preset.service||'';$('locale').value=preset.lang||'KO';
      $('inputType').value=preset.type||'ticket';invalidate();
    });
    for(const id of ['caseText','uid','service','locale','inputType'])$(id).addEventListener('input',invalidate);
    $('caseForm').addEventListener('submit',analyze);
    $('reply').addEventListener('input',()=>{state.edits=$('reply').value;$('copy').disabled=!state.edits.trim() || state.result?.copy_kind!=='draft';});
    $('copy').addEventListener('click',copyResult);$('refresh').addEventListener('click',refreshResult);
    for(const prefix of ['handoff','reviewHandoff'])$(prefix+'Copy').addEventListener('click',()=>copyHandoff(prefix));
    for(const button of document.querySelectorAll('[data-tone-choice]'))button.addEventListener('click',()=>chooseTone(button.dataset.toneChoice));
    for(const id of ['compareBanner','compareReview'])$(id).addEventListener('click',e=>openDiff(e.currentTarget));
    $('diffClose').addEventListener('click',()=>$('diffDrawer').close());
    $('diffDrawer').addEventListener('close',()=>{state.diffVersion++;state.diff=null;diffOpener?.focus();});
    $('diffTarget').addEventListener('change',loadDiff);
    $('locTicket').addEventListener('click',()=>{
      const open=$('locSummary').hidden;
      hidden('locSummary',!open);$('locTicket').setAttribute('aria-expanded',String(open));
      if(open)$('locSummary').scrollIntoView({block:'nearest'});
    });
    for(const [id,fmt] of [['formatSlack','slack'],['formatJira','jira']])$(id).addEventListener('click',()=>{state.diffFormat=fmt;text('locFeedback','');renderDiff();});
    $('copyLoc').addEventListener('click',copyLoc);
    $('shareEval').addEventListener('click',shareEval);
    $('abstain').addEventListener('click',()=>logAction('ABSTAINED'));
    $('rejectEval').addEventListener('click',()=>logAction('REJECTED_FALSE_POSITIVE'));
    $('queueRefresh').addEventListener('click',loadQueue);$('reviewForm').addEventListener('submit',ev=>ev.preventDefault());
    $('makeMemo').addEventListener('click',draftMemo);
    $('approve').addEventListener('click',e=>{e.preventDefault();decide('approve_interim');});
    $('reject').addEventListener('click',e=>{e.preventDefault();decide('reject');});
    $('searchForm').addEventListener('submit',search);
    for(const id of ['kbService','kbLocale','docType','staleOnly','driftOnly'])$(id).addEventListener('change',()=>search());
    $('drawerClose').addEventListener('click',()=>$('drawer').close());
    $('drawer').addEventListener('close',()=>{state.drawerVersion++;state.drawer=null;state.drawerRef=null;state.drawerLocal=false;drawerOpener?.focus();});
    $('drawer').addEventListener('click',e=>{if(e.target===$('drawer')){const r=$('drawer').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('drawer').close();}});
    $('quarantine').addEventListener('click',quarantine);$('runEval').addEventListener('click',()=>loadEval(true));
  }
  // Public practice deep links (?case=<name>). Each replays one synthetic preset inside this browser.
  // Every preset has its own sessionStorage key, and a stored record is reused only while it is still pending
  // and carries that preset's own text, so a reload keeps the same ID and one link cannot restore another's record.
  const practiceEntries = new Map([
    ['rights',{preset:'sc_edge4_unknown_ip',key:'darkops-rights-practice-entry',risk:'IP_LICENSE'}],
    ['minor',{preset:'sc_edge1_minor',key:'darkops-minor-practice-entry'}],
    ['transfer',{preset:'sc_edge3_vip',key:'darkops-transfer-practice-entry'}]
  ]);
  async function boot() {
    const standalone=location.protocol==='file:' || location.pathname.startsWith('/final/');
    state.demo=Boolean(standalone&&window.DarkOpsDemo?.request);
    if(!standalone || state.demo){
      try {const d=await request('api/load');if(!d.role||!d.capabilities)throw new Error();state.online=true;state.load=d;state.live=d.live || null;}
      catch{state.online=false;state.demo=false;}
    }
    // Practice deep links run only in the browser demo for a user who may analyse. A live server or an
    // observer view ignores ?case=, and arriving through one never approves, copies or sends anything.
    const entryName=state.demo && !observer() && can('analyze') ? new URL(location.href).searchParams.get('case') : null;
    const entry=practiceEntries.get(entryName);
    // The audit desk opens first. A practice deep link or a shared watch view keeps its earlier entry pane.
    state.pane=state.online && !observer() && !entry ? 'audit' : state.load?.role==='ops'?'ops':state.load?.role==='hq'?'eng':'cs';
    bind();renderChrome();renderResult();renderCase();renderAudit();
    if(state.pane==='audit')loadAudit();
    if(entry){
      $('preset').value=entry.preset;
      if($('preset').value){
        $('preset').dispatchEvent(new Event('change'));
        const receiptKey=entry.key;
        let restored=false;
        try {
          const previous=sessionStorage.getItem(receiptKey);
          if(previous && /^[a-f0-9]{24}$/.test(previous)) {
            const report=await request('api/cases/'+safeId(previous));
            if(report.workflow_state==='pending' && (!entry.risk || report.risk_code===entry.risk) && report.case_text===$('caseText').value) {
              acceptResult(report);restored=true;
            }
          }
        } catch { /* This browser may have started a new exercise. */ }
        if(!restored){
          await analyze({preventDefault(){}});
          if(state.result?.review_id)try{sessionStorage.setItem(receiptKey,state.result.review_id);}catch{}
        }
        if(entryName==='rights'){
          const panel=$('csRights').querySelector('details');
          if(panel){panel.open=true;panel.scrollIntoView({block:'start'});}
        } else if(state.result){
          // Decision line first, then the evidence block is brought into view and takes focus.
          const target=$('evidenceBlock');
          $('result').scrollIntoView({block:'start'});
          target.focus({preventScroll:true});target.scrollIntoView({block:'nearest'});
        }
      }
    }
    if(!observer())await search();
    if(state.pane==='ops')await loadQueue();
    if(state.pane==='eng')await loadEval(false);
    if(state.online){
      await syncLive();
      setInterval(()=>{if(document.visibilityState==='visible')syncLive();},1400);
      window.addEventListener('focus',syncLive); window.addEventListener('storage',syncLive);
      document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')syncLive();});
    }
  }
  boot();
})();
