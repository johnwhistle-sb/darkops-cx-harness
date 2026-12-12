'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const dictionary = window.DESK_TEXT;
  const languages = ['ko','ja','en'];
  const watchRequested = location.pathname.startsWith('/final/') && location.hash.startsWith('#watch=');
  const rawIndex = window.ENSAPIA_PUBLIC_INDEX || {docs: []};
  let ui = 'ko';
  try { ui = languages.includes(localStorage.getItem('darkops-ui')) ? localStorage.getItem('darkops-ui') : 'ko'; } catch {}
  const state = {online:false, demo:false, load:null, pane:'inbox', result:null, selected:null, cases:[],
    evaluation:null, live:null, stress:null, liveRequest:0, evalBusy:false, diff:null, diffVersion:0, diffFormat:'slack',
    // docsQuery: the library query behind the listed results; drawerTerm: the one term outlined in the open document.
    docs:[], docsQuery:'', drawerTerm:'', drawer:null, siblings:[], version:0, searchVersion:0, drawerVersion:0, panelVersion:0, edits:'', replyTone:'standard',
    audit:null, auditError:'', auditBusy:false, auditReply:null, reverify:null,
    // Open source cards and source-detail disclosures of one audited source version: {key, open:Map}.
    auditFold:null,
    // Language reader views: {entries,left,right,open,info}, tied to one audited source version or one drawer opening.
    // drawerMode is 'single' or 'compare' and changes only by the drawer's own toggle or a new opening.
    auditReader:null, drawerReader:null, drawerMode:'single', drawerLoading:0,
    auditVoice:'cx', auditTone:null, auditToneBusy:false, deliveryAsk:null,
    // Unsaved basis preview: {key,token,basis,status,plan|error}. key = review id | source id | basis; previewSeq orders requests.
    auditPreview:null, previewSeq:0,
    // Workbench: the server's ordered projection, the open item, the narrow-screen view and per-item reason drafts.
    wb:null, wbError:'', wbVersion:0, filter:'all', current:null, view:'queue', reasons:new Map(), reasonCarry:null,
    // Queue search text, typed in this browser only. It narrows the listed rows together with the state filter.
    query:'',
    receiptShown:null, receiptBusy:false, decideBusy:false, intake:null, intakeVersion:0, viewAs:'',
    // Centre view of an open case: 'reply' (inquiry and customer draft) or 'internal' (internal note and memo). UI only.
    caseView:'reply',
    // Unsent draft edits per case, kept only while the draft they were made on is still the server's draft.
    drafts:new Map(), policy:null, policyError:'', policyVersion:0};
  const services = ['HelloKittySweetDays','LivlyIsland','Pokecolo','PokecoloTwin','ENSAPIA'];
  const locales = ['KO','JA','EN','ZH-TW','ES'];
  const safeId = id => encodeURIComponent(String(id));
  function t(key, ...vars) {
    const row = dictionary[key];
    if (!row) return key || '';
    return (row[languages.indexOf(ui)] ?? row[0]).replace(/\{(\d+)\}/g, (_, n) => String(vars[Number(n)] ?? ''));
  }
  const text = (id, str) => { $(id).textContent = str ?? ''; };
  // A live region is written only when its words change, so a re-render does not announce the same line again.
  const setLive = (id, str) => { if ($(id).textContent !== (str ?? '')) $(id).textContent = str ?? ''; };
  const hidden = (id, yes) => { $(id).hidden = Boolean(yes); };
  const list = val => Array.isArray(val) ? val : [];
  // The practice view switch only removes capabilities from this browser view. It is never sent to a server,
  // and a server session always shows the role the server reported.
  const viewMasks = {bpo:['analyze'], ops:['analyze','approve'], hq:['analyze','eval']};
  const caps = () => {
    if (!state.online) return {};
    const base = state.load?.capabilities || {}, mask = state.demo ? viewMasks[state.viewAs] : null;
    return mask ? Object.fromEntries(Object.entries(base).map(([key,value]) => [key, Boolean(value) && mask.includes(key)])) : base;
  };
  const can = key => (!watchRequested || key==='observe') && Boolean(caps()[key]);
  const observer = () => watchRequested || (state.demo && (state.load?.role==='observer' || (can('observe')&&!can('approve')&&!can('analyze'))));
  const auditReviewer = env => Boolean(env?.can_review) && !observer() && !(state.demo && state.viewAs==='bpo');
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
  // Short facts in one line. Each is its own span and CSS draws the gap between them, so only a word-separating space is
  // written into the text. listText joins the same facts where only plain text fits (labels, options, copied text).
  const partSpans = values => values.filter(value => value !== '' && value != null && value !== false).map(value => make('span',String(value)));
  function partsLine(tag, values, cls) {
    const el = make(tag,undefined,cls ? cls+' parts' : 'parts');
    el.append(...partSpans(values).flatMap((span,at)=>at ? [document.createTextNode(' '),span] : [span]));
    return el;
  }
  function fillParts(id, values) {
    const el = $(id), spans = partSpans(values);
    el.classList.add('parts'); el.replaceChildren(...spans.flatMap((span,at)=>at ? [document.createTextNode(' '),span] : [span]));
    return spans.length;
  }
  const listText = values => values.filter(Boolean).join(', ');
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
  // Old SQLite rows are stored in local KST, newer rows include an explicit offset.
  function parseTime(value) {
    const v = String(value ?? '').replace(' ','T');
    return new Date(/(?:Z|[+-]\d\d:\d\d)$/.test(v) ? v : v + '+09:00');
  }
  function formatTime(value) {
    if (!value) return '';
    const date = parseTime(value);
    return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat(
      {ko:'ko-KR',ja:'ja-JP',en:'en-GB'}[ui],{timeZone:'Asia/Seoul',dateStyle:'short',timeStyle:'short',hourCycle:'h23'}
    ).format(date) + ' UTC+9';
  }
  // Three tabs. The inbox and intake need a connected session; the library also works offline and is the only
  // tab of a shared read-only view.
  const panes = [['inbox','navInbox'],['intake','navIntake'],['library','navLibrary']];
  const reviewerView = () => state.demo ? state.viewAs==='ops' : state.load?.role==='ops';
  function rolePermits(pane) {
    if (pane === 'library') return true;
    if (!state.online || observer()) return false;
    if (pane === 'inbox') return true;
    if (pane === 'intake') return can('analyze') && !reviewerView();
    return false;
  }
  function showPane(pane, focus=false) {
    state.pane = rolePermits(pane) ? pane : panes.map(([key]) => key).find(rolePermits);
    for (const [key,nav] of panes) {
      const active = state.pane === key;
      hidden(nav,!rolePermits(key));
      if(active)$(nav).setAttribute('aria-current','page');else $(nav).removeAttribute('aria-current');
      $(nav).classList.toggle('active',active);
      hidden(key+'Panel',!active);
    }
    document.querySelector('.worknav').hidden=!state.online || observer();
    document.body.dataset.pane=state.pane;
    hidden('kbPanel',observer());
    hidden('engPanel',!state.online);
    if (observer()) $('evalBlock').open = true;
    // Separator values are measured, so they are read again once the inbox is laid out.
    if (state.pane === 'inbox') requestAnimationFrame(fitPanes);
    if (focus) $(({inbox:'queueTitle',intake:'caseText',library:'libraryTitle'})[state.pane]).focus();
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
    text('mode',t(observer()?'sharedView':state.demo?'demoMode':state.online?'live':'offline'));
    fillParts('sessionRole',observer()?[t('sharedView')]:state.demo?[t('practiceRole'),state.viewAs?t('view.'+state.viewAs):'']:
      [state.online?t(state.load.role):t('catalogue')]);
    $('mode').dataset.tone=state.online?'ok':'warn';
    hidden('viewAsItem',!state.demo || observer());
    $('viewAs').value=state.viewAs;
    // The folded help states what this runtime actually keeps and sends; a read-only or offline view has nothing to save.
    hidden('sessionHelp',!state.online || observer());
    text('sessionHelpSave',t(state.demo?'session.help.saveDemo':'session.help.saveServer'));
    hidden('sessionHelpView',!state.demo);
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
        else if (c.visible!=null) {
          notes.push(t('cat.visibleOnly',who,c.visible));
          if (excluded) notes.push(t('cat.excluded',excluded,c.exSop,c.exTpl));
        }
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
  // Tenant, service, language and article ID of a document, as separate parts.
  function identity(d) {
    return [d.tenant || '',d.service,d.lang || d.locale,d.article_id].filter(Boolean);
  }
  function sourceRow(d) {
    const button = make('button',undefined,'doc-row'); button.type='button';
    const title=d.doc_type==='offline_template' ? String(d.title||'').replace(/^\[오프라인 템플릿\]\s*|\(LLM 장애 대비\)/gi,'').trim() : d.title;
    button.append(make('span',title || d.article_id || String(d.id),'row-title'),
      partsLine('span',[...identity(d),t(d.doc_type || 'faq'), d.is_stale?t('stale'):'',d.has_body===false?t('metaOnly'):''],'row-meta'));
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
      plain(ref.article_id)].filter(Boolean);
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
    const meta = [...refIdentity(ref),typeof ref.doc_type === 'string' && Array.isArray(dictionary[ref.doc_type]) ? t(ref.doc_type) : ''].filter(Boolean);
    if (meta.length) card.append(partsLine('p',meta,'row-meta'));
    if (snip) {
      const quote = make('blockquote',snip,'source-quote');
      if (lang) quote.lang = lang.toLowerCase();
      card.append(quote);
    } else card.append(make('p',t('ref.noSnip'),'hint'));
    card.append(refScopeList(ref));
    const actions = make('div',undefined,'ref-actions'), open = make('button',t('ref.open'),'subtle');
    open.type = 'button'; open.setAttribute('aria-haspopup','dialog'); open.setAttribute('aria-label',t('ref.open')+': '+title);
    open.addEventListener('click',() => openDoc(refDoc(ref),open,ref));
    actions.append(open);
    const href = allowedUrl(ref.url);
    if (href) {
      const link = make('a',t('drawer.link'),'doc-link');
      link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.setAttribute('aria-label',t('drawer.link')+': '+title);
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
  // An audit row uses its translated title key; any other title passes the same label checks as a case and,
  // when nothing safe is left, reads as a document audit rather than a case topic.
  function itemTitle(item) {
    if (item?.kind !== 'audit') return caseTitle(item);
    if (['wb.auditTitle','audit.title'].includes(item.title_key)) return t('wb.auditTitle');
    const label = caseTitle({...item, risk_code:null});
    return label === t('queue.topic.generic') ? t('wb.kind.audit') : label;
  }
  function localizedOwner(row) {
    const code = row?.owner?.code || row?.owner_code || row?.risk_code || row?.code;
    const key = ({MINOR_DISPUTE:'ownerLaw',REGIONAL_LAW:'ownerLaw',IP_LICENSE:'ownerIp',UNCONFIRMED_POLICY:'ownerLoc',VIP_ESCALATION:'ownerCx',SENIOR_CX:'ownerCx',CX_REVIEW:'ownerGeneral',EVIDENCE_MISSING:'ownerGeneral',ACCOUNT_REVIEW:'ownerGeneral'})[code];
    return key ? t(key) : (row?.owner?.dri || row?.dri || code || '');
  }
  function ownerDisplay(row) {
    const name=localizedOwner(row), hours=String(row?.owner?.sla || '').match(/\d+/)?.[0];
    return listText([name,hours?t('demoDeadline',hours+' h'):'']);
  }
  function evidenceRequestView(row) {
    const req = row && row.evidence_request;
    if (!req || row.workflow_state !== 'pending' || observer()) return null;
    const fieldText = key => dictionary['evidence.field.' + key] ? t('evidence.field.' + key) : '';
    const known = list(req.known).map(pair => {
      const label = fieldText(pair?.field);
      return label && (typeof pair.value === 'string' || typeof pair.value === 'number') ? label + ': ' + pair.value : '';
    }).filter(Boolean);
    const missing = list(req.missing).map(fieldText).filter(Boolean);
    const nextKey = 'evidence.next.' + req.next_action;
    const next = dictionary[nextKey] ? t(nextKey) : '';
    const source = req.source;
    const href = allowedUrl(source?.url);
    const origin = source?.usage === 'verified_claim' ? t('evidence.verified') : t('evidence.reference');
    const sources = href && source?.title ? [{title:origin + ': ' + source.title, url:href,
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
    group(t('handoff.sources'),view.sources.map(source => listText([source.title, source.identity, allowedUrl(source.url),
      source.quoteHash ? 'SHA-256 ' + source.quoteHash : ''])));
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
  // prefix is the section id of the handoff block in the action column.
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
        grant.textContent=t('rights.grantRef')+': '+String(result.grant?.ref || '');
      } catch(err) {
        if(seq===version && details.isConnected) {status.dataset.scopeStatus='unavailable';status.textContent=t('rights.unavailable');}
      }
    }
    details.addEventListener('toggle',()=>{if(details.open)compare();}); fields.addEventListener('change',compare);
  }

  // ---- Workbench: the queue is the server's /api/workbench projection, shown in the order it was sent. ----
  const priorities = ['P0','P1','P2'];
  const priorityOf = item => priorities.includes(item?.priority) ? item.priority : '';
  const validItem = item => item && typeof item === 'object' && ['case','audit'].includes(item.kind) && plain(item.key) && plain(item.id);
  const wbItems = () => list(state.wb?.items);
  const currentItem = () => state.current ? wbItems().find(item => item.key === state.current.key) || null : null;
  function filteredItems() {
    const f = state.filter;
    return wbItems().filter(item => f === 'done' ? item.completed === true :
      item.completed !== true && (f === 'all' || priorityOf(item) === f));
  }
  // Queue search: every typed word must appear in what the row already shows or names (title, service, language, state,
  // priority) or in its document and review numbers. Raw inquiry text is never searched. Nothing is sent to a server.
  const queryTerms = () => squash(state.query).toLowerCase().split(' ').map(term => term.replace(/^#/,'')).filter(Boolean);
  function searchText(item) {
    const snap = item.kind === 'audit' && plain(state.audit?.snapshot?.id) === plain(item.id) ? state.audit.snapshot : null;
    return [itemTitle(item),item.service,item.lang,item.id,item.review_id,item.article_id,snap?.article_id,snap?.service,
      stateLabel(item),priorityOf(item)].map(plain).filter(Boolean).join(' ').toLowerCase();
  }
  // The listed rows: the state filter and the search together. Arrow-key moves, the next item and the automatic
  // advance all read this one list, so they stay inside what the reader sees.
  function visibleItems() {
    const terms = queryTerms(), rows = filteredItems();
    if (!terms.length) return rows;
    return rows.filter(item => { const hay = searchText(item); return terms.every(term => hay.includes(term)); });
  }
  // The search field is offered once there is more than one item to tell apart. It never disappears while it holds
  // text or the caret, so a list that shrinks to one row cannot take the field away from someone typing.
  function syncQueueSearch() {
    const usable = state.online && !observer() && Boolean(state.wb);
    hidden('queueSearchBox',!usable || !(wbItems().length > 1 || state.query !== '' || document.activeElement === $('queueSearch')));
  }
  function clearQueueSearch(all) {
    state.query = ''; $('queueSearch').value = '';
    if (all) state.filter = 'all';
    text('wbStatus',''); renderQueue();
  }
  function filterCounts() {
    const counts = state.wb?.counts || {}, open = wbItems().filter(item => item.completed !== true);
    const out = {};
    for (const p of priorities) out[p] = tally(counts[p]) ?? open.filter(item => priorityOf(item) === p).length;
    out.all = priorities.reduce((sum,p) => sum + out[p], 0);
    out.done = tally(state.wb?.completed_count) ?? wbItems().filter(item => item.completed === true).length;
    return out;
  }
  function stateLabel(item) {
    const s = plain(item?.workflow_state);
    if (item?.kind === 'audit') return auditStatuses.includes(s) ? t('audit.status.'+s) : auditSnapStates.includes(s) ? t('audit.state.'+s) : '';
    return s && Array.isArray(dictionary[s]) ? t(s) : '';
  }
  function prioBadge(item, long) {
    const badge = make('span',undefined,'prio'), p = priorityOf(item), done = item?.completed === true;
    badge.dataset.prio = done ? 'done' : p || 'none';
    if (long) badge.textContent = done ? t('wb.done') : p ? t('wb.prio.'+p) : '';
    else {
      badge.append(make('span',done ? '✓' : p || '—','prio-code'));
      badge.append(make('span',done ? t('wb.done') : p ? t('wb.prio.'+p) : '','visually-hidden'));
      badge.firstChild.setAttribute('aria-hidden','true');
    }
    return badge;
  }
  function queueRow(item) {
    const button = make('button',undefined,'queue-row'); button.type = 'button';
    button.dataset.key = item.key; button.dataset.prio = item.completed === true ? 'done' : priorityOf(item) || 'none';
    if (item.key === state.current?.key) button.setAttribute('aria-current','true');
    const head = make('span',undefined,'qr-head');
    head.append(prioBadge(item,false),make('span',itemTitle(item),'qr-title'));
    // Priority, the short issue, service and language, then one closing line: the row's current state and what
    // opening it does, so a single row still reads as something to open. Type and time are in the detail.
    const meta = [plain(item.service),plain(item.lang)].filter(Boolean);
    button.append(head);
    if (meta.length) button.append(partsLine('span',meta,'qr-meta'));
    const stale = item.needs_reanalysis === true, foot = make('span',undefined,'qr-foot');
    foot.append(make('span',listText([stateLabel(item),stale ? t('wb.flag.reanalysis') : '']),'qr-state'),
      make('span',t(item.completed === true ? 'wb.row.view' : stale ? 'wb.row.recheck' : 'wb.row.review'),'qr-action'));
    button.append(foot);
    button.addEventListener('click',() => selectItem(item,{focus:true}));
    return button;
  }
  function renderQueue() {
    const counts = filterCounts();
    for (const button of document.querySelectorAll('#queueFilters [data-filter]')) {
      const f = button.dataset.filter;
      button.setAttribute('aria-pressed',String(f === state.filter));
      button.replaceChildren(make('span',t('wb.filter.'+f)),make('span',String(counts[f] ?? 0),'num'));
    }
    const container = $('queue'), searching = queryTerms().length > 0;
    syncQueueSearch();
    if (observer() || !state.online) { container.replaceChildren(); setLive('queueSearchStatus',''); return; }
    if (!state.wb) {
      container.replaceChildren(make('p',state.wbError ? t('wb.loadFailed',state.wbError) : t('working'),state.wbError ? 'signal' : 'muted'));
      setLive('queueSearchStatus','');
      return;
    }
    const rows = visibleItems();
    setLive('queueSearchStatus',searching && rows.length ? t('wb.search.count',rows.length,filteredItems().length) : '');
    const emptyKey = state.filter === 'done' ? 'wb.empty.done' : state.filter === 'all' ? 'wb.empty.open' : 'wb.empty.filter';
    if (rows.length) container.replaceChildren(...rows.map(queueRow));
    else if (searching) {
      // No match: the typed text stays in the field, and one button clears the search and the state filter together.
      const none = make('div',undefined,'empty-state queue-none'), both = state.filter !== 'all';
      const reset = make('button',t(both ? 'wb.search.resetAll' : 'wb.search.reset'),'compact'); reset.type = 'button'; reset.id = 'queueSearchReset';
      reset.addEventListener('click',() => {
        clearQueueSearch(true);
        ($('queueSearchBox').hidden ? document.querySelector('#queue .queue-row') || $('queueTitle') : $('queueSearch')).focus();
      });
      const line = make('p',t('wb.search.none',squash(state.query))); line.setAttribute('role','status');
      none.append(line,reset);
      container.replaceChildren(none);
    } else container.replaceChildren(make('p',t(emptyKey),'muted empty-state'));
    if (state.wbError) container.prepend(make('p',t('wb.loadFailed',state.wbError),'signal'));
    renderNext();
  }
  function nextAfter(key) {
    const rows = visibleItems().filter(item => item.completed !== true);
    const at = rows.findIndex(item => item.key === key);
    return rows.find((item,i) => i > at && item.key !== key) || rows.find(item => item.key !== key) || null;
  }
  function renderNext() {
    const item = currentItem();
    hidden('nextItem',!state.current || !(item ? item.completed === true : true) || !nextAfter(state.current.key));
  }
  // Narrow screens show one pane at a time: 'queue', 'detail' or 'action'. Desktop shows all three and ignores it.
  // The third switch names what the right pane holds for the open item.
  function applyView() {
    $('wbGrid').dataset.view = state.view;
    const kind = state.current?.kind;
    for (const button of document.querySelectorAll('#paneSwitch [data-pane-view]')) {
      button.setAttribute('aria-pressed',String(button.dataset.paneView === state.view));
      if (button.dataset.paneView === 'action') button.textContent = t(kind === 'case' ? 'pane.customer' : kind === 'audit' ? 'pane.decide' : 'pane.action');
    }
    // Narrow screens end the reading pane with one button to the right pane. It only changes the visible pane.
    hidden('stepBar',!state.current || observer());
    text('toAction',t(kind === 'audit' ? 'step.toDecide' : 'step.toAction'));
  }
  // Pane moves used by the narrow-screen step buttons: the open item, typed text and form choices are untouched.
  function goPane(view) {
    state.view = view; applyView();
    const pane = $(({queue:'queuePane',detail:'detailPane',action:'actionPane'})[view]);
    if (view !== 'queue') pane.scrollTop = 0;
    const target = view === 'queue' ? document.querySelector('#queue .queue-row[aria-current="true"]') || $('queueTitle') :
      view === 'detail' ? $('detailTitle') : state.current?.kind === 'audit' && !$('auditAction').hidden ? $('auditStepTitle') : $('actionTitle');
    target.focus({preventScroll:view !== 'queue'});
  }
  // ---- Pane widths. Two separators set the queue and right-pane widths through grid variables; the centre takes the
  // rest and never drops below centreMin. Only these two numbers are kept in localStorage. ----
  const paneSides = {
    queue:{min:200,max:420,prop:'--queue-w',sep:'splitQueue',pane:'queuePane',dir:1},
    action:{min:260,max:520,prop:'--action-w',sep:'splitAction',pane:'actionPane',dir:-1}
  };
  const centreMin = 440, paneKey = 'darkops-pane-widths', paneWidths = {};
  const wideLayout = () => window.matchMedia('(min-width: 64rem)').matches;
  const paneWidth = side => $(paneSides[side].pane).getBoundingClientRect().width;
  function paneBounds(side) {
    const lim = paneSides[side], other = side === 'queue' ? 'action' : 'queue';
    const room = $('wbGrid').getBoundingClientRect().width - paneWidth(other) - centreMin - 2;
    return {min:lim.min, max:Math.max(lim.min, Math.min(lim.max, Math.floor(room)))};
  }
  function syncSeparators() {
    for (const side of Object.keys(paneSides)) {
      const sep = $(paneSides[side].sep), {min,max} = paneBounds(side), now = Math.round(paneWidth(side));
      sep.setAttribute('aria-valuemin',String(min)); sep.setAttribute('aria-valuemax',String(max));
      sep.setAttribute('aria-valuenow',String(now)); sep.setAttribute('aria-valuetext',t('pane.width',now));
    }
  }
  function setPaneWidth(side, value) {
    const {min,max} = paneBounds(side);
    paneWidths[side] = Math.round(Math.min(max, Math.max(min, value)));
    $('wbGrid').style.setProperty(paneSides[side].prop, paneWidths[side]+'px');
    syncSeparators();
  }
  function savePaneWidths() {
    const saved = Object.fromEntries(Object.entries(paneWidths).filter(([,v]) => Number.isFinite(v)));
    try { localStorage.setItem(paneKey,JSON.stringify(saved)); } catch {}
  }
  // On load and on every window resize the chosen widths are clamped again, so a smaller window never overflows.
  function fitPanes() {
    if (!wideLayout() || $('inboxPanel').hidden) return;
    for (const side of Object.keys(paneSides)) if (Number.isFinite(paneWidths[side])) setPaneWidth(side,paneWidths[side]);
    // A default layout that no longer leaves the centre its minimum gives up width from the right pane first.
    for (const side of ['action','queue']) if (paneWidth(side) > paneBounds(side).max) setPaneWidth(side,paneBounds(side).max);
    syncSeparators();
  }
  function loadPaneWidths() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(paneKey) || 'null'); } catch {}
    for (const side of Object.keys(paneSides)) {
      const v = saved && typeof saved === 'object' ? saved[side] : null, lim = paneSides[side];
      if (typeof v === 'number' && Number.isFinite(v)) {
        paneWidths[side] = Math.min(lim.max, Math.max(lim.min, Math.round(v)));
        $('wbGrid').style.setProperty(lim.prop, paneWidths[side]+'px');
      }
    }
  }
  // Pointer drag with capture; Escape or a cancelled pointer puts the width back. Arrow keys move the separator by 16px
  // (64px with Shift); Home and End give the pane its smallest and largest width. Nothing here re-renders content.
  function bindSeparator(side) {
    const lim = paneSides[side], sep = $(lim.sep);
    let drag = null;
    const finish = keep => {
      if (!drag) return;
      const {id,start} = drag;
      drag = null; delete sep.dataset.dragging; document.body.classList.remove('pane-resizing');
      if (sep.hasPointerCapture(id)) sep.releasePointerCapture(id);
      if (keep) savePaneWidths(); else setPaneWidth(side,start);
    };
    sep.addEventListener('pointerdown',ev => {
      if (ev.button !== 0 || !wideLayout() || drag) return;
      ev.preventDefault();
      drag = {id:ev.pointerId, x:ev.clientX, start:paneWidth(side)};
      sep.setPointerCapture(ev.pointerId); sep.focus({preventScroll:true});
      sep.dataset.dragging = ''; document.body.classList.add('pane-resizing');
    });
    sep.addEventListener('pointermove',ev => {
      if (drag && ev.pointerId === drag.id) setPaneWidth(side,drag.start + lim.dir*(ev.clientX - drag.x));
    });
    sep.addEventListener('pointerup',ev => { if (drag && ev.pointerId === drag.id) finish(true); });
    sep.addEventListener('pointercancel',ev => { if (drag && ev.pointerId === drag.id) finish(false); });
    sep.addEventListener('lostpointercapture',ev => { if (drag && ev.pointerId === drag.id) finish(true); });
    sep.addEventListener('keydown',ev => {
      if (ev.key === 'Escape' && drag) { ev.preventDefault(); finish(false); return; }
      if (ev.altKey || ev.ctrlKey || ev.metaKey || !wideLayout()) return;
      const step = ev.shiftKey ? 64 : 16, now = paneWidth(side), {min,max} = paneBounds(side);
      const next = ev.key === 'ArrowLeft' ? now - lim.dir*step : ev.key === 'ArrowRight' ? now + lim.dir*step :
        ev.key === 'Home' ? min : ev.key === 'End' ? max : null;
      if (next === null) return;
      ev.preventDefault(); setPaneWidth(side,next); savePaneWidths();
    });
  }
  async function loadWorkbench(opts={}) {
    if (!state.online || observer()) return;
    const seq = ++state.wbVersion, order = visibleItems().map(item => item.key);
    try {
      const data = await request('api/workbench');
      if (seq !== state.wbVersion) return;
      if (!data || typeof data !== 'object' || !Array.isArray(data.items)) throw new Error(t('failed'));
      state.wb = {items:data.items.filter(validItem),counts:data.counts && typeof data.counts === 'object' ? data.counts : {},
        completed_count:data.completed_count,practice:data.practice === true};
      state.wbError = '';
      // The envelope inside the workbench is the same api/audit envelope. A running audit call keeps its own result.
      if (data.audit && typeof data.audit === 'object' && data.audit.snapshot && typeof data.audit.snapshot === 'object' && !state.auditBusy) {
        state.audit = data.audit; state.auditError = '';
      }
    } catch(e) {
      if (seq !== state.wbVersion) return;
      state.wbError = e.message;
    }
    // A re-verified audit can come back under a new source id; the open audit follows the current audit row.
    if (state.current?.kind === 'audit' && !currentItem()) {
      const audit = wbItems().find(item => item.kind === 'audit');
      if (audit) state.current = {kind:'audit',id:String(audit.id),key:audit.key};
    }
    // The workbench is authoritative for invalidated evidence. An open draft it reports as stale is locked at once,
    // its unsent edit dropped, and the case is read again; a changed workflow state is read again as well.
    const open = state.current?.kind === 'case' ? currentItem() : null, shown = state.result;
    let reread = false;
    if (open && shown && String(shown.review_id) === String(open.review_id || open.id)) {
      const staleNow = open.needs_reanalysis === true;
      if (staleNow && shown.needs_reanalysis !== true) {
        state.drafts.delete(draftKey(shown)); state.edits = '';
        state.result = state.selected = {...shown,needs_reanalysis:true,copy_lock:true,copy_kind:'none',public_reply:'',tone_options:{},tone_locked:true};
      }
      reread = staleNow !== (shown.needs_reanalysis === true) || Boolean(open.workflow_state && open.workflow_state !== shown.workflow_state);
    }
    renderQueue();
    // A "none left" hint from an earlier save is dropped once a fresh queue lists other open items; an advance below
    // writes its own line again.
    if (!state.wbError && $('wbStatus').textContent === t('wb.noneLeft') &&
      visibleItems().some(item => item.key !== state.current?.key && item.completed !== true)) text('wbStatus','');
    // Moving on needs a fresh queue: after a failed read the item stays open rather than jumping by an old list.
    if (opts.advanceFrom && !state.wbError && state.current?.key === opts.advanceFrom) advance(opts.advanceFrom,order);
    else if (reread) { renderDetail(); refreshResult(true); }
    else if (!state.current) {
      const first = visibleItems()[0];
      if (first) selectItem(first,{auto:true});
      else if (state.wbError && state.audit?.snapshot) openAuditFallback();
      else renderDetail();
    } else renderDetail();
  }
  // Without a workbench response the current audit stays reachable as it was before. No priority is assumed for it.
  function openAuditFallback() {
    const id = plain(state.audit?.snapshot?.id);
    if (!id) return;
    state.current = {kind:'audit',id,key:'audit:'+id};
    renderDetail();
  }
  function advance(fromKey, order) {
    const rows = visibleItems().filter(item => item.key !== fromKey && item.completed !== true);
    if (!rows.length) { text('wbStatus',t('wb.noneLeft')); renderDetail(); return; }
    const at = order.indexOf(fromKey);
    const next = rows.find(item => order.indexOf(item.key) > at) || rows[0];
    selectItem(next,{auto:true,keepView:true});
    text('wbStatus',t('wb.advanced'));
  }
  function selectItem(item, opts={}) {
    if (!validItem(item) || observer()) return;
    if (!opts.auto) text('wbStatus','');
    // A row the user picks opens the detail view on narrow screens; an automatic pick keeps the current view.
    if (!opts.auto || opts.keepView) state.view = 'detail';
    if (item.kind === 'audit') {
      state.version++;
      state.current = {kind:'audit',id:String(item.id),key:item.key};
      state.result = null; state.selected = null;
      renderQueue(); renderDetail(); applyView();
      if (!state.audit || plain(state.audit.snapshot?.id) !== plain(item.id)) loadAudit();
    } else {
      openCase(item.review_id || item.id,{key:item.key});
      applyView();
    }
    if (opts.focus) $('detailTitle').focus({preventScroll:true});
  }
  // One case detail feeds both the centre (evidence, draft) and the action column (copy, decision).
  async function openCase(id, opts={}) {
    const v = ++state.version;
    state.current = {kind:'case',id:String(id),key:opts.key || 'case:'+id};
    state.result = null; state.selected = null; state.edits = ''; state.memo = null; state.memoBusy = false; state.decideBusy = false;
    for (const id of ['copyStatus','reviewFeedback','receiptStatus','detailStatus']) text(id,'');
    renderQueue(); renderDetail();
    if (!opts.data) text('detailStatus',t('working'));
    try {
      const d = opts.data || await request('api/cases/'+safeId(id));
      if (v !== state.version) return false;
      text('detailStatus','');
      acceptCase(d);
      return true;
    } catch(e) { if (v === state.version) text('detailStatus',e.message); return false; }
  }
  const draftKey = d => 'case:'+d.review_id;
  const draftEditable = d => Boolean(d?.review_id) && d.copy_kind === 'draft' && d.copy_lock === false && d.needs_reanalysis !== true;
  const draftBase = (d, choice) => d.tone_options?.[choice] ?? d.public_reply ?? '';
  function acceptCase(d) {
    state.result = d; state.selected = d; state.replyTone = 'standard'; state.edits = d.public_reply || '';
    // An unsent edit comes back only onto the same server draft it was made on. A locked, invalidated or changed
    // draft drops it, so an edit never outlives the evidence it was written against.
    const saved = d.review_id ? state.drafts.get(draftKey(d)) : null;
    if (saved && draftEditable(d) && draftBase(d,saved.tone) === saved.base) { state.replyTone = saved.tone; state.edits = saved.text; }
    else if (saved) state.drafts.delete(draftKey(d));
    // The received inquiry starts open for each newly opened case; a refresh of the same case keeps the reader's choice.
    // A different case also starts on the customer view; the same case keeps the view the reader chose.
    if ($('reportedBlock').dataset.case !== String(d.review_id)) {
      $('reportedBlock').dataset.case = String(d.review_id); $('reportedBlock').open = true; state.caseView = 'reply';
    }
    $('unused').checked = false;
    // A reason typed for this case survives a failed decision or a refresh. A decided case shows its recorded reason.
    $('reviewReason').value = d.workflow_state === 'pending' ? state.reasons.get('case:'+d.review_id) ?? '' : d.action_reason || '';
    renderDetail(); renderQueue();
  }
  // The workbench row is the authority for stage and completion of both kinds. An item that needs re-verification or
  // reanalysis stops after the steps already done. Only without a row is the stage read from the open record.
  function flowState() {
    const cur = state.current;
    if (!cur) return null;
    const item = currentItem(), stage = tally(item?.stage);
    const review = cur.kind === 'audit' && state.audit?.review && typeof state.audit.review === 'object' ? state.audit.review : null;
    const locked = item?.needs_reanalysis === true || (cur.kind === 'case' && state.result?.needs_reanalysis === true) ||
      (cur.kind === 'audit' && plain(review?.status) === 'stale');
    if (cur.kind === 'case' && state.result && noSourceDecision(state.result)) return {current:0,done:2,stopped:true};
    if (item && stage >= 1 && stage <= 4) {
      if (item.completed === true && !locked) return {current:0,done:4};
      return locked ? {current:0,done:Math.max(0,stage-1),stopped:true} : {current:stage,done:stage-1};
    }
    if (cur.kind === 'audit') {
      const status = plain(review?.status);
      if (!state.audit) return null;
      if (locked) return {current:0,done:2,stopped:true};
      // A stored candidate is already detected and compared; opening the review (scan) leads to the decision.
      if (!review) return {current:2,done:1};
      if (['keep','exception','applied'].includes(status)) return {current:0,done:4};
      if (status === 'revise') return {current:4,done:3};
      return {current:3,done:2};
    }
    const d = state.result;
    if (!d) return null;
    if (locked) return {current:0,done:2,stopped:true};
    if (d.workflow_state === 'rejected') return {current:0,done:4};
    if (d.workflow_state === 'interim_approved') return {current:4,done:3};
    return {current:3,done:2};
  }
  function renderFlow() {
    const flow = flowState();
    hidden('flowSteps',!flow);
    if (!flow) return;
    Array.from($('flowSteps').children).forEach((step,i) => {
      const n = i + 1, done = n <= flow.done, stopped = Boolean(flow.stopped) && n > flow.done;
      if (n === flow.current) step.setAttribute('aria-current','step'); else step.removeAttribute('aria-current');
      step.toggleAttribute('data-done',done);
      step.toggleAttribute('data-stopped',stopped);
      // The visible marker is decorative; the step's state is read once, as words.
      step.querySelector('.flow-state').textContent = done ? ' ('+t('flow.state.done')+')' : stopped ? ' ('+t('flow.state.stopped')+')' : '';
    });
  }
  function renderDetailHead() {
    const cur = state.current, item = currentItem();
    const kind = cur?.kind;
    const title = !cur ? '' : kind === 'audit' ? itemTitle(item || {kind:'audit'}) : state.result ? caseTitle(state.result) : item ? itemTitle(item) : '';
    text('detailTitle',title);
    // The narrow action screen names the selected item by its safe list title only; nothing is kept when none is open.
    const context = item && !observer() ? itemTitle(item) : '';
    text('actionContext',context); hidden('actionContext',!context);
    const badge = $('detailPriority');
    if (item && (priorityOf(item) || item.completed === true)) badge.replaceWith(Object.assign(prioBadge(item,true),{id:'detailPriority'}));
    else { badge.textContent = ''; }
    hidden('detailPriority',!item || !(priorityOf(item) || item.completed === true));
    const d = kind === 'case' ? state.result : null;
    const stale = item?.needs_reanalysis === true || d?.needs_reanalysis === true;
    // An audit is summed up in the six-column table; its review times and recorders stay in the folded review record.
    hidden('auditHeadlineBox',kind !== 'audit');
    if (kind === 'audit') {
      const env = plain(state.audit?.snapshot?.id) === plain(cur?.id) ? state.audit : null;
      renderAuditHeadline(env,item);
      $('detailMeta').replaceChildren(); hidden('detailMeta',true);
      return;
    }
    // Labelled facts only, each as the item or its record carries it; a case's time is when it was received. A missing
    // value is left out, not guessed.
    const status = item ? stateLabel(item) : d && Array.isArray(dictionary[d.workflow_state]) ? t(d.workflow_state) : '';
    const rows = !cur ? [] : [['kind',t('wb.kind.case')],
      ['service',plain(item?.service || d?.service)],
      ['lang',listText(plain(item?.lang || d?.lang).split(/\s*[↔→\/]\s*/))],
      ['state',listText([status,stale ? t('wb.flag.reanalysis') : ''])],
      ['received',formatTime(item?.created_at || d?.created_at)]].filter(([,value]) => value);
    $('detailMeta').replaceChildren(...rows.map(([key,value]) => factRow(t('wb.meta.'+key),value)));
    hidden('detailMeta',!rows.length);
  }
  // The status the open audit is in: the review's state, or the stored comparison's state before any review exists.
  function auditStateView(env) {
    if (!env) return {label:t(state.auditError ? 'audit.state.offline' : 'audit.state.loading'), tone:state.auditError ? 'warn' : 'neutral'};
    const snap = env.snapshot || {}, review = env.review && typeof env.review === 'object' ? env.review : null;
    const snapState = auditSnapStates.includes(snap.state) ? snap.state : 'unavailable';
    if (!review) return {label:t('audit.state.withNoReview',t('audit.state.'+snapState)), tone:({candidate:'warn',aligned:'ok'})[snapState] || 'neutral'};
    const status = auditStatuses.includes(review.status) ? review.status : 'unknown';
    return {label:t('audit.status.'+status), tone:({applied:'ok',keep:'neutral',exception:'neutral',unknown:'neutral'})[status] || 'warn'};
  }
  // The key cause is named only for the trade-guidance rule when every edition carries a boolean has_recommendation
  // and they disagree. Any other rule or a missing flag reads as needing review; no cause is guessed.
  function auditCause(snap) {
    const flags = auditSourceList(snap).map(src => [plain(src.lang).toUpperCase(),src.has_recommendation]);
    const known = flags.length > 1 && flags.every(([lang,flag]) => lang && typeof flag === 'boolean');
    const absent = flags.filter(([,flag]) => flag === false).map(([lang]) => lang), present = flags.filter(([,flag]) => flag === true).map(([lang]) => lang);
    if (plain(snap?.policy?.rule) === 'trade_guidance_presence' && known && absent.length && present.length)
      return {text:t('audit.sum.causeTrade'), notes:[t('audit.sum.absentIn',absent.join(', '))]};
    if (snap?.state === 'aligned') return {text:t('audit.state.aligned'), notes:[]};
    return {text:t('audit.sum.causeUnknown'), notes:[]};
  }
  function headlineCell(id, main, notes, lang) {
    const cell = $(id), value = make('span',main || t('audit.sum.none'),'sum-main');
    if (lang && main) value.lang = lang;
    cell.replaceChildren(value,...list(notes).filter(Boolean).map(note => make('span',note,'sum-note')));
    return cell;
  }
  // Six fixed facts of the open audit, each read from the snapshot as sent: service, document number, status, key cause,
  // the scoped common-provision check and the reference FAQ. A fact that was not sent reads as not provided.
  function renderAuditHeadline(env, item) {
    const snap = env?.snapshot || {}, view = auditStateView(env);
    for (const cell of document.querySelectorAll('#auditHeadline td[data-col]')) cell.dataset.label = t('audit.sum.'+cell.dataset.col);
    headlineCell('sumService',plain(snap.service) || plain(item?.service));
    headlineCell('sumDoc',plain(snap.article_id) || (env ? '' : '—'));
    const badge = make('span',view.label,'status-badge'); badge.id = 'sumStateBadge'; badge.dataset.tone = view.tone;
    $('sumState').replaceChildren(badge);
    if (!env) { for (const id of ['sumCause','sumCommon','sumRef']) headlineCell(id,'—'); return; }
    const cause = auditCause(snap);
    headlineCell('sumCause',cause.text,cause.notes);
    // control_match covers one provision only: whether every edition bans account transfer and sale.
    const control = typeof snap.control_match === 'boolean' ? snap.control_match : null, count = auditSourceList(snap).length;
    // The provision itself names the scope; the longer note is in the folded team-rule section.
    headlineCell('sumCommon',control === null ? '' : t('audit.sum.commonYes'),
      control === null ? [] : [t(control ? 'audit.sum.commonMatch' : 'audit.sum.commonNo',count)]);
    $('sumCommon').dataset.tone = control === null ? 'neutral' : control ? 'ok' : 'warn';
    const reference = snap.reference && typeof snap.reference === 'object' ? snap.reference : null;
    // The FAQ's own document ID: the sent article_id, or the number in its official /articles/ URL. Nothing is guessed.
    const refLang = plain(reference?.lang), refId = plain(reference?.article_id) || (allowedUrl(reference?.url).match(/\/articles\/(\d+)/)?.[1] || '');
    headlineCell('sumRef',plain(reference?.title),reference ? [[refLang.toUpperCase(),'FAQ',refId ? '#'+refId : ''].filter(Boolean).join(' ')] : [],refLang.toLowerCase());
    if (reference) {
      const jump = make('button',t('audit.sum.refJump'),'subtle compact'); jump.type = 'button';
      jump.setAttribute('aria-controls','auditSupportBlock');
      jump.addEventListener('click',() => {
        const box = $('auditSupportBlock'); if (box.hidden) return;
        box.open = true; const summary = box.querySelector('summary');
        summary.scrollIntoView({block:'nearest'}); summary.focus({preventScroll:true});
      });
      $('sumRef').append(jump);
    }
  }
  function renderDetail() {
    const cur = state.current, kind = cur?.kind;
    hidden('detailEmpty',Boolean(cur)); hidden('actionEmpty',Boolean(cur));
    hidden('auditDetail',kind !== 'audit');
    if (kind === 'audit') renderAudit(); else hidden('auditAction',true);
    renderResult();
    renderDetailHead(); renderFlow(); renderNext(); applyView();
  }
  function questionKey(d, writable, receipt) {
    if (noSourceDecision(d)) return 'wb.q.refused';
    if (d.needs_reanalysis === true) return 'wb.q.reanalyze';
    if (d.workflow_state === 'pending') return writable ? 'wb.q.decide' : receipt ? 'wb.q.waitingReceipt' : 'wb.q.waiting';
    if (d.copy_lock === false && d.copy_kind === 'draft') return 'wb.q.draft';
    if (d.copy_lock === false && d.copy_kind === 'interim') return 'wb.q.interim';
    if (d.workflow_state === 'rejected') return 'wb.q.rejected';
    return 'wb.q.none';
  }
  const receiptView = d => {
    const r = d?.receipt_ack;
    return !observer() && d?.review_id && r && typeof r === 'object' && typeof r.text === 'string' && r.text.trim() ? r : null;
  };
  const decisionWritable = item => Boolean(item) && can('approve') && item.workflow_state === 'pending' && (state.demo ||
    (state.load?.role === 'ops' && (!item.owner_code || !state.load.owner_code || item.owner_code === state.load.owner_code)));
  const memoAllowed = () => state.demo ? can('approve') || can('eval') : ['ops','hq'].includes(state.load?.role);
  function renderResult() {
    const d = state.current?.kind === 'case' ? state.result : null;
    hidden('result',!d);
    renderHandoff('handoff',d);
    renderRightsScope($('csRights'),d);
    renderCaseActions(d);
    if (!d) {
      // No case open (an audit or nothing): the previous case's profile, notes, inquiry and draft leave the page.
      for (const id of ['ctxBasic','ctxPayment','ctxHistory']) $(id).replaceChildren();
      for (const id of ['internal','memoText','memoStatus','caseReported']) text(id,'');
      $('reply').value = '';
      return;
    }
    const refused=d.decision==='NO_EVIDENCE';
    $('result').classList.toggle('refused',refused); hidden('refusalNote',!refused); hidden('replyBlock',refused);
    hidden('reanalysisNote',d.needs_reanalysis!==true);
    hidden('reanalyze',d.needs_reanalysis!==true || typeof d.case_text!=='string' || !d.case_text.trim() || !rolePermits('intake'));
    hidden('compareBanner',!hasBannerComparison(d));
    text('decision',t(d.decision)); $('decision').dataset.tone=tone(d.decision);
    fillParts('caseRef',[d.review_id,d.detected_service,t('target',d.lang || d.target_lang || $('locale').value),t(d.workflow_state)]);
    const reason = d.risk_code && d.risk_code!=='NONE' ? t(d.risk_code) : '';
    hidden('reason',!fillParts('reason',[d.minor_override?t('minorFlag'):reason,d.copy_kind==='interim'?t('interim'):'']));
    const own = d.owner || d.owner_code ? ownerDisplay(d) : '';
    text('assignment',own); hidden('assignment',!own || !!handoffView(d));
    const drift=d.drift;
    const compared=drift?.values ? Object.entries(drift.values).map(([locale,value])=>locale+' '+value) : [];
    const driftParts=drift && drift.state && drift.state!=='not_applicable' ? [t(drift.state),drift.field,...compared,list(drift.missing_locales).length?t('missingLocales',drift.missing_locales.join(', ')):''] : [];
    hidden('drift',!fillParts('drift',driftParts));
    renderCaseContext(d); renderInternal(d);
    text('caseReported',d.case_text || '');
    $('caseReported').lang=String(d.lang || 'ko').toLowerCase();hidden('reportedBlock',!d.case_text);
    text('previewText',d.interim_preview);$('previewText').lang=String(d.lang||'ko').toLowerCase();
    hidden('previewBlock',!d.interim_preview);
    $('reply').value = state.edits; $('reply').readOnly = d.copy_lock!==false || d.copy_kind!=='draft';
    $('reply').lang = String(d.lang || $('locale').value || 'ko').toLowerCase();
    for(const btn of document.querySelectorAll('[data-tone-choice]')){
      const choice=btn.dataset.toneChoice;
      btn.disabled=d.tone_locked!==false || !d.tone_options?.[choice] || d.copy_kind!=='draft';
      btn.setAttribute('aria-pressed',String(choice===state.replyTone));
    }
    hidden('toneOptions',d.copy_kind!=='draft');
    hidden('toneHint',d.tone_locked===false || d.copy_kind!=='draft');
    hidden('reply',d.copy_lock && !d.public_reply);
    text('replyHint',t(d.copy_lock?'waitingReply':'cs.reply.hint'));
    renderEvidence('evidence','relatedRefs',d);
    $('template').replaceChildren(...(d.template?[sourceRow(d.template)]:[]));hidden('template',!d.template);
    for (const id of ['reason','assignment','drift']) $(id).parentElement.hidden=$(id).hidden;
    $('template').closest('.block').hidden=$('template').hidden;
  }
  // Customer profile and internal notes belong only to a view entitled to them: HQ on a server session, and the full or
  // HQ practice view in the browser demo. Operator and reviewer views hide them as the server does for those roles.
  const privilegedView = () => !observer() && (state.demo ? ['','hq'].includes(state.viewAs) : state.load?.role === 'hq');
  // Right-pane customer context: only the fields this result's user_ctx carries, for an entitled view. A missing or
  // unknown value is left out, never shown as zero; nothing is taken from another case or the public index.
  function renderCaseContext(d) {
    const allowed = privilegedView(), c = allowed && d.user_ctx && typeof d.user_ctx === 'object' ? d.user_ctx : {};
    const word = v => typeof v === 'string' && v.trim() && v.trim().toLowerCase() !== 'unknown' ? v.trim() : '';
    const count = v => typeof v === 'number' && Number.isFinite(v) ? v.toLocaleString({ko:'ko-KR',ja:'ja-JP',en:'en-GB'}[ui]) : '';
    const coded = (prefix, v) => Array.isArray(dictionary[prefix+plain(v)]) ? t(prefix+plain(v)) : '';
    const groups = {
      ctxBasic:[['uid',word(c.uid)],['tier',coded('ctx.tier.',c.tier)],['age',coded('ctx.age.',c.age_verified)],['os',word(c.os)]],
      ctxPayment:[['ltv',count(c.ltv_30d_krw) ? count(c.ltv_30d_krw)+' KRW' : ''],['paid',count(c.paid_currency)],['free',count(c.free_currency)]],
      ctxHistory:[['refunds',count(c.past_refund_cnt)],['refundNote',word(c.past_refund_note)]]
    };
    for (const [id,rows] of Object.entries(groups)) {
      $(id).replaceChildren(...rows.filter(([,value]) => value).map(([key,value]) => factRow(t('ctx.'+key),value,key === 'uid' ? 'mono-id' : undefined)));
      hidden(id+'Block',!allowed);
    }
    hidden('ctxMasked',allowed);
  }
  // Internal view: the result's internal_note for an entitled view, and the existing server handoff memo under its own
  // permission. There is no internal text input; nothing here reaches the customer reply or its copy path.
  function renderInternal(d) {
    const note = privilegedView() && typeof d.internal_note === 'string' ? d.internal_note.trim() : '';
    text('internal',note); hidden('internal',!note); hidden('internalEmpty',Boolean(note));
    const memoShown = !observer() && d.workflow_state === 'pending' && memoAllowed() && !noSourceDecision(d);
    const memo = memoShown ? state.memo : null;
    hidden('memoBlock',!memoShown);
    text('memoText',memo?.text || ''); hidden('memoText',!memo?.text);
    text('memoStatus',memo?.mode ? t(memo.mode) : '');
    $('makeMemo').disabled = Boolean(state.memoBusy);
    // Without anything internal to show, the switch is left out and the customer view stays on screen.
    const available = Boolean(note) || memoShown, view = available ? state.caseView : 'reply';
    hidden('caseViewTabs',!available);
    hidden('caseReplyView',view !== 'reply'); hidden('caseInternalView',view !== 'internal');
    for (const button of document.querySelectorAll('[data-case-view]')) button.setAttribute('aria-pressed',String(button.dataset.caseView === view));
  }
  // Only the actions this case type and this session allow are drawn. Copy and receipt both go through the server.
  function renderCaseActions(d) {
    const show = Boolean(d) && !observer();
    hidden('caseActions',!show);
    if (!show) return;
    const writable = decisionWritable(d), receipt = receiptView(d);
    const copyable = d.copy_lock === false && ['draft','interim'].includes(d.copy_kind) && d.needs_reanalysis !== true;
    text('decisionQuestion',t(questionKey(d,writable,receipt)));
    hidden('receiptBlock',!receipt);
    $('receiptCopy').disabled = !receipt || state.receiptBusy;
    const shown = state.receiptShown && state.receiptShown.id === d.review_id ? state.receiptShown : null;
    hidden('receiptPreview',!shown);
    if (!shown) $('receiptText').value = '';
    hidden('copyBlock',!copyable);
    $('copy').disabled = !copyable || !d.review_id || !state.edits.trim();
    $('refresh').disabled = !d.review_id;
    const decisionView = can('approve') && d.workflow_state === 'pending' && !noSourceDecision(d);
    hidden('reviewForm',!decisionView);
    hidden('reviewOwnerHint',!decisionView || writable);
    const needsCheck = Boolean(d.requires_unused_confirmation || d.minor_override);
    hidden('minorLine',!writable || !needsCheck);
    $('unused').disabled = !writable || !needsCheck;
    $('approve').disabled = !writable || state.decideBusy;
    $('reject').disabled = !writable || state.decideBusy;
    $('reviewReason').readOnly = !writable;
    hidden('secondaryActions',noSourceDecision(d) || !can('analyze'));
  }
  async function copyReceipt() {
    const d = state.result, r = receiptView(d), v = state.version;
    if (!r || state.receiptBusy) return;
    state.receiptBusy = true; $('receiptCopy').disabled = true;
    $('receiptStatus').dataset.tone = 'neutral'; text('receiptStatus',t('working'));
    try {
      const out = await request('api/cases/'+safeId(d.review_id)+'/copy',{kind:'receipt'});
      if (v !== state.version) return;
      // The text copied is what the server returned for this kind, and it must still be the acknowledgement shown with the case.
      if (out?.kind !== 'receipt' || typeof out.text !== 'string' || !out.text.trim() || out.text !== r.text) throw new Error(t('changed'));
      state.receiptShown = {id:d.review_id,text:out.text};
      const field = $('receiptText');
      field.value = out.text; field.lang = plain(out.lang || r.lang).toLowerCase(); hidden('receiptPreview',false);
      let copied = false;
      try { await navigator.clipboard.writeText(out.text); copied = true; }
      catch { field.focus(); field.select(); try { copied = document.execCommand('copy'); } catch {} }
      if (v !== state.version) return;
      $('receiptStatus').dataset.tone = copied ? 'ok' : 'warn';
      text('receiptStatus',t(copied ? 'wb.receipt.copied' : 'copyManual'));
    } catch(e) {
      if (v === state.version) { $('receiptStatus').dataset.tone = 'warn'; text('receiptStatus',e.message); }
    } finally {
      state.receiptBusy = false;
      // Whichever case is open now, including one selected while this copy ran, gets its own button state back.
      $('receiptCopy').disabled = !receiptView(state.current?.kind === 'case' ? state.result : null);
    }
  }
  function chooseTone(choice) {
    const d=state.result;
    if(!d || d.copy_kind!=='draft' || d.tone_locked!==false || !d.tone_options?.[choice] || state.replyTone===choice) return;
    if(state.edits!==d.tone_options[state.replyTone] && !window.confirm(t('toneEditConfirm')))return;
    state.replyTone=choice;state.edits=d.tone_options[choice];state.drafts.delete(draftKey(d));text('copyStatus','');renderResult();
  }
  function updateScope() {
    fillParts('scopeSummary',[t('cs.scope'),$('service').value || t('infer'),$('locale').value]);
  }
  // Editing the intake form drops only a pending intake result; the case open in the inbox stays.
  function invalidate() {
    state.intakeVersion++; state.intake=null; hidden('intakeResult',true);$('analyze').disabled=!can('analyze');updateScope();
  }
  function renderIntake() {
    const d = state.intake;
    hidden('intakeResult',!d);
    if (!d) return;
    text('intakeDecision',t(d.decision)); $('intakeDecision').dataset.tone = tone(d.decision);
    text('intakeRef',plain(d.review_id));
    text('intakeNote',t(noSourceDecision(d) ? 'wb.q.refused' : 'wb.intake.added'));
    hidden('intakeOpen',!d.review_id);
  }
  async function analyze(ev) {
    ev.preventDefault();if (!can('analyze')) return null;
    const caseText=$('caseText').value.trim(); if (!caseText) {text('notice',t('invalidInput'));$('caseText').focus();return null;}
    invalidate(); const v=state.intakeVersion;
    $('analyze').disabled=true;text('notice',t('working'));
    try {
      const data=await request('api/analyze',{text:caseText,uid:$('uid').value.trim(),service:$('service').value,lang:$('locale').value,input_type:$('inputType').value});
      if (v!==state.intakeVersion) return null;
      text('notice','');state.intake=data;renderIntake();
      if (!noSourceDecision(data) && data.review_id) await openCaseInInbox(data);
      return data;
    } catch(e){if(v===state.intakeVersion)text('notice',e.message);return null;}
    finally {if(v===state.intakeVersion)$('analyze').disabled=!can('analyze');}
  }
  async function openCaseInInbox(d) {
    if (!d?.review_id || !rolePermits('inbox')) return;
    // Opening a case from the intake is an explicit pick: an earlier "moved on" / "none left" hint no longer applies.
    text('wbStatus','');
    showPane('inbox'); state.view = 'detail'; applyView();
    await openCase(d.review_id,{data:d});
    await loadWorkbench();
    // The opened case must be listed. Only the condition that hides it is released: the state filter first, then the
    // search words. A filter or search that already includes the case is kept as it is.
    const rid = String(d.review_id);
    if (!state.wbError && state.current?.kind === 'case' && state.current.id === rid) {
      const item = wbItems().find(row => row.kind !== 'audit' && String(row.review_id || row.id) === rid);
      if (item) {
        let changed = false;
        if (state.current.key !== item.key) { state.current.key = item.key; changed = true; }
        if (!filteredItems().includes(item)) { state.filter = item.completed === true ? 'done' : 'all'; changed = true; }
        if (!visibleItems().includes(item)) { state.query = ''; $('queueSearch').value = ''; changed = true; }
        if (changed) { renderQueue(); renderDetail(); }
      }
    }
    $('detailTitle').focus({preventScroll:true});
  }
  async function refreshResult(quiet) {
    const id=state.result?.review_id, v=state.version;
    if (!id) return;
    try {const d=await request('api/cases/'+safeId(id));if(v===state.version){acceptCase(d);if(!quiet)text('copyStatus',t('refreshed'));}}
    catch(e){if(v===state.version)text('copyStatus',e.message);}
  }
  async function logAction(verdict, edited) {
    const d=state.result, v=state.version;
    if (!d?.review_id) return false;
    try {
      await request('api/evals',{review_id:d.review_id,human_verdict:verdict,notes:'',...(edited?{edited_reply:edited}:{}),...(d.copy_kind==='draft'&&['APPROVED','EDITED'].includes(verdict)?{tone:state.replyTone}:{})});
      await syncLive();
      if(v===state.version)text('copyStatus',t(['EDITED','APPROVED'].includes(verdict)?'copyLogged':'saved'));
      return true;
    } catch(e){if(v===state.version)text('copyStatus',['EDITED','APPROVED'].includes(verdict)?t('copyUnlogged'):e.message);return false;}
  }
  async function copyResult() {
    const d=state.result, v=state.version, key=state.current?.key;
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
      try {await navigator.clipboard.writeText(value); copied=true;}
      catch {
        // The legacy copy only works on a selection the reader can see: bring the customer view and, on a narrow
        // screen, the work pane forward, then copy only when exactly this value is selected in the visible field.
        if (state.caseView !== 'reply') { state.caseView = 'reply'; renderInternal(d); }
        if (!wideLayout() && state.view !== 'detail') { state.view = 'detail'; applyView(); }
        const field = $('reply');
        field.value = value;
        if (field.getClientRects().length) {
          field.focus({preventScroll:true}); field.scrollIntoView({block:'nearest'}); field.select();
          if (document.activeElement === field && field.selectionStart === 0 && field.selectionEnd === value.length && field.value === value)
            try { copied = document.execCommand('copy') === true; } catch {}
        }
      }
      if(v!==state.version) return;
      if (!copied) {text('copyStatus',t('copyManual'));return;}
      // The item is marked complete only by the server's workbench, and only after both the copy and its log succeeded.
      // A copied draft or approved interim reply moves on; it stays reachable under Done.
      if (await logAction(value===authorized.text?'APPROVED':'EDITED',value===authorized.text?null:value)) {
        state.drafts.delete(draftKey(d));
        await loadWorkbench(key ? {advanceFrom:key} : {});
      }
    } catch(e){if(v===state.version) {await refreshResult();text('copyStatus',e.message);}}
    finally {if(v===state.version)renderResult();}
  }
  async function decide(action) {
    const item=state.selected;if(!item || !decisionWritable(item) || state.decideBusy) return;
    const reason=$('reviewReason').value.trim();
    if(!reason){text('reviewFeedback',t('needReason'));$('reviewReason').focus();return;}
    if(action==='approve_interim' && (item.requires_unused_confirmation || item.minor_override) && !$('unused').checked){text('reviewFeedback',t('needCheck'));$('unused').focus();return;}
    const v=state.version, key=state.current?.key;
    state.decideBusy=true;$('approve').disabled=true;$('reject').disabled=true;text('reviewFeedback',t('working'));
    try {
      const updated=await request('api/cases/'+safeId(item.review_id)+'/decision',{action,reason,unused_confirmed:$('unused').checked});
      if(v!==state.version)return;
      state.decideBusy=false;
      state.reasons.delete('case:'+updated.review_id);
      acceptCase(updated);
      text('reviewFeedback',t('saved')+' '+t(updated.workflow_state));
      await syncLive();
      const terminal=['interim_approved','rejected'].includes(updated.workflow_state);
      await loadWorkbench(terminal && key ? {advanceFrom:key} : {});
    }catch(e){if(v===state.version){state.decideBusy=false;renderResult();text('reviewFeedback',e.message);}}
    finally{if(v===state.version && state.decideBusy){state.decideBusy=false;renderResult();}}
  }
  async function draftMemo() {
    const item=state.selected, v=state.version;
    if(!item || item.workflow_state!=='pending' || !memoAllowed() || state.memoBusy)return;
    state.memoBusy=true;$('makeMemo').disabled=true;text('memoStatus',t('working'));
    try {
      const memo=await request('api/cases/'+safeId(item.review_id)+'/memo',{});
      if(v!==state.version)return;
      state.memo=memo;renderResult();
    } catch(e){if(v===state.version)text('memoStatus',e.message);}
    finally {if(v===state.version){state.memoBusy=false;$('makeMemo').disabled=false;}}
  }
  // Brings the same inquiry back into the intake form. Nothing is analysed until the operator asks for it.
  function reloadIntake() {
    const d=state.result;
    if(!d || typeof d.case_text!=='string' || !rolePermits('intake'))return;
    $('caseText').value=d.case_text;$('service').value=services.includes(d.service)?d.service:'';
    $('locale').value=locales.includes(d.lang)?d.lang:'KO';$('preset').value='';invalidate();
    showPane('intake',true);text('notice',t('wb.reanalyzeLoaded'));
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
      // A new query or filter starts folded again; re-reading the same search keeps the reader's choice.
      const sig=[q,service,lang,docType,drift,stale].join('\u0001');
      if(sig!==libDocsSig){libDocsSig=sig;libDocsAll=false;}
      state.docs=items;state.docsQuery=q;renderLibDocs();
    }catch(e){if(v===state.searchVersion){state.docs=[];$('docs').replaceChildren();libPagerSync();text('searchStatus',e.message);}}
  }
  // Library and intake presentation helpers (libQuick*, libPager*). They only show, fold and scroll what the page
  // already holds: no request body, permission, record or log is changed here.
  // Results: the first rows are listed and the rest open on request, so the review history below stays in reach.
  const LIB_PAGE = 8;
  let libDocsAll = false, libDocsSig = '';
  const libFiltered = () => Boolean($('query').value.trim() || ['kbService','kbLocale','docType'].some(id => $(id).value) ||
    $('driftOnly').checked || $('staleOnly').checked);
  function libPagerSync() {
    const extra = list(state.docs).length-LIB_PAGE, all = libDocsAll && extra>0, reset = libFiltered();
    hidden('libPagerToggle',extra<=0);hidden('libPagerReset',!reset);hidden('libPagerBar',extra<=0 && !reset);
    $('libPagerToggle').setAttribute('aria-expanded',String(all));
    text('libPagerToggle',extra>0 ? (all ? t('lib.pager.less',LIB_PAGE) : t('lib.pager.more',extra)) : '');
    return extra>0 && !all;
  }
  function renderLibDocs() {
    const items = list(state.docs), folded = libPagerSync();
    renderSources($('docs'),folded ? items.slice(0,LIB_PAGE) : items,'noResults');
    text('searchStatus',folded ? t(items.length===40 ? 'lib.pager.statusMax' : 'lib.pager.status',items.length,LIB_PAGE) :
      items.length===40 ? t('limitHint',40) : t('showing',items.length));
  }
  // Shortcuts beside the library title. Each one follows the hidden flag the page already sets on its section, so a
  // shared read-only view or a role without the section never gets a shortcut to it. Policy memory also needs the
  // role that may read it, because the block itself only shows a no-permission note otherwise.
  const libQuickTargets = {
    libQuickDocs:()=>$('kbPanel'),
    libQuickMemory:()=>policyAllowed() ? $('policyMemoryBlock') : null,
    libQuickHistory:()=>[$('auditSummaryBlock'),$('auditTraceBlock')].find(node=>!node.hidden) || null,
    libQuickEval:()=>$('engPanel')};
  function libQuickSync() {
    let shown = 0;
    for(const [id,pick] of Object.entries(libQuickTargets)){
      const node = pick(), ok = Boolean(node) && !node.hidden;
      hidden(id,!ok);if(ok)shown++;
    }
    // A single destination sits right under the title already, so the row appears only when there is a choice.
    hidden('libQuickNav',shown<2);
  }
  // Opens only the fold that contains the section (the same toggle a reader would use), then scrolls and moves focus
  // to its heading or summary. The pane, practice view, search and open document stay as they are.
  function libQuickGo(id) {
    const node = libQuickTargets[id]?.();
    if(!node || node.hidden || $('libraryPanel').hidden){libQuickSync();return;}
    const fold = node.parentElement.closest('details') || (node.matches('details') ? node : null);
    if(fold && !fold.open)fold.open = true;
    const target = (node.matches('details') ? node.querySelector('summary') : node.querySelector('h3')) || node;
    if(!target.matches('summary') && !target.hasAttribute('tabindex'))target.tabIndex = -1;
    node.scrollIntoView({block:'start'});target.focus({preventScroll:true});
  }
  // Intake: only the paste hint of the selected input mode is shown. On a narrow screen the text field starts short;
  // where the browser cannot size it from its content, it is grown here up to the same limit as the style sheet.
  function intakeHintSync() {
    text('inputTypeHint',t($('inputType').value==='pr_diff' ? 'cs.inputType.hint.prDiff' : 'cs.inputType.hint.ticket'));
  }
  function intakeGrow() {
    const area = $('caseText');
    if(!window.matchMedia('(max-width: 37.4375rem)').matches || window.CSS?.supports?.('field-sizing','content'))return;
    area.style.height = '';
    if(area.scrollHeight>area.clientHeight)area.style.height = Math.min(area.scrollHeight+2,Math.round(window.innerHeight*.6))+'px';
  }
  function bindLibraryTools() {
    for(const id of Object.keys(libQuickTargets))$(id).addEventListener('click',()=>libQuickGo(id));
    const watch = new MutationObserver(libQuickSync);
    for(const id of ['kbPanel','policyMemoryBlock','auditSummaryBlock','auditTraceBlock','engPanel'])
      watch.observe($(id),{attributes:true,attributeFilter:['hidden']});
    $('libPagerToggle').addEventListener('click',()=>{
      libDocsAll = !libDocsAll;renderLibDocs();
      // Opening continues at the first newly listed row; folding keeps the button itself in view.
      if(libDocsAll)$('docs').children[LIB_PAGE]?.focus();
      else $('libPagerToggle').scrollIntoView({block:'nearest'});
    });
    $('libPagerReset').addEventListener('click',()=>{
      $('query').value = '';for(const id of ['kbService','kbLocale','docType'])$(id).value = '';
      $('driftOnly').checked = false;$('staleOnly').checked = false;
      $('query').focus();search();
    });
    // Registered after the shared language and view handlers, so these run on the page they have just re-rendered.
    $('uiLang').addEventListener('change',()=>{renderLibDocs();libQuickSync();intakeHintSync();});
    $('viewAs').addEventListener('change',libQuickSync);
    for(const type of ['input','change'])$('inputType').addEventListener(type,intakeHintSync);
    $('preset').addEventListener('change',()=>{intakeHintSync();intakeGrow();});
    for(const type of ['input','focus'])$('caseText').addEventListener(type,intakeGrow);
    libQuickSync();intakeHintSync();
  }
  // Only the library query that listed the open document is outlined. No fixed word list is marked, and yellow stays
  // reserved for an audit excerpt that differs between editions.
  function markText(el,body,term) {
    const q=String(term ?? '').trim();
    if(q.length<2){el.textContent=body;return;}
    const re=new RegExp('('+q.replace(/[$.*+?^{}()|[\]\\]/g,'\\$&')+')','gi');
    const frag=document.createDocumentFragment();
    body.split(re).forEach((piece,i)=>frag.append(i%2?make('mark',piece,'term-mark'):document.createTextNode(piece)));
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
    const fullBody=Boolean(body.trim() && d.has_body && d.body_sha256 && d.body_kind!=='excerpt');
    text('drawerTitle',d.title || (d.id!=null?String(d.id):t('ref.untitled')));
    fillParts('drawerMeta',[...identity(d),t(d.doc_type || (state.drawerLocal?'':'faq')),fullBody?t('wb.original.stored'):'',formatTime(d.updated_at),d.is_stale?t('stale'):'']);
    // Legacy excerpt-only records stay labelled as excerpts; complete short originals remain readable.
    if(snip && (!body.trim() || (!fullBody && squash(body)===squash(snip))))text('drawerBody',t('ref.snipOnly'));
    else if(d.body)markText($('drawerBody'),d.body,state.drawerTerm);
    else text('drawerBody',state.online?t('missingBody'):t('staticBody'));
    const href=(ref && allowedUrl(ref.url)) || allowedUrl(d.url);hidden('drawerLink',!href);
    if(href){$('drawerLink').href=href;$('drawerLink').rel='noopener noreferrer';$('drawerLink').target='_blank';}else $('drawerLink').removeAttribute('href');
    // Comparison is an explicit view of the whole language family, entered and left with one button. While it is on,
    // the opened document's single body, excerpt and quarantine stay out of view and are never retargeted; the single
    // view brings them back unchanged.
    const langs=langSiblings(), compare=state.drawerMode==='compare' && langs.length>0;
    const reader=compare && state.drawerReader?.version===state.drawerVersion ? state.drawerReader : null;
    hidden('drawerViewBar',!langs.length);
    text('drawerCompareToggle',compare ? t('lr.toSingle') : t('lr.toCompare',listText([plain(d.lang || d.locale).toUpperCase(),...langs.map(s=>plain(s.lang).toUpperCase())])));
    $('drawer').toggleAttribute('data-compare',compare);hidden('drawerCompare',!compare);
    $('drawerCompareBody').replaceChildren(...(compare ? [reader ? langReader(reader,'lr.note') : make('p',t('searching'),'hint')] : []));
    if(compare){
      text('drawerTitle',t('lr.familyTitle',plain(d.article_id) || '—'));
      fillParts('drawerMeta',[plain(d.tenant),plain(d.service),t('lr.count',langs.length+1)]);
      hidden('drawerRef',true);hidden('drawerLink',true);
    }
    hidden('drawerBody',compare);hidden('drawerSiblings',compare);
    hidden('quarantineBox',compare || !can('quarantine') || !d.id || state.drawerLocal);text('quarantine',t(d.is_stale?'staleOff':'staleOn'));
    $('siblings').replaceChildren();
    if(state.siblings.length){
      $('siblings').append(make('h3',t('related')),...state.siblings.map(other=>sourceRow({...other,service:other.service||d.service,doc_type:other.doc_type||d.doc_type})));
    }
  }
  // One sibling per other language, in reader order. A local or offline drawer has none.
  function langSiblings() {
    const d=state.drawer, lang=plain(d?.lang || d?.locale).toUpperCase(), seen=new Set([lang]);
    if(!d || state.drawerLocal || !state.online || !lang)return [];
    return state.siblings.filter(s=>{const l=plain(s?.lang).toUpperCase();if(!l || seen.has(l) || s?.id==null)return false;seen.add(l);return true;})
      .sort((a,b)=>auditRank(a)-auditRank(b));
  }
  // The button stays in place, so focus stays on it. Leaving comparison is final until the button is pressed again:
  // a sibling read that finishes later only fills the reader and never switches the view.
  function toggleDrawerCompare() {
    if(!state.drawer)return;
    state.drawerMode=state.drawerMode==='compare' ? 'single' : 'compare';
    renderDrawer();
    if(state.drawerMode==='compare')loadDrawerReader(state.drawerVersion);
  }
  let drawerOpener;
  // ref is the related_references row the reader picked. It adds a read-only excerpt and no action.
  async function openDoc(d,opener,ref) {
    const v=++state.drawerVersion;
    if(!$('drawer').open){drawerOpener=opener;$('drawer').showModal();$('drawerClose').focus();}
    state.drawer=null;state.siblings=[];state.drawerRef=ref || null;state.drawerLocal=false;state.drawerReader=null;state.drawerMode='single';
    // A document picked from the library results keeps that search's term; any other opening marks nothing.
    state.drawerTerm=opener?.closest?.('#docs') ? state.docsQuery : '';
    text('drawerTitle',plain(d.title));text('drawerMeta','');text('drawerBody',t('searching'));text('drawerFeedback','');$('siblings').replaceChildren();
    hidden('quarantineBox',true);hidden('drawerLink',true);$('quarantineReason').value='';
    hidden('drawerBody',false);hidden('drawerSiblings',false);hidden('drawerViewBar',true);hidden('drawerCompare',true);
    $('drawerCompareBody').replaceChildren();$('drawer').removeAttribute('data-compare');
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
  // api/doc siblings are the same service, host and article ID. Each is read by id only when comparison is asked for,
  // and kept only if it is still that sibling of this parent: same id, language and URL as the sibling row, and the
  // parent's service, article, tenant and host. A failed read stays labelled missing; a mismatch is shown as changed.
  async function loadDrawerReader(v) {
    const d=state.drawer, others=langSiblings();
    if(!d || !others.length || state.drawerReader?.version===v || state.drawerLoading===v)return;
    state.drawerLoading=v;
    const docs=await Promise.all(others.map(async s=>{
      const row={...s,service:d.service,article_id:d.article_id,tenant:d.tenant,body:'',has_body:false};
      try{
        const doc=(await request('api/doc/'+safeId(s.id)))?.doc;
        if(!doc)return row;
        return sameDoc(doc,row) && (!hostOf(d.url) || hostOf(doc.url)===hostOf(d.url)) ? doc : {...row,changed:true};
      }catch{return row;}
    }));
    if(state.drawerLoading===v)state.drawerLoading=0;
    if(v!==state.drawerVersion || state.drawer!==d)return;
    state.drawerReader={...readerView([docEntry(d,refSnip(state.drawerRef)),...docs.map(doc=>docEntry(doc,''))]),version:v};
    if(state.drawerMode==='compare')renderDrawer();
  }
  function docEntry(doc, quote) {
    const body=doc.changed ? '' : fullBodyOf(doc), raw=!doc.changed && typeof doc.body==='string' ? doc.body.trim() : '';
    return {key:'doc'+doc.id, lang:plain(doc.lang || doc.locale).toUpperCase(), title:plain(doc.title), url:allowedUrl(doc.url),
      meta:()=>[...identity(doc),t(doc.doc_type || 'faq'),body ? t('wb.original.stored') : '',formatTime(doc.updated_at),doc.is_stale ? t('stale') : ''],
      body, excerpt:body ? '' : raw, quote, terms:true, changed:Boolean(doc.changed)};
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
      // Quarantine can invalidate case evidence, so the queue is read again.
      loadWorkbench();
    }catch(e){if(version===state.drawerVersion)text('drawerFeedback',e.message);}
    finally{$('quarantine').disabled=false;}
  }
  // head and body are lists of short facts.
  function appendRecord(parent,head,body) {
    const el=make('div',undefined,'record');el.append(partsLine('strong',head,'record-head'));
    if(body.some(Boolean))el.append(partsLine('p',body,'row-meta'));parent.append(el);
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
        section.append(make('h4',side.title),partsLine('p',[side.tenant,side.article_id],'row-meta'));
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
    text('locTicket',t('locTicket')+(info.ticket?.key?' ('+info.ticket.key+')':''));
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
  const auditStatuses = ['pending','keep','revise','hold','applied','exception','stale'];
  const auditChannels = ['slack','github'];
  const auditVoices = ['cx','ops','notice'];
  const auditToneSources = ['gemini','gemini_cache','local_fallback'];
  const auditRank = src => { const at = auditOrder.indexOf(plain(src.lang).toUpperCase()); return at < 0 ? auditOrder.length : at; };
  const auditSourceList = snap => list(snap?.sources).filter(src => src && typeof src === 'object').sort((a,b) => auditRank(a)-auditRank(b));
  // The operative pair is A = JA and B = EN. A basis is offered only when both are in the stored snapshot.
  const operativeBases = ['JA','EN'];
  const auditDecisionValues = ['JA','EN','exception','hold','keep'];
  const operativePair = snap => {
    const langs = auditSourceList(snap).map(src => plain(src.lang).toUpperCase());
    return operativeBases.every(lang => langs.includes(lang));
  };
  const reviewBasis = review => { const b = plain(review?.basis).toUpperCase(); return operativeBases.includes(b) ? b : ''; };
  // The one differing excerpt the server marked for this source. It is marked only where it occurs in the quote;
  // nothing is quoted that the source does not contain.
  function diffExcerpt(src) {
    const raw = [src.diff_excerpt, src.contrast?.text].find(v => typeof v === 'string' && v.trim());
    return raw ? raw.trim() : '';
  }
  function quoteBlock(quote, excerpt, lang) {
    const block = make('blockquote',undefined,'source-quote'), at = excerpt ? quote.indexOf(excerpt) : -1;
    if (at < 0) block.textContent = quote;
    else {
      const edge = key => Object.assign(make('span',t(key),'visually-hidden'),{lang:ui});
      block.append(document.createTextNode(quote.slice(0,at)),edge('audit.markStart'),make('mark',excerpt,'audit-diff-mark'),
        edge('audit.markEnd'),document.createTextNode(quote.slice(at+excerpt.length)));
    }
    if (lang) block.lang = lang.toLowerCase();
    return block;
  }
  // Source updated (source_updated_at, sent as updated_at), archive made in SQLite, and actual capture are three
  // different times. A missing one is printed as missing, never filled from another.
  // An explicit source_updated_at, even null, wins over a row's updated_at, which may only be the export time.
  // The archived body hash is body_sha256; content_sha256 is read only when that field is absent.
  function sourceUpdated(src) {
    const prov = src.provenance && typeof src.provenance === 'object' ? src.provenance : {}, has = (obj, key) => Object.prototype.hasOwnProperty.call(obj,key);
    return has(prov,'source_updated_at') ? prov.source_updated_at : has(src,'source_updated_at') ? src.source_updated_at : src.updated_at;
  }
  // brief leaves out the source update date a card already shows outside its folded details.
  function provenanceList(src, brief) {
    const prov = src.provenance && typeof src.provenance === 'object' ? src.provenance : {};
    const pick = key => prov[key] ?? src[key];
    const facts = make('dl',undefined,'audit-prov'), hash = plain(pick('body_sha256')) || plain(pick('content_sha256'));
    if (!brief) facts.append(factRow(t('audit.prov.updated'),formatTime(sourceUpdated(src)) || t('audit.prov.none')));
    facts.append(factRow(t('audit.prov.archived'),formatTime(pick('snapshot_created_at')) || t('audit.prov.none')),
      factRow(t('audit.prov.captured'),formatTime(pick('captured_at')) || t('audit.prov.capturedNone')));
    if (hash) facts.append(hashRow(t('audit.prov.hash'),hash));
    return facts;
  }
  // A full SHA-256 shows its first 12 characters; the native disclosure opens the whole value by keyboard or touch.
  function hashRow(label, hash) {
    const row = make('div'), dd = make('dd',undefined,'mono-id audit-hash');
    if (/^[a-f0-9]{64}$/i.test(hash)) {
      const box = make('details',undefined,'audit-hash-box'), summary = make('summary',hash.slice(0,12)+'…');
      summary.append(make('span',' '+t('audit.hash.full'),'visually-hidden'));
      box.append(summary,make('code',hash,'audit-hash-full'));
      dd.append(box);
    } else dd.textContent = hash;
    row.append(make('dt',label),dd);
    return row;
  }
  // A card or source-details disclosure keeps the open state the reader gave it while the same source version is shown.
  function keepOpen(box, key, fallback) {
    const open = state.auditFold?.open;
    box.open = open?.has(key) ? open.get(key) : fallback;
    box.addEventListener('toggle',() => open?.set(key,box.open));
  }
  // role is A, B, variant or reference; flag is a neutral server-reported fact. Titles and quotes keep their own language.
  // Each card is a native disclosure, so a narrow screen can open several editions at once. The edition's own source
  // update date stays visible; archive, capture and hash fold under the card's source details, with the link after them.
  function auditCard(src, opts={}) {
    const card = make('article',undefined,'audit-src'), fold = make('details',undefined,'audit-src-fold');
    const head = make('summary',undefined,'audit-src-head'), body = make('div',undefined,'audit-src-body');
    const lang = plain(src.lang), title = plain(src.title) || t('ref.untitled'), key = opts.key || lang || title;
    const quote = typeof src.quote === 'string' ? src.quote.trim() : '';
    const role = opts.role && dictionary['audit.role.'+opts.role] ? t('audit.role.'+opts.role) : '';
    if (opts.role) card.dataset.role = opts.role;
    head.append(make('span',lang.toUpperCase() || '—','audit-lang'));
    if (role) head.append(make('span',role,'audit-role'));
    const heading = make('span',title,'audit-src-title');
    if (lang && plain(src.title)) heading.lang = lang.toLowerCase();
    head.append(heading);
    if (opts.flag) head.append(make('span',opts.flag,'tag'));
    body.append(quote ? quoteBlock(quote,diffExcerpt(src),lang) : make('p',t('ref.noSnip'),'hint'));
    body.append(make('p',t('audit.updated',formatTime(sourceUpdated(src)) || t('audit.prov.none')),'row-meta audit-updated'));
    const info = make('details',undefined,'disclose audit-src-info'), summary = make('summary',t('audit.srcInfo'));
    summary.append(make('span',', '+(lang.toUpperCase() || title),'visually-hidden'));
    info.append(summary,make('p',t('audit.srcInfoNote'),'hint'),provenanceList(src,true));
    keepOpen(info,'info:'+key,false);
    // Source details and the official link share one short row under the quote.
    const tools = make('div',undefined,'audit-src-tools');
    tools.append(info);
    const href = allowedUrl(src.url);
    if (href) {
      const link = make('a',t('drawer.link'),'doc-link');
      link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.setAttribute('aria-label',t('drawer.link')+': '+title);
      tools.append(link);
    } else tools.append(make('p',t('ref.noLink'),'hint'));
    body.append(tools);
    fold.append(head,body);
    keepOpen(fold,'card:'+key,opts.open !== false);
    card.append(fold);
    return card;
  }
  // Language reader: the real language editions of one public document, each shown as stored. Below the desktop
  // breakpoint they are native accordions, several of which may be open; from it, two chosen editions stand side by
  // side and scroll on their own. Both views are built and the breakpoint picks one, so a resize never hides text.
  // Nothing is translated, aligned or diffed and no edition is made up. Choosing a side sends no request and never
  // touches an A/B basis, a decision, a draft or a reason.
  // entry: {key, lang, title, url, meta (text factory, read in the current UI language), prov (node factory),
  //   body (complete stored body or ''), excerpt, quote, terms, changed (the stored document moved under us)}
  const fullBodyOf = doc => {
    const body = typeof doc?.body === 'string' ? doc.body.trim() : '';
    return body && doc.has_body && doc.body_sha256 && doc.body_kind !== 'excerpt' ? body : '';
  };
  const hostOf = value => { try { return new URL(value).hostname; } catch { return ''; } };
  // The document read by id is still the row it was picked from: id, language, and every service, article, tenant and
  // exact URL the row carries. A field the row lacks is not checked; one it has must match.
  const sameDoc = (doc, row) => Boolean(doc) && String(doc.id) === String(row.id) && plain(doc.lang).toUpperCase() === plain(row.lang).toUpperCase() &&
    ['service','article_id','tenant'].every(k => !plain(row[k]) || plain(doc[k]) === plain(row[k])) &&
    (!allowedUrl(row.url) || allowedUrl(doc.url) === allowedUrl(row.url));
  // open: accordions open on a narrow screen; info: open source-detail disclosures. Both survive a re-render.
  const readerView = entries => ({entries, left:entries[0]?.key || '', right:entries[1]?.key || '',
    open:new Set(entries.slice(0,1).map(e => e.key)), info:new Set()});
  // The reviewed quote is marked only where it occurs verbatim in the body; otherwise the body is plain text.
  function readerBody(entry) {
    const region = make('div',undefined,'original-body lr-body');
    region.tabIndex = 0; region.setAttribute('role','region'); region.setAttribute('aria-label',t('wb.original.region',entry.lang || entry.title));
    if (entry.lang) region.lang = entry.lang.toLowerCase();
    const at = entry.quote ? entry.body.indexOf(entry.quote) : -1;
    if (at >= 0) {
      const edge = key => Object.assign(make('span',t(key),'visually-hidden'),{lang:ui});
      region.append(document.createTextNode(entry.body.slice(0,at)),edge('lr.quoteStart'),make('mark',entry.quote,'lr-quote'),
        edge('lr.quoteEnd'),document.createTextNode(entry.body.slice(at+entry.quote.length)));
    } else if (entry.terms) markText(region,entry.body,state.drawerTerm);
    else region.textContent = entry.body;
    return region;
  }
  // Dates, identity and hashes stay folded so the body comes first; the fact cards above already show the excerpts.
  function readerInfo(entry, view, quoteAbsent) {
    const box = make('details',undefined,'disclose lr-info'), facts = entry.meta ? entry.meta().filter(Boolean) : [];
    box.append(make('summary',t('lr.info')));
    if (facts.length) box.append(partsLine('p',facts,'row-meta'));
    if (entry.prov) box.append(entry.prov());
    if (quoteAbsent) box.append(make('p',t('lr.quoteAbsent'),'hint'));
    box.open = view.info.has(entry.key);
    box.addEventListener('toggle',() => { if (box.open) view.info.add(entry.key); else view.info.delete(entry.key); });
    return box;
  }
  // brief leaves out the language and title an accordion summary already shows.
  function readerPane(entry, view, brief) {
    const pane = make('div',undefined,'lr-pane');
    if (!brief) {
      const head = make('div',undefined,'lr-head'), title = make('h4',entry.title || t('ref.untitled'),'row-title');
      head.append(make('span',entry.lang || '—','audit-lang'),title,make('span',t(entry.body ? 'lr.full' : 'metaOnly'),'tag'));
      if (entry.lang && entry.title) title.lang = entry.lang.toLowerCase();
      pane.append(head);
    }
    const region = entry.body ? readerBody(entry) : null, mark = region?.querySelector('mark.lr-quote');
    const tools = make('div',undefined,'lr-tools');
    tools.append(readerInfo(entry,view,Boolean(region && !mark && entry.quote)));
    if (mark) {
      const jump = make('button',t('lr.jump'),'subtle compact'); jump.type = 'button';
      jump.addEventListener('click',() => {
        region.scrollTop = Math.max(0,mark.offsetTop-24);
        region.focus({preventScroll:true}); region.scrollIntoView({block:'nearest'});
      });
      tools.append(jump);
    }
    pane.append(tools);
    if (region) pane.append(region);
    else if (entry.changed) pane.append(make('p',t('lr.changed'),'signal'));
    else {
      pane.append(make('p',t(entry.excerpt ? 'lr.excerptOnly' : 'wb.original.unavailable'),'missing-evidence lr-missing'));
      if (entry.excerpt) { const q = make('blockquote',entry.excerpt,'source-quote'); if (entry.lang) q.lang = entry.lang.toLowerCase(); pane.append(q); }
    }
    if (entry.url) {
      const link = make('a',t('drawer.link'),'doc-link');
      link.href = entry.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
      link.setAttribute('aria-label',listText([t('drawer.link'),entry.lang,entry.title]));
      pane.append(link);
    } else pane.append(make('p',t('ref.noLink'),'hint'));
    return pane;
  }
  function langReader(view, note) {
    const entries = view.entries, root = make('div',undefined,'lang-reader');
    if (note) root.append(make('p',t(note),'hint'));
    if (!entries.length) { root.append(make('p',t('audit.noSources'),'muted')); return root; }
    if (entries.length < 2) root.append(make('p',t('lr.single'),'hint'));
    const stack = make('div',undefined,'lr-stack');
    stack.append(...entries.map(entry => {
      const item = make('details',undefined,'disclose lr-item'), summary = make('summary'), title = make('span',entry.title || t('ref.untitled'),'lr-sum-title');
      if (entry.lang && entry.title) title.lang = entry.lang.toLowerCase();
      summary.append(make('span',entry.lang || '—','audit-lang'),title,make('span',t(entry.body ? 'lr.full' : 'metaOnly'),'tag'));
      item.open = view.open.has(entry.key);
      item.addEventListener('toggle',() => { if (item.open) view.open.add(entry.key); else view.open.delete(entry.key); });
      item.append(summary,readerPane(entry,view,true));
      return item;
    }));
    // Wide screens: one column per side. A side offers every edition except the one the other side shows.
    const pair = make('div',undefined,'lr-pair'), cols = make('div',undefined,'lr-cols'), sides = entries.length > 1 ? ['left','right'] : ['left'];
    const slots = {}, selects = {}, other = side => view[side === 'left' ? 'right' : 'left'];
    const fill = side => {
      const select = selects[side];
      if (!select) return;
      select.replaceChildren(...entries.map(e => {
        const option = new Option(listText([e.lang || '—',e.title,e.body ? '' : t('metaOnly')]),e.key);
        option.disabled = e.key === other(side); return option;
      }));
      select.value = view[side];
    };
    const show = side => slots[side].replaceChildren(readerPane(entries.find(e => e.key === view[side]) || entries[0],view,false));
    for (const side of sides) {
      const col = make('div',undefined,'lr-col');
      col.setAttribute('role','group'); col.setAttribute('aria-label',t('lr.'+side));
      if (entries.length > 2) {
        const label = make('label',undefined,'lr-pick'), select = make('select');
        label.append(make('span',t('lr.'+side)),select); selects[side] = select; col.append(label);
        select.addEventListener('change',() => { view[side] = select.value; sides.forEach(fill); show(side); });
      }
      slots[side] = make('div',undefined,'lr-slot'); col.append(slots[side]); cols.append(col);
    }
    if (sides.length > 1) {
      const swap = make('button',t('lr.swap'),'subtle compact'); swap.type = 'button';
      swap.addEventListener('click',() => { [view.left,view.right] = [view.right,view.left]; sides.forEach(side => { fill(side); show(side); }); });
      const bar = make('div',undefined,'lr-bar'); bar.append(swap); pair.append(bar);
    }
    sides.forEach(side => { fill(side); show(side); });
    pair.append(cols);
    root.append(stack,pair);
    return root;
  }
  // The stored public document behind one audited edition, or null. An exact official URL in the same service and
  // language wins. Otherwise the article ID must match in that service and language on the same host or tenant and
  // stand alone, so another tenant's edition of the same article is never shown. Digests are not compared: the
  // snapshot hash and the stored body hash use different conventions. Returns {doc} or {doc:null, changed}.
  async function auditStoredDoc(src, snap) {
    const lang = plain(src.lang).toUpperCase(), title = plain(src.title), service = plain(snap.service);
    if (!state.online || !title || !lang) return {doc:null};
    const url = allowedUrl(src.url), article = plain(src.article_id) || plain(snap.article_id), tenant = plain(src.tenant) || plain(snap.tenant);
    const same = d => Boolean(d) && plain(d.lang).toUpperCase() === lang && (!service || plain(d.service) === service);
    try {
      const p = new URLSearchParams({q:title.slice(0,120),service,lang,doc_type:'',drift_only:'0',stale_only:'0'});
      const found = list((await request('api/search?'+p))?.items).filter(same);
      let hit = url ? found.find(d => allowedUrl(d.url) === url) : null;
      if (!hit && article) {
        const near = found.filter(d => plain(d.article_id) === article && (!tenant || plain(d.tenant) === tenant) && (!url || hostOf(d.url) === hostOf(url)));
        hit = near.length === 1 ? near[0] : null;
      }
      if (!hit) return {doc:null};
      const doc = (await request('api/doc/'+safeId(hit.id)))?.doc;
      if (!doc) return {doc:null};
      // A reload between the search and this read must not put another article under this source heading.
      return same(doc) && sameDoc(doc,hit) ? {doc} : {doc:null, changed:true};
    } catch { return {doc:null}; }
  }
  async function auditEntry(src, snap, at) {
    const found = await auditStoredDoc(src,snap), doc = found.doc, body = fullBodyOf(doc);
    return {key:'src'+at, lang:plain(src.lang).toUpperCase(), title:plain(src.title), url:allowedUrl(src.url) || (doc ? allowedUrl(doc.url) : ''),
      meta:() => [plain(src.tenant),plain(snap.service),plain(src.article_id) || plain(snap.article_id),body ? t('wb.original.stored') : '',
        body && doc.updated_at ? t('lr.docUpdated',formatTime(doc.updated_at)) : ''],
      prov:() => provenanceList(src), body, excerpt:'', quote:typeof src.quote === 'string' ? src.quote.trim() : '', changed:Boolean(found.changed)};
  }
  async function loadAuditOriginals() {
    const snap = state.audit?.snapshot, box = $('auditOriginalBody'), key = plain(snap?.id);
    if (!snap || box.dataset.loaded === key) return;
    box.dataset.loaded = key;
    box.replaceChildren(make('p',t('searching'),'hint'));
    const entries = await Promise.all(auditSourceList(snap).map((src,at) => auditEntry(src,snap,at)));
    // A response for an earlier selected source version is dropped.
    if (box.dataset.loaded !== key) return;
    state.auditReader = {...readerView(entries), key};
    renderAuditOriginals();
  }
  function renderAuditOriginals() {
    const view = state.auditReader, box = $('auditOriginalBody');
    if (view && view.key === box.dataset.loaded) box.replaceChildren(langReader(view,'lr.auditNote'));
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
        tally(ev.result_count) == null ? '' : t('audit.trace.results',ev.result_count)].filter(Boolean);
      if (meta.length) li.append(partsLine('p',meta,'row-meta'));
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
  // Misses in the sample are printed before any rate, so a 0% false positive rate is never read alone.
  function renderAuditSummary() {
    const sum = savedProof('audit_summary');
    hidden('auditSummaryBlock',!sum);
    if (!sum) return;
    const count = value => tally(value) == null ? t('notMeasured') : String(value);
    const stamp = formatTime(sum.computed_at);
    text('auditSummaryAt',stamp ? t('audit.batch.computedAt',stamp) : '');
    const coverage = [['eligible',sum.eligible],['completed',sum.completed],['unresolved',sum.unresolved],
      ['beforeAlerts',sum.before_alerts],['afterAlerts',sum.after_alerts]];
    // Language versions are printed only when the exported summary carries the figure.
    const versions = tally(sum.versions) ?? tally(sum.corpus?.versions);
    if (versions != null) coverage.splice(1,0,['versions',versions]);
    $('auditCoverage').replaceChildren(...coverage.map(([key,value]) => factRow(t('audit.batch.'+key),count(value))));
    // The reviewer is named from the exported labeler; a labeler without a label here is printed as sent.
    const labeler = plain(sum.labeler), labelerKey = 'audit.batch.labeler.'+labeler;
    fillParts('auditSampleSize',[labeler ? t('audit.batch.labeler',Array.isArray(dictionary[labelerKey]) ? t(labelerKey) : labeler) : '',
      labeler ? t('audit.batch.reviewedCount',count(sum.reviewed)) : t('audit.batch.reviewed',count(sum.reviewed)),
      tally(sum.sampled) != null ? t('audit.batch.sampled',sum.sampled) : '']);
    const metrics = sum.metrics && typeof sum.metrics === 'object' ? sum.metrics : null;
    const table = $('auditMetrics');
    table.replaceChildren();
    hidden('auditMetrics',!metrics); hidden('auditMetricsNone',Boolean(metrics));
    const side = key => metrics && metrics[key] && typeof metrics[key] === 'object' ? metrics[key] : {};
    const misses = ['before','after'].map(key => {
      const m = side(key), tp = tally(m.tp), fn = tally(m.fn);
      return tp == null || fn == null ? null : make('li',t('audit.batch.missLine',t('audit.batch.'+key),tp,tp+fn,fn));
    }).filter(Boolean);
    $('auditMisses').replaceChildren(...misses); hidden('auditMisses',!misses.length);
    if (!metrics) return;
    const before = side('before'), after = side('after'), head = table.createTHead().insertRow();
    for (const key of ['metric','before','after']) {
      const th = make('th',t('audit.batch.'+key)); th.scope = 'col'; head.append(th);
    }
    const body = table.createTBody();
    const rows = [...['tp','fn','fp','tn'].map(key => [key,m => count(m[key])]),
      ['fpr',m => auditRate(m.fpr,m.fp,m.tn)],['ffr',m => auditRate(m.flagged_false_rate,m.fp,m.tp)]];
    for (const [key,cell] of rows) {
      const row = body.insertRow(), th = make('th',t('audit.batch.'+key));
      th.scope = 'row'; row.append(th,make('td',cell(before)),make('td',cell(after)));
      if (key === 'fn') row.dataset.miss = '';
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
      listText([plain(ev.source_id),/^[a-f0-9]{16,}$/i.test(hash) ? hash.slice(0,12)+'…' : hash]) || '—','mono-id');
    if (hash) version.lastChild.title = hash;
    facts.append(factRow(t('audit.delivery.fact.channel'),listText([channelName(ev.channel),plain(ev.target)]) || '—'),
      factRow(t('audit.delivery.fact.actor'),plain(ev.actor) || '—'),factRow(t('audit.delivery.fact.at'),formatTime(ev.at) || '—'),
      version,factRow(t('audit.delivery.fact.reason'),plain(ev.reason) || '—'));
    li.append(head,facts);
    return li;
  }
  // The AI tone preview belongs to one approved reply on one stored source: the review id plus the snapshot id.
  function auditReplyKey() {
    const review = state.audit?.review, reply = state.auditReply;
    return review && review.status === 'applied' && reviewBasis(review) !== 'JA' && reply && reply.id === review.id ?
      [review.id,plain(state.audit.snapshot?.id)].join('|') : '';
  }
  // Fact zone: every stored language edition of the same article together, in JA, EN, ZH-TW order. JA and EN keep the A
  // and B roles the basis mark looks for, only when both are present. The separate FAQ is another document, so it sits
  // apart as one folded line below and is never shown as a further edition. On a narrow screen only the first edition
  // starts open; any number can be opened.
  function renderAuditSources(snap, pair) {
    const sources = auditSourceList(snap), key = plain(snap.id);
    if (state.auditFold?.key !== key) state.auditFold = {key, open:new Map()};
    const wide = window.matchMedia('(min-width: 40rem)').matches;
    const roleOf = src => { const lang = plain(src.lang).toUpperCase(); return pair && lang === 'JA' ? 'A' : pair && lang === 'EN' ? 'B' : ''; };
    const flag = src => typeof src.has_recommendation === 'boolean' ? t(src.has_recommendation ? 'audit.recYes' : 'audit.recNo') : '';
    const grid = make('div',undefined,'audit-compare');
    grid.append(...(sources.length ? sources.map((src,at) => auditCard(src,{role:roleOf(src) || 'variant',flag:flag(src),
      key:'src'+at+':'+plain(src.lang).toUpperCase(),open:wide || at === 0})) : [make('p',t('audit.noSources'),'muted')]));
    $('auditSources').replaceChildren(grid);
    renderAuditReference(snap.reference && typeof snap.reference === 'object' ? snap.reference : null);
    hidden('auditLegend',!grid.querySelector('mark.audit-diff-mark'));
  }
  // The reference FAQ, folded to one line. Opened, it shows the FAQ's whole condition text (scope_quote) exactly as
  // stored, or its stored quote when no condition text was sent; nothing is shortened or added.
  function renderAuditReference(reference) {
    hidden('auditSupportBlock',!reference);
    const head = $('auditRefTitle'), lang = plain(reference?.lang);
    text('auditRefLang',lang.toUpperCase()); hidden('auditRefLang',!lang);
    head.textContent = reference ? plain(reference.title) || t('ref.untitled') : '';
    if (lang && plain(reference?.title)) head.lang = lang.toLowerCase(); else head.removeAttribute('lang');
    if (!reference) { $('auditSupport').replaceChildren(); return; }
    const scope = [reference.scope_quote, reference.quote].find(v => typeof v === 'string' && v.trim());
    const nodes = [make('p',t('audit.ref.note'),'hint')];
    if (scope) {
      const quote = make('blockquote',scope.trim(),'source-quote audit-ref-quote');
      if (lang) quote.lang = lang.toLowerCase();
      nodes.push(quote);
    } else nodes.push(make('p',t('ref.noSnip'),'hint'));
    nodes.push(make('p',t('audit.updated',formatTime(sourceUpdated(reference)) || t('audit.prov.none')),'row-meta audit-updated'));
    const tools = make('div',undefined,'audit-src-tools'), info = make('details',undefined,'disclose audit-src-info');
    info.append(make('summary',t('audit.srcInfo')),provenanceList(reference,true));
    keepOpen(info,'info:reference',false);
    tools.append(info);
    const href = allowedUrl(reference.url);
    if (href) {
      const link = make('a',t('drawer.link'),'doc-link');
      link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer';
      link.setAttribute('aria-label',t('drawer.link')+': '+(plain(reference.title) || t('ref.untitled')));
      tools.append(link);
    } else tools.append(make('p',t('ref.noLink'),'hint'));
    nodes.push(tools);
    $('auditSupport').replaceChildren(...nodes);
  }
  // Team rule zone: snapshot.policy as sent. It is a configurable team proposal, never shown as company policy.
  function policyValue(value) {
    if (typeof value === 'string' || typeof value === 'number') return squash(value);
    if (Array.isArray(value)) return listText(value.map(policyValue));
    if (value && typeof value === 'object') { try { return JSON.stringify(redact(value)); } catch { return ''; } }
    return '';
  }
  function renderAuditPolicy(snap) {
    const p = snap.policy && typeof snap.policy === 'object' && !Array.isArray(snap.policy) ? snap.policy : null;
    const rows = p ? ['preset','rule','severity','rationale'].map(key => [key,policyValue(p[key])]).filter(([,value]) => value) : [];
    if (p && typeof p.configurable === 'boolean') rows.push(['configurable',t(p.configurable ? 'audit.policy.configurableYes' : 'audit.policy.configurableNo')]);
    const nodes = rows.map(([key,value]) => factRow(t('audit.policy.'+key),value,key === 'preset' ? 'mono-id' : undefined));
    // The key difference is the excerpt the server marked, listed only for editions whose stored quote contains it,
    // the same test that draws the yellow mark. Nothing is derived for an edition without one.
    const gaps = auditSourceList(snap).map(src => {
      const quote = typeof src.quote === 'string' ? src.quote.trim() : '', excerpt = diffExcerpt(src), lang = plain(src.lang).toUpperCase();
      return lang && excerpt && quote.includes(excerpt) ? [lang,excerpt] : null;
    }).filter(Boolean);
    if (gaps.length) {
      const row = make('div'), dd = make('dd');
      for (const [lang,excerpt] of gaps) {
        const chars = Array.from(excerpt), item = make('span',lang+' ','audit-gap'), quote = make('q',chars.length > 80 ? chars.slice(0,80).join('')+'…' : excerpt);
        quote.lang = lang.toLowerCase(); item.append(quote); dd.append(item);
      }
      row.append(make('dt',t('audit.policy.gap')),dd); nodes.push(row);
    }
    // What the common-provision check in the head covers, and what it does not.
    if (typeof snap.control_match === 'boolean') nodes.push(factRow(t('audit.sum.common'),t('audit.sum.commonScope',auditSourceList(snap).length)));
    // The rule signature the snapshot was checked under, as sent; the same value scopes an exception.
    const signature = plain(snap.policy_signature);
    if (signature) nodes.push(hashRow(t('audit.scope.signature'),signature));
    $('auditPolicy').replaceChildren(...nodes);
    hidden('auditPolicy',!nodes.length); hidden('auditPolicyEmpty',Boolean(rows.length));
    // A saved public test run is linked only when it was recorded for this same article.
    const trace = savedProof('audit_trace'), article = plain(snap.article_id);
    hidden('auditTraceLink',!trace || !article || plain(trace.article_id) !== article);
  }
  // Drafts are copied as JSON with credential-like keys and values removed. Nothing here sends anything.
  const secretKey = /token|secret|passw|authori[sz]ation|api[-_]?key|credential|cookie|session|bearer|webhook/i;
  const secretValue = /^(?:bearer\s|basic\s|xox[abprs]-|gh[pousr]_|github_pat_)|hooks\.slack\.com\/services/i;
  function redact(value, depth=0) {
    if (depth > 8) return '[…]';
    if (typeof value === 'string') return secretValue.test(value.trim()) ? '[redacted]' : value;
    if (Array.isArray(value)) return value.map(item => redact(item,depth+1));
    if (value && typeof value === 'object')
      return Object.fromEntries(Object.entries(value).map(([key,item]) => [key,secretKey.test(key) ? '[redacted]' : redact(item,depth+1)]));
    return value;
  }
  function planJson(value) {
    if (value === undefined || value === null) return '';
    try { return JSON.stringify(redact(value),null,2) || ''; } catch { return ''; }
  }
  async function copyPlanText(value, pre) {
    const token = $('auditPlan').dataset.key;
    let copied = false;
    try { await navigator.clipboard.writeText(value); copied = true; }
    catch { try { window.getSelection().selectAllChildren(pre); copied = document.execCommand('copy'); } catch {} }
    if ($('auditPlan').dataset.key !== token) return;
    $('auditPlanStatus').dataset.tone = copied ? 'ok' : 'warn';
    text('auditPlanStatus',t(copied ? 'audit.plan.copied' : 'copyManual'));
  }
  // One read-only part of a plan. Text goes in through textContent only; copy is offered only where the brief allows it.
  function planPart(key, value, opts={}) {
    const box = make('details',undefined,'disclose audit-plan-part'), pre = make('pre',value || t('audit.plan.empty'),'audit-plan-code');
    box.open = Boolean(opts.open);
    pre.tabIndex = 0; pre.setAttribute('role','region'); pre.setAttribute('aria-label',t(key));
    if (opts.lang && value) pre.lang = opts.lang;
    box.append(make('summary',t(key)),pre);
    if (opts.copy && value) {
      const button = make('button',t('audit.plan.copy',t(key)),'subtle compact'); button.type = 'button';
      button.addEventListener('click',() => copyPlanText(value,pre));
      box.append(button);
    }
    return box;
  }
  // canCopy is the reviewer gate: everyone else reads the same draft without copy buttons.
  function planView(plan, canCopy) {
    const basis = plain(plan.basis).toUpperCase(), target = plain(plan.target).toUpperCase(), lang = target.toLowerCase();
    const facts = make('dl',undefined,'facts audit-plan-facts');
    facts.append(factRow(t('audit.plan.basis'),operativeBases.includes(basis) ? t('audit.basis.'+basis) : basis || '—'),
      factRow(t('audit.plan.target'),target || '—'));
    for (const [label,field] of [['sourceUrl','source_url'],['targetUrl','target_url']]) {
      const row = make('div'), dd = make('dd'), href = allowedUrl(plan[field]);
      if (href) { const link = make('a',href,'doc-link'); link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer'; dd.append(link); }
      else dd.textContent = t('ref.noLink');
      row.append(make('dt',t('audit.plan.'+label)),dd); facts.append(row);
    }
    for (const [label,field] of [['sourceHash','source_hash'],['targetHash','target_sha256']]) {
      const hash = plain(plan[field]);
      if (hash) facts.append(hashRow(t('audit.plan.'+label),hash));
    }
    const actions = plan.actions && typeof plan.actions === 'object' && !Array.isArray(plan.actions) ? plan.actions : {};
    // Diff, hashes and generated JSON fold under the change itself. The customer reply is readable here but never
    // copyable: copying a reply waits for an applied JA guide.
    const more = make('details',undefined,'disclose audit-plan-more');
    more.append(make('summary',t('audit.prev.details')),facts,planPart('audit.plan.diff',planText(plan.diff),{copy:canCopy,open:true,lang}),
      planPart('audit.plan.before',planText(plan.before),{lang}),planPart('audit.plan.after',planText(plan.after),{lang}),
      planPart('audit.plan.reply',planText(plan.reply_text),{lang}),
      ...['revision','notification','ticket'].map(key => planPart('audit.plan.'+key,planJson(actions[key]),{copy:canCopy})));
    return [planChange(plan),more];
  }
  const planText = value => typeof value === 'string' ? value.replace(/\s+$/,'') : '';
  // What the revision does to its target edition, from the plan's before and after as sent: an empty after deletes the
  // before text, an after that starts with the before adds only what follows, anything else replaces it.
  function planShape(plan) {
    const before = planText(plan?.before), after = planText(plan?.after);
    return !before && !after ? 'empty' : !after ? 'delete' : before === after ? 'same' : before && after.startsWith(before) ? 'add' : 'replace';
  }
  // Only the changing wording is shown; the unchanged sentence stays in the folded detailed comparison. Each quote
  // scrolls on its own so a long revision never pushes the reason and save button away.
  function planChange(plan) {
    const target = plain(plan.target).toUpperCase(), lang = target.toLowerCase(), before = planText(plan.before), after = planText(plan.after);
    const shape = planShape(plan), box = make('div',undefined,'audit-change-view');
    const quote = (value, tag, cls, label) => {
      const q = make('blockquote',undefined,'source-quote '+cls); q.append(make(tag,value));
      q.tabIndex = 0; q.setAttribute('role','region'); q.setAttribute('aria-label',label);
      if (lang) q.lang = lang;
      return q;
    };
    const label = t('audit.prev.title.'+shape,target || '—');
    if (shape === 'empty') box.append(make('p',t('audit.prev.empty'),'hint'));
    else if (shape === 'delete') box.append(quote(before,'del','audit-del',label));
    else if (shape === 'same') box.append(quote(before,'span','audit-keep',label));
    else if (shape === 'add') box.append(quote(after.slice(before.length).replace(/^\s+/,''),'ins','audit-add',label));
    else {
      if (before) box.append(quote(before,'del','audit-del',t('audit.plan.before')));
      box.append(quote(after,'ins','audit-add',t('audit.plan.after')));
    }
    return box;
  }
  // The draft in the decision column: the unsaved preview for the basis selected now, placed right under the basis
  // choices, or the plan the server saved, placed under the form. A candidate text is never offered as a default draft.
  function renderAuditPlan(review, status, reviewer, basis) {
    const box = $('auditPlan'), pv = currentPreview(review,status,reviewer);
    const slot = $(pv ? 'auditPlanSlot' : 'auditStoredSlot'), block = $('auditPlanBlock');
    if (block.parentElement !== slot) slot.append(block);
    let mode = '', plan = null, key = '';
    if (pv) {
      mode = 'preview'; plan = pv.status === 'ready' ? pv.plan : null; key = [pv.token,pv.status,ui].join('|');
    } else if (review && ['revise','applied'].includes(status) && basis) {
      mode = 'stored'; plan = review.plan && typeof review.plan === 'object' && !Array.isArray(review.plan) ? review.plan : null;
      key = ['stored',plain(review.id),plain(state.audit?.snapshot?.id),status,basis,reviewer,ui].join('|');
    }
    // A missing field is incomplete data; only an explicit empty after string means deletion.
    if(plan && (typeof plan.before!=='string' || typeof plan.after!=='string'))plan=null;
    hidden('auditPlanBlock',!mode);
    if (!mode) { if (box.dataset.key) { box.dataset.key = ''; box.replaceChildren(); text('auditPlanStatus',''); } return; }
    // A short title names the target and the kind of change; the one "not saved" mark sits on the unsaved preview only.
    const titleText = plan ? t('audit.prev.title.'+planShape(plan),plain(plan.target).toUpperCase() || '—') :
      t(mode === 'preview' ? 'audit.plan.previewTitle' : 'audit.plan.storedTitle',t('audit.basis.'+(mode === 'preview' ? pv.basis : basis)));
    $('auditPlanTitle').replaceChildren(document.createTextNode(titleText+' '),...(mode === 'preview' ? [make('span',t('audit.prev.unsaved'),'tag')] : []));
    text('auditPlanNote',mode === 'preview' ? '' : t(status === 'applied' ? 'audit.plan.appliedNote' : 'audit.plan.storedNote'));
    if (box.dataset.key === key) return;
    box.dataset.key = key; text('auditPlanStatus','');
    if (plan) { box.replaceChildren(...planView(plan,reviewer)); return; }
    if (mode === 'preview' && pv.status === 'loading') { box.replaceChildren(make('p',t('working'),'hint')); return; }
    if (mode === 'preview' && pv.status === 'error') {
      const retry = make('button',t('audit.plan.retry'),'subtle compact'), again = pv.basis; retry.type = 'button';
      retry.addEventListener('click',() => previewAudit(again));
      box.replaceChildren(make('p',pv.error || t('failed'),'signal'),retry);
      return;
    }
    box.replaceChildren(make('p',t('audit.plan.missing'),'hint'));
  }
  // Judgement zone: what the reviewer recorded, kept apart from the public facts and the team rule. An exception is
  // a reviewer's record for its scope, and an inherited one shows only the earlier approved scope.
  function renderAuditJudge(review, status, reviewer, basis, legacy) {
    const inherited = Boolean(review) && (review.inherited === true || Boolean(plain(review.inherited_from)));
    const key = !review ? 'audit.judge.noReview' : ['pending','hold'].includes(status) ? (reviewer ? 'audit.judge.choose' : 'audit.judge.waiting') :
      status === 'revise' ? (legacy ? 'audit.judge.legacyRevise' : 'audit.judge.revise') :
      status === 'applied' ? (legacy ? 'audit.judge.legacy' : 'audit.judge.applied') :
      status === 'exception' ? (inherited ? 'audit.judge.inherited' : 'audit.judge.exception') :
      status === 'keep' ? 'audit.judge.keep' : status === 'stale' ? 'audit.judge.stale' : 'audit.line.unknown';
    text('auditJudgeLine',t(key,basis ? t('audit.basis.'+basis) : ''));
    // An open decision form explains itself; the line only describes the other states.
    hidden('auditJudgeLine',key==='audit.judge.choose');
    const scope = status === 'exception' && review.scope && typeof review.scope === 'object' ? review.scope : null;
    const rows = scope ? scopeRows(scope) : [];
    $('auditExceptionScope').replaceChildren(...rows);
    hidden('auditExceptionBlock',status !== 'exception');
    hidden('auditExceptionScope',!rows.length); hidden('auditExceptionScopeEmpty',Boolean(rows.length));
    renderAuditPlan(review,status,reviewer,basis);
    renderBasisMark(review,status,reviewer,basis);
  }
  // The system-set exception scope as sent: document, language editions and rule signature. Nothing is chosen here.
  const scopeRows = scope => [['service',plain(scope.service)],['article',plain(scope.article_id)],
    ['locales',list(scope.locales).map(plain).filter(Boolean).join(', ') || plain(scope.locales)],
    ['signature',plain(scope.policy_signature)]].filter(([,value]) => value)
    .map(([k,value]) => factRow(t('audit.scope.'+k),value,k === 'signature' ? 'mono-id audit-hash' : undefined));
  // The unsaved preview that belongs to the basis selected now on an open review, or null.
  function currentPreview(review, status, reviewer) {
    const pv = state.auditPreview, choice = checkedDecision();
    return review && reviewer && ['pending','hold'].includes(status) && pv && operativeBases.includes(choice) && pv.key === previewKeyFor(choice) ? pv : null;
  }
  // The basis badge sits on the exact A or B card: an unsaved one only once its draft is ready, a saved one from the
  // review record. A legacy record without a basis and a pair that is not A/B get none. Cards are rebuilt per render.
  function renderBasisMark(review, status, reviewer, basis) {
    const pv = currentPreview(review,status,reviewer), draft = pv?.status === 'ready' ? pv.basis : '';
    const saved = review && ['revise','applied'].includes(status) ? basis : '';
    const role = ({JA:'A',EN:'B'})[draft || saved];
    const card = role ? $('auditSources').querySelector('.audit-src[data-role="'+role+'"]') : null;
    if (!card) return;
    card.dataset.basis = draft ? 'draft' : 'saved';
    card.querySelector('.audit-src-head').append(make('span',t(draft ? 'audit.basisMark.draft' : 'audit.basisMark.saved'),'tag audit-basis-mark'));
  }
  // The preview anchor: the open review, the source version it was opened on, and the basis.
  function previewKeyFor(basis) {
    const env = state.audit, review = env?.review && typeof env.review === 'object' ? env.review : null;
    const id = plain(review?.id), source = plain(env?.snapshot?.id);
    return id && source && operativeBases.includes(basis) ? [id,source,basis].join('|') : '';
  }
  const checkedDecision = () => document.querySelector('input[name="auditDecision"]:checked')?.value || '';
  function clearBasis() {
    for (const id of ['auditBasisJA','auditBasisEN']) $(id).checked = false;
    state.previewSeq++; state.auditPreview = null;
  }
  // A live send needs a destination the server explicitly reports, per channel, as a configured and verified sandbox.
  // A bare true, a channel list or configured alone are generic flags and do not imply a sandbox.
  function liveDestination(env, channel) {
    const d = env?.delivery_destinations, v = d && typeof d === 'object' && !Array.isArray(d) ? d[channel] : null;
    return Boolean(v) && typeof v === 'object' && v.configured === true && v.sandbox === true;
  }
  // Opening, then the approved reply exactly as it was loaded, then closing. Nothing else goes into the preview,
  // and the preview is display-only: the one copy action is the approved draft's own button.
  const auditToneText = made => [made.opening,state.auditReply.text,made.closing].filter(Boolean).join('\n\n');
  function renderAudit() {
    const env=state.audit, snap=env?.snapshot || {}, busy=state.auditBusy;
    const review=env?.review && typeof env.review==='object' ? env.review : null;
    const status=review ? (auditStatuses.includes(review.status) ? review.status : 'unknown') : '';
    const snapState=auditSnapStates.includes(snap.state) ? snap.state : 'unavailable';
    const reviewer=auditReviewer(env), stage=auditStage(review,status);
    // An applied or decided revision without a basis is an earlier record, made before A/B bases existed.
    const basis=reviewBasis(review), pair=operativePair(snap), legacy=Boolean(review) && !basis && ['revise','applied'].includes(status);
    const statusLabel=review ? t('audit.status.'+status) : t('audit.noReview');
    hidden('auditAction',!env || state.current?.kind!=='audit');
    // The live state stays on the folded record's summary line, outside its body, and in the six-column head.
    const stateView=auditStateView(env);
    text('auditState',stateView.label);$('auditState').dataset.tone=stateView.tone;
    const reviewId=review ? plain(review.id) : '';
    text('auditId',[plain(snap.id),reviewId && reviewId!==plain(snap.id) ? t('audit.reviewId',reviewId) : ''].filter(Boolean).join(' → ') || '—');
    const role=state.load?.role, roleName=Array.isArray(dictionary[role]) ? t(role) : plain(role);
    // The header names the session and practice view; here only a view that cannot decide says so, beside the record.
    text('auditRole',!env ? '' : env.practice ? t(reviewer?'audit.rolePractice':'audit.rolePracticeView') : t(reviewer?'audit.roleReviewer':'audit.roleView',roleName));
    hidden('auditRole',!env || reviewer);
    text('auditNote',!env && state.auditError ? t('audit.unavailable')+' '+state.auditError : '');
    hidden('auditNote',Boolean(env) || !state.auditError);
    hidden('auditBody',!env);$('auditRefresh').disabled=busy;
    if(!env)return;
    // Service, article ID and state are in the six-column head; this line only says what the quotes are read from.
    text('auditScope',t('audit.archive'));
    renderAuditSources(snap,pair);
    // The full-original panel and the folded detail and FAQ lines belong to one source version; another starts closed.
    const original=$('auditOriginal');
    if(original.dataset.key!==plain(snap.id)){
      original.dataset.key=plain(snap.id);original.open=false;$('auditMore').open=false;$('auditSupportBlock').open=false;
      state.auditReader=null;$('auditOriginalBody').dataset.loaded='';$('auditOriginalBody').replaceChildren();
    }
    const reference=snap.reference && typeof snap.reference==='object' ? snap.reference : null;
    renderAuditPolicy(snap);
    // snapshot.candidate_text is shown only as the earlier record it belongs to, never as a default draft.
    const candidate=legacy && typeof snap.candidate_text==='string' ? snap.candidate_text.trim() : '';
    text('auditCandidate',candidate);hidden('auditCandidateBlock',!candidate);
    text('auditCandidateTitle',candidate ? t(status==='applied'?'audit.candidateLegacy':'audit.candidateLegacyRevise') : '');
    hidden('auditCandidateNote',status!=='applied');
    // A JA-basis revision has no JA reply step, so once applied it reads as closed.
    text('auditStepTitle',t('audit.stepTitle.'+(status==='applied' && basis==='JA' ? 'closed' : stage.current || 'closed')));
    const lineKey=!review ? 'audit.line.'+snapState : status==='pending' ? (reviewer?'':'audit.line.waiting') :
      status==='hold' ? (reviewer?'audit.line.hold':'audit.line.waiting') : status==='revise' ? (reviewer?'audit.line.revise':'audit.line.reviseWait') :
      status==='applied' ? (legacy?'audit.line.appliedLegacy':'audit.line.applied') : status==='stale' ? '' : 'audit.line.'+status;
    text('auditLine',lineKey?t(lineKey):'');hidden('auditLine',!lineKey);
    const decided=Boolean(review) && status!=='pending';
    // An exception is the reviewer's recorded reason for leaving the difference as it is, not a company policy.
    text('auditReasonLabel',t(status==='exception'?'audit.fact.exceptionReason':'audit.fact.reason'));
    text('auditReasonText',decided?plain(review.reason):'');text('auditActor',decided?plain(review.actor):'');
    text('auditBasisText',decided && ['revise','applied'].includes(status) ?
      (basis ? t('audit.choice.basis'+basis) : t('audit.basis.legacy')) : '');
    for(const id of ['auditReasonText','auditBasisText','auditActor'])$(id).parentElement.hidden=!$(id).textContent;
    hidden('auditFacts',!$('auditReasonText').textContent && !$('auditActor').textContent && !$('auditBasisText').textContent);
    // State, ID, line and the recorded reason share one folded review-record disclosure in the reading area, apart from
    // the reason typed for a new decision; the header facts already show the state.
    hidden('auditFactsBox',$('auditFacts').hidden);
    hidden('auditScan',Boolean(review));$('auditScan').disabled=busy;
    // The form is anchored to one review, state and source version. Another one starts with no basis and no draft.
    const formKey=review ? [reviewId,status,plain(snap.id)].join('|') : '';
    if($('auditForm').dataset.key!==formKey){
      $('auditForm').dataset.key=formKey;$('auditForm').reset();$('auditOtherBox').open=false;
      state.previewSeq++;state.auditPreview=null;
      // A reason typed for this review comes back after a re-render; one carried over a source change is a suggestion
      // only. No decision is ever pre-selected.
      const own=reviewId ? state.reasons.get('audit:'+reviewId) : undefined, carry=state.reasonCarry;
      let carried=false;
      if(own!==undefined)$('auditReason').value=own;
      else if(carry && reviewId && ['pending','hold'].includes(status) && carry.from!==reviewId){
        $('auditReason').value=carry.text;state.reasons.set('audit:'+reviewId,carry.text);state.reasonCarry=null;carried=true;
      }
      $('auditReasonHint').dataset.carried=carried?reviewId:'';
    }
    hidden('auditReasonHint',$('auditReasonHint').dataset.carried!==reviewId || !reviewId);
    const formOpen=reviewer && ['pending','hold'].includes(status);
    hidden('auditForm',!formOpen);$('auditDecide').disabled=busy;$('auditChoices').disabled=busy;$('auditOtherChoices').disabled=busy;
    // A and B are offered only for the operative JA/EN pair; another pair keeps exception, hold and keep.
    hidden('auditBasisChoices',!pair);hidden('auditBasisUnsupported',pair);
    if(!pair && operativeBases.includes(checkedDecision()))clearBasis();
    const choice=checkedDecision(), shown=currentPreview(review,status,reviewer);
    // Only loading and failure are announced; a ready draft speaks for itself below.
    setLive('auditPreviewLine',!shown || shown.status==='ready' ? '' :
      shown.status==='loading' ? t('audit.preview.loading',t('audit.basis.'+choice)) : t('audit.preview.failed',shown.error || t('failed')));
    $('auditPreviewLine').dataset.tone=shown?.status==='error'?'warn':'neutral';
    // Before saving, a chosen basis can be cleared again; the typed reason stays.
    hidden('auditBasisReset',!formOpen || !operativeBases.includes(choice));$('auditBasisReset').disabled=busy;
    // The other decisions stay folded; a chosen one keeps the fold open and is named on its summary line.
    const other=['exception','hold','keep'].includes(choice) ? choice : '';
    if(other)$('auditOtherBox').open=true;
    text('auditOtherChosen',other ? t('audit.choice.'+other) : '');
    hidden('auditExceptionHint',other!=='exception');hidden('auditKeepHint',other!=='keep');
    // Choosing the exception shows the read-only scope it would be recorded for: the review's own scope when sent,
    // otherwise only the audited document. Language editions and the signature are never guessed.
    const excepting=formOpen && choice==='exception';
    hidden('auditExceptionPreview',!excepting);
    $('auditExceptionPreviewScope').replaceChildren(...(!excepting ? [] : scopeRows(review.scope && typeof review.scope==='object' ?
      review.scope : {service:snap.service,article_id:snap.article_id})));
    hidden('auditApplyBlock',!reviewer || status!=='revise');$('auditApply').disabled=busy;
    // Narrow screens get an in-flow jump to the decision controls; wide screens keep them in the right column.
    hidden('auditJump',$('auditForm').hidden && $('auditApplyBlock').hidden);
    // The JA reply belongs to an applied JA guide: a basis-EN revision or an earlier record. A JA basis revises EN,
    // so the JA reply stays closed. The draft is whatever api/audit/reply returned for this review id.
    const replyOpen=status==='applied' && basis!=='JA';
    const reply=replyOpen && state.auditReply && state.auditReply.id===review.id ? state.auditReply.text : '';
    hidden('auditReplyBlock',!replyOpen);
    // One plain line on what this view can do next. It only points at controls already on screen and does nothing itself.
    const guideKey=!review ? 'guide.audit.scan' : formOpen ? 'guide.audit.decide' : reviewer && status==='revise' ? 'guide.audit.apply' :
      replyOpen ? 'guide.audit.reply' : ['applied','keep','exception'].includes(status) ? 'guide.audit.closed' : status==='stale' ? '' : 'guide.audit.view';
    text('auditGuideText',guideKey ? t(guideKey) : '');hidden('auditGuide',!guideKey);
    hidden('auditReplyLoad',Boolean(reply));$('auditReplyLoad').disabled=busy;
    hidden('auditReplyBox',!reply);$('auditReply').value=reply;
    // AI tone preview: offered only for a loaded approved reply. One made for another review or source version is dropped.
    const toneKey=reply ? auditReplyKey() : '';
    if(state.auditTone && state.auditTone.key!==toneKey)state.auditTone=null;
    if($('auditToneBlock').dataset.key!==toneKey){$('auditToneBlock').dataset.key=toneKey;text('auditToneStatus','');}
    const toneReady=Boolean(toneKey) && typeof window.DarkOpsDemo?.getTone==='function', made=toneReady ? state.auditTone : null;
    hidden('auditToneBlock',!toneReady);
    for(const input of document.querySelectorAll('input[name="auditVoice"]')){input.checked=input.value===state.auditVoice;input.disabled=state.auditToneBusy;}
    $('auditToneRun').disabled=state.auditToneBusy;
    hidden('auditToneResult',!made);
    // The source tag is what getTone reported: lines Gemini generated now, a stored Gemini generation, or the fixed
    // local backup. Only the first two are labelled as AI lines.
    text('auditToneSource',made?t('audit.tone.source.'+made.source):'');
    $('auditToneSource').dataset.source=made?made.source:'';
    $('auditToneSource').dataset.tone=made ? ({gemini:'ok',gemini_cache:'neutral',local_fallback:'warn'})[made.source] : 'neutral';
    text('auditToneReason',made && made.reason ? t('audit.tone.reason',made.reason) : '');
    const lineKind=made && made.source==='local_fallback' ? 'Local' : '';
    text('auditToneOpeningLabel',made?t('audit.tone.opening'+lineKind):'');text('auditToneClosingLabel',made?t('audit.tone.closing'+lineKind):'');
    text('auditToneOpening',made?made.opening:'');text('auditToneClosing',made?made.closing:'');
    for(const id of ['auditToneOpening','auditToneClosing'])$(id).parentElement.hidden=!$(id).textContent;
    text('auditTonePreviewLabel',made?t('audit.tone.preview',t('audit.tone.voice.'+made.voice)):'');
    $('auditTonePreview').value=made?auditToneText(made):'';
    const faq=replyOpen ? allowedUrl(reference?.url) : '';
    hidden('auditFaqLink',!faq);
    if(faq)$('auditFaqLink').href=faq;else $('auditFaqLink').removeAttribute('href');
    text('auditLock',replyOpen?'':status==='applied'?t('audit.lockedBasisJA'):t('audit.locked',statusLabel));hidden('auditLock',replyOpen);
    // The log is read-only for everyone. The dry-run button exists only for a reviewer on an applied review; the live
    // button is drawn only for a verified sandbox destination on the chosen channel, and its note only then mentions it.
    const deliveries=list(env.delivery_events).filter(item=>item && typeof item==='object');
    hidden('auditDeliveryBlock',status!=='applied' && !deliveries.length);
    hidden('auditDeliveryControls',!reviewer || status!=='applied');
    const channel=$('auditChannel').value, destination=liveDestination(env,channel);
    for(const id of ['auditChannel','auditDryRun'])$(id).disabled=busy;
    hidden('auditLiveOpen',!destination);$('auditLiveOpen').disabled=busy || !destination;
    text('auditDeliveryNote',t(destination?'audit.delivery.note':'audit.delivery.noteSim'));
    // The folded log names the newest recorded event's mode and outcome, as the server reported it.
    const when=ev=>{const at=parseTime(ev.at).getTime();return Number.isNaN(at) ? -Infinity : at;};
    const newest=deliveries.reduce((a,b)=>!a || when(b)>=when(a) ? b : a,null);
    fillParts('auditDeliveryState',newest ? [deliveryMode(newest.mode),deliveryOutcome(newest).label] : []);
    $('auditDeliveries').replaceChildren(...deliveries.map(deliveryItem));
    hidden('auditDeliveries',!deliveries.length);hidden('auditDeliveryEmpty',Boolean(deliveries.length));
    const history=list(review?.history).filter(item=>item && typeof item==='object');
    $('auditHistory').replaceChildren(...history.map(item=>{
      const key='audit.action.'+plain(item.action), li=make('li');
      li.append(make('strong',Array.isArray(dictionary[key])?t(key):plain(item.action)),
        partsLine('span',[plain(item.actor),formatTime(item.at)],'row-meta'));
      return li;
    }));
    hidden('auditHistoryBlock',!history.length);
    renderAuditJudge(review,status,reviewer,basis,legacy);
    if(state.current?.kind==='audit'){renderFlow();renderDetailHead();}
  }
  function auditStage(review, status) {
    if (!review) return {current:'scan',done:[],skipped:[]};
    // An approved exception closes the review the way keep does: nothing is applied and no reply is drafted.
    if (status === 'keep' || status === 'exception') return {current:'',done:['scan','review'],skipped:['apply','reply']};
    if (status === 'revise') return {current:'apply',done:['scan','review'],skipped:[]};
    if (status === 'applied') return {current:'reply',done:['scan','review','apply'],skipped:[]};
    return {current:'review',done:['scan'],skipped:[]};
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
      ['reverifyCurrent',listText([label(auditSnapStates,'audit.state.',info.current_state),plain(info.current_id)])]];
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
    // The reason being typed (or else the earlier recorded one) is kept as a suggestion for the re-checked review.
    const previous=info.previous && typeof info.previous==='object' ? info.previous : {};
    const typed=$('auditReason').value.trim(), earlier=typeof previous.reason==='string' ? previous.reason.trim() : '';
    if(typed || earlier)state.reasonCarry={from:plain(info.current_id)===plain(previous.id)?'':plain(previous.id),text:typed || earlier};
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
    if(reload){loadAudit(true).then(()=>loadWorkbench()).then(()=>$('auditStepTitle').focus({preventScroll:true}));return;}
    if(opener?.isConnected && !opener.disabled && opener.getClientRects().length)opener.focus();
    else $('auditStepTitle').focus({preventScroll:true});
  }
  // Every audit endpoint except reply answers with the same envelope, so each call replaces the whole view.
  // done is the feedback after success: a string, or a function of the new envelope.
  async function auditCall(path, body, done, focus) {
    if(state.auditBusy || !rolePermits('inbox'))return false;
    const opener=document.activeElement, expectedSource=plain(state.audit?.snapshot?.id);
    state.auditBusy=true;if(!state.audit)state.auditError='';
    text('auditFeedback',state.audit?t('working'):'');renderAudit();
    let ok=false, stale=null;
    try{
      const env=await request(path,body);
      if(!env || typeof env!=='object' || !env.snapshot || typeof env.snapshot!=='object')throw new Error(t('failed'));
      // Reject a mismatched decision envelope before it can reset the form or display an unverified saved plan.
      if(path==='api/audit/decision'){
        const recorded=env.review;
        if(!expectedSource || plain(env.snapshot.id)!==expectedSource || plain(recorded?.id)!==plain(body?.id) ||
          plain(recorded?.status)!==plain(body?.decision) || (body?.basis && reviewBasis(recorded)!==body.basis)){
          throw new Error(t('audit.saveMismatch'));
        }
      }
      state.audit=env;state.auditError='';ok=true;
      text('auditFeedback',typeof done==='function' ? done(env) : done || '');
    }catch(e){
      stale=e.reverify && typeof e.reverify==='object' ? e.reverify : null;
      const message=stale ? t('reverify.feedback') : e.message;
      if(state.audit)text('auditFeedback',message);else state.auditError=message;
    }finally{state.auditBusy=false;renderAudit();if(state.current?.kind==='audit')renderDetail();}
    // The dialog opens after the pane is interactive again, so closing it can hand focus back to the control that was used.
    if(stale)openReverify(stale,opener);
    if(ok && focus)$('auditStepTitle').focus({preventScroll:true});
    return ok;
  }
  const loadAudit = manual => auditCall('api/audit',undefined,manual?t('refreshed'):'');
  async function decideAudit(ev) {
    ev.preventDefault();
    const env=state.audit, review=env?.review;
    if(!review || !auditReviewer(env) || state.auditBusy)return;
    const choice=checkedDecision();
    if(!auditDecisionValues.includes(choice)){
      text('auditFeedback',t('audit.needChoice'));
      Array.from(document.querySelectorAll('input[name="auditDecision"]')).find(input=>input.getClientRects().length && !input.disabled)?.focus();
      return;
    }
    // The server requires a trimmed reason of at most 800 characters on every decision.
    const reason=$('auditReason').value.trim();
    if(!reason){text('auditFeedback',t('audit.needReason'));$('auditReason').focus();return;}
    if(reason.length>800){text('auditFeedback',t('audit.reasonTooLong'));$('auditReason').focus();return;}
    let body;
    if(operativeBases.includes(choice)){
      // A revision names its basis explicitly and is recorded only over the draft shown for this review, source version and basis.
      const pv=state.auditPreview;
      if(!operativePair(env.snapshot) || !pv || pv.key!==previewKeyFor(choice) || pv.status!=='ready'){
        text('auditFeedback',t('audit.needPreview'));$(choice==='JA'?'auditBasisJA':'auditBasisEN').focus();return;
      }
      body={id:review.id,decision:'revise',basis:choice,reason};
    } else body={id:review.id,decision:choice,reason};
    const key=state.current?.key, id=plain(review.id), source=plain(env.snapshot?.id);
    // Saving records the decision only; it never applies or sends a draft. A refused or failed request keeps the typed
    // reason and stays on this item.
    const ok=await auditCall('api/audit/decision',body,'',true);
    if(!ok)return;
    state.previewSeq++;state.auditPreview=null;
    // Only a response that records this review, on the same source version, in the state and basis asked for counts as
    // saved. Anything else keeps the reason for this review and does not move on.
    const saved=state.audit?.review;
    const matches=plain(saved?.id)===id && plain(state.audit?.snapshot?.id)===source && plain(saved?.status)===body.decision &&
      (!body.basis || reviewBasis(saved)===body.basis);
    if(!matches){
      text('auditFeedback',t(body.basis && plain(saved?.id)===id && reviewBasis(saved)!==body.basis ? 'audit.basisMismatch' : 'audit.saveMismatch'));
      renderAudit();
      return;
    }
    state.reasons.delete('audit:'+id);$('auditReason').value='';
    text('auditFeedback',t('saved'));
    // The next unfinished item opens from the refreshed queue. With none left, or no fresh queue, this item stays open.
    await loadWorkbench(key ? {advanceFrom:key} : {});
    if(state.current?.key===key)text('auditFeedback',t(state.wbError ? 'audit.savedStay' : 'audit.savedNoNext'));
    else{text('auditFeedback','');$('detailTitle').focus({preventScroll:true});}
  }
  // The unsaved draft for one basis. It runs beside auditCall and never replaces the envelope, the reason being typed or
  // the busy state. Only the newest request for the review, source version and basis selected now is shown.
  async function previewAudit(basis) {
    const env=state.audit, review=env?.review && typeof env.review==='object' ? env.review : null, key=previewKeyFor(basis);
    if(!review || !key || checkedDecision()!==basis || !auditReviewer(env) || !operativePair(env.snapshot) ||
      !['pending','hold'].includes(plain(review.status)) || !rolePermits('inbox'))return;
    const seq=++state.previewSeq, token=key+'#'+seq, opener=document.activeElement;
    state.auditPreview={key,token,basis,status:'loading'};
    renderAudit();
    let next, stale=null;
    try{
      const out=await request('api/audit/preview',{id:review.id,basis});
      const plan=out && typeof out==='object' ? out.plan : null;
      // A draft is shown only for the basis asked for and the other edition of the pair as its target.
      if(!plan || typeof plan!=='object' || Array.isArray(plan) || plain(plan.basis).toUpperCase()!==basis ||
        plain(plan.target).toUpperCase()!==({JA:'EN',EN:'JA'})[basis] ||
        typeof plan.before!=='string' || typeof plan.after!=='string')throw new Error(t('audit.plan.invalid'));
      next={key,token,basis,status:'ready',plan};
    }catch(e){
      stale=e.reverify && typeof e.reverify==='object' ? e.reverify : null;
      next={key,token,basis,status:'error',error:e.message};
    }
    if(state.auditPreview?.token!==token || previewKeyFor(checkedDecision())!==key)return;
    if(stale){
      // The source moved on: no basis stays selected, and the same re-verify dialog explains what changed.
      clearBasis();renderAudit();openReverify(stale,opener);
      return;
    }
    state.auditPreview=next;renderAudit();
  }
  async function loadAuditReply() {
    const review=state.audit?.review;
    if(!review || review.status!=='applied' || reviewBasis(review)==='JA' || state.auditBusy || !rolePermits('inbox'))return;
    // A tone preview is tied to the reply text it was made for, so it goes whenever the reply is fetched again.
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
  // Runs only from the tone button. getTone takes the selected speaker and nothing else: no typed prompt, no key.
  // What comes back is shown as a preview only; nothing here copies or sends it.
  async function makeAuditTone() {
    const key=auditReplyKey(), voice=state.auditVoice;
    if(!key || state.auditToneBusy || !auditVoices.includes(voice) || typeof window.DarkOpsDemo?.getTone!=='function')return;
    state.auditToneBusy=true;state.auditTone=null;text('auditToneStatus',t('working'));renderAudit();
    let made=null;
    try{
      const out=await window.DarkOpsDemo.getTone(voice);
      // A result is used only when it is for the speaker asked for, names a known source and has an opening or a closing.
      if(out && typeof out==='object' && out.voice===voice && auditToneSources.includes(out.source) &&
        typeof out.opening==='string' && typeof out.closing==='string' && (out.opening.trim() || out.closing.trim()))
        made={key,voice,opening:out.opening.trim(),closing:out.closing.trim(),source:out.source,reason:plain(out.reason)};
    }catch{}
    state.auditToneBusy=false;
    // A result that comes back after the review or the source moved on is dropped.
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
    if(!review || review.status!=='applied' || !auditReviewer(env) || !auditChannels.includes(channel))return;
    if(mode==='live' && !liveDestination(env,channel)){text('auditFeedback',t('audit.delivery.noDestination',channelName(channel)));return;}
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
    text('deliverySource',listText([ask.service,ask.article ? t('audit.article',ask.article) : '']) || '—');
    text('deliveryVersion',ask.version || '—');text('deliveryReview',ask.id);
  }
  function openDeliveryAsk() {
    const env=state.audit, review=env?.review, channel=$('auditChannel').value, dialog=$('deliveryDialog');
    if(!review || review.status!=='applied' || !auditReviewer(env) || state.auditBusy || !auditChannels.includes(channel) ||
      !liveDestination(env,channel) || dialog.open)return;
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
  // Policy memory: registered intended-difference exceptions, read-only. The server lists them for reviewers and HQ
  // only; an operator view shows a plain note and asks for nothing.
  const policyAllowed = () => state.online && !observer() && (state.demo ? state.viewAs !== 'bpo' : ['ops','hq'].includes(state.load?.role));
  function renderPolicyMemory() {
    const show = state.online && !observer(), box = $('policyMemoryList'), status = $('policyMemoryStatus');
    hidden('policyMemoryBlock',!show);
    if (!show) return;
    if (!policyAllowed()) { box.replaceChildren(); status.dataset.tone = 'neutral'; text('policyMemoryStatus',t('memory.noPermission')); return; }
    status.dataset.tone = state.policyError ? 'warn' : 'neutral';
    text('policyMemoryStatus',state.policyError || (!state.policy ? t('working') : state.policy.length ? '' : t('memory.empty')));
    box.replaceChildren(...list(state.policy).map(item => {
      const li = make('li'), head = make('p',undefined,'memory-head'), active = item.active !== false;
      const tag = make('span',t(active ? 'memory.active' : 'memory.inactive'),'tag'); tag.dataset.tone = active ? 'ok' : 'neutral';
      head.append(tag,make('strong',plain(item.reason) || '—'));
      li.append(head,partsLine('p',[plain(item.actor),formatTime(item.created_at)],'row-meta'));
      if (plain(item.review_id)) li.append(make('p',plain(item.review_id),'row-meta mono-id'));
      return li;
    }));
  }
  async function loadPolicyMemory() {
    if (!policyAllowed()) { renderPolicyMemory(); return; }
    const seq = ++state.policyVersion;
    renderPolicyMemory();
    try {
      const data = await request('api/policy-memory');
      if (seq !== state.policyVersion) return;
      if (!data || typeof data !== 'object' || !Array.isArray(data.items)) throw new Error(t('failed'));
      state.policy = data.items.filter(item => item && typeof item === 'object'); state.policyError = '';
    } catch(e) {
      if (seq !== state.policyVersion) return;
      state.policyError = e.message;
    }
    renderPolicyMemory();
  }
  function renderLive(){
    const live=state.live;
    const count=live?.sample_count;
    if (state.load?.role==='observer') text('metricReview',live?.event_count??'—');
    text('sampleNumber',count==null?'n=—':'n='+count);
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
      const li=make('li');li.append(partsLine('strong',['n='+e.sample_no,t(e.event)]),partsLine('span',[e.service,e.lang,formatTime(e.created_at)],'row-meta'));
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
    }catch(e){if(seq===state.liveRequest && state.pane==='library')text('sampleRunState',e.message);}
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
    fillParts('actionStats',[t('evalCount',k.total ?? 0),t('rate',k.auto_pass_rate==null?'—':k.auto_pass_rate+'%',k.trap_silence_rate==null?'—':k.trap_silence_rate+'%')]);
    const box=$('evalList');box.replaceChildren();
    hidden('actionDetail',!can('eval'));hidden('webhookDetail',!can('eval'));$('evalTitle').closest('.block').hidden=!can('eval');
    if(list(golden.items).length)box.append(make('h4',t('checks')));
    for(const row of list(golden.items)){
      const actual=row.ai_decision ?? row.actual ?? row.decision;
      const expected=row.expected_decision ?? row.expected;
      const match=row.passed ?? row.match ?? actual===expected;
      appendRecord(box,[t(match?'pass':'fail'),row.title||row.case_id||row.id||''],
        [row.service,row.lang,expected?t('expected')+' '+t(expected):'',actual?t('actual')+' '+t(actual):'']);
    }
    if(list(e?.evals).length)box.append(make('h4',t('opActions')));
    for(const row of list(e?.evals))appendRecord(box,[row.review_id || '',t(row.human_verdict),formatTime(row.created_at)],[row.notes || row.title || '']);
    if(!box.children.length)box.append(make('p',t('empty'),'muted'));
    // Owner routing is shown only with rows the backend sent to a full-view evaluator. Otherwise the heading goes too.
    const dri=$('driList'), scope=state.load?.stats?.catalogue?.scope;dri.replaceChildren();
    const driRows=can('eval') && !observer() && (scope==null || scope==='full') ?
      list(state.load?.dri_routing).filter(r=>r && typeof r==='object' && localizedOwner(r)) : [];
    hidden('driBlock',!driRows.length);
    for(const r of driRows){
      const hours=String(r.sla || '').match(/\d+/)?.[0];
      appendRecord(dri,[localizedOwner(r)],[r.code,r.channel,hours?t('demoDeadline',hours+' h'):'']);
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
    for(const id of ['copyStatus','reviewFeedback','drawerFeedback','notice','auditFeedback','auditToneStatus','auditPlanStatus','receiptStatus','wbStatus'])text(id,'');
    renderChrome();renderQueue();renderDetail();renderIntake();renderDrawer();renderEvaluation();renderDiff();renderReverify();renderDeliveryAsk();
    renderAuditTrace();renderAuditSummary();renderPolicyMemory();renderAuditOriginals();fitPanes();
    renderSources($('docs'),state.docs,'noResults');text('searchStatus',t('showing',state.docs.length));
  }
  // Practice view switch: re-renders with fewer capabilities. Nothing is requested and the server role is unchanged.
  function viewChanged() {
    const value=$('viewAs').value;
    if(!state.demo || !['','bpo','ops','hq'].includes(value)){$('viewAs').value=state.viewAs;return;}
    state.viewAs=value;state.reasonCarry=null;state.policy=null;state.policyError='';
    // A preview belongs to the view it was asked from; the form starts again with no basis selected.
    $('auditForm').dataset.key='';
    renderChrome();renderQueue();renderDetail();renderEvaluation();
    if(state.pane==='library')loadPolicyMemory();else renderPolicyMemory();
  }
  // Shortcuts act only on the inbox, never inside a form field, during IME composition, with a modifier or with a
  // dialog open. C goes through the copy button itself, so a locked or receipt-only case cannot be copied by key.
  function typingTarget(el) {
    return el instanceof Element && (el.isContentEditable || Boolean(el.closest('input,textarea,select,[contenteditable]')));
  }
  function moveSelection(step) {
    const rows = visibleItems();
    if (!rows.length) return;
    const at = rows.findIndex(item => item.key === state.current?.key);
    const next = rows[at < 0 ? 0 : Math.min(rows.length-1,Math.max(0,at+step))];
    if (next && next.key !== state.current?.key) {
      selectItem(next,{auto:true,keepView:state.view==='detail'});
      document.querySelector('#queue .queue-row[aria-current="true"]')?.focus({preventScroll:false});
    }
  }
  function toggleFull() {
    const cur = state.current;
    if (!cur) return;
    if (cur.kind === 'audit') {
      if ($('auditBody').hidden) return;
      // The full originals sit inside the folded detail section; E opens both, or closes the originals again.
      const more = $('auditMore'), box = $('auditOriginal'), open = !(more.open && box.open);
      box.open = open; if (open) more.open = true;
      box.querySelector('summary').focus({preventScroll:false});
      return;
    }
    if (!state.result) return;
    // E works on the inquiry and references, so it brings the customer view forward first.
    if (state.caseView !== 'reply') { state.caseView = 'reply'; renderInternal(state.result); }
    const reported = $('reportedBlock'), more = Array.from($('relatedRefsList').querySelectorAll('details.ref-more'));
    const panels = [...(reported.hidden ? [] : [reported]),...more];
    if (panels.length) {
      const open = !panels.some(p => p.open);
      panels.forEach(p => { p.open = open; });
      (reported.hidden ? $('evidenceBlock') : reported.querySelector('summary')).focus({preventScroll:false});
    } else $('evidence').querySelector('.doc-row')?.click();
  }
  function onKey(ev) {
    if (ev.defaultPrevented || ev.isComposing || ev.keyCode === 229 || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    if (state.pane !== 'inbox' || document.querySelector('dialog[open]') || typingTarget(ev.target)) return;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      // A focused scroll region keeps its own arrow-key scrolling.
      if (ev.target instanceof Element && ev.target.closest('.rights-scope, [role="region"]')) return;
      ev.preventDefault(); moveSelection(ev.key === 'ArrowDown' ? 1 : -1);
    } else if (ev.code === 'KeyE' && !ev.shiftKey) {
      ev.preventDefault(); toggleFull();
    } else if (ev.code === 'KeyC' && !ev.shiftKey) {
      if (state.current?.kind !== 'case' || $('copyBlock').hidden || $('copy').disabled || !$('copy').getClientRects().length) return;
      ev.preventDefault(); $('copy').click();
    }
  }
  function bind() {
    loadPaneWidths();
    $('contextOptions').open=window.matchMedia('(min-width: 64rem)').matches;
    $('uiLang').addEventListener('change',languageChanged);
    $('viewAs').addEventListener('change',viewChanged);
    for(const [key,nav] of panes)$(nav).addEventListener('click',()=>{
      showPane(key,true);
      if(key==='inbox')loadWorkbench();
      if(key==='library'){loadPolicyMemory();if($('evalBlock').open)loadEval(false);}
    });
    $('evalBlock').addEventListener('toggle',()=>{if($('evalBlock').open)loadEval(false);});
    $('policyMemoryBlock').addEventListener('toggle',()=>{if($('policyMemoryBlock').open)loadPolicyMemory();});
    for(const button of document.querySelectorAll('#queueFilters [data-filter]'))button.addEventListener('click',()=>{
      state.filter=button.dataset.filter;text('wbStatus','');renderQueue();
    });
    // Queue search. Typing only re-lists rows; the field itself is never re-rendered, so the caret and an IME
    // composition stay put. Enter opens the first listed row, ArrowDown moves to the list, Escape clears the text.
    const queueSearch=$('queueSearch');
    queueSearch.addEventListener('input',()=>{state.query=queueSearch.value;text('wbStatus','');renderQueue();});
    queueSearch.addEventListener('blur',()=>requestAnimationFrame(syncQueueSearch));
    queueSearch.addEventListener('keydown',ev=>{
      if(ev.isComposing || ev.keyCode===229 || ev.altKey || ev.ctrlKey || ev.metaKey)return;
      if(ev.key==='Escape' && queueSearch.value){ev.preventDefault();ev.stopPropagation();clearQueueSearch(false);}
      else if(ev.key==='Enter'){
        ev.preventDefault();
        const first=visibleItems()[0];
        if(first)selectItem(first,{focus:true});
      } else if(ev.key==='ArrowDown'){
        const row=document.querySelector('#queue .queue-row[aria-current="true"]') || document.querySelector('#queue .queue-row');
        if(row){ev.preventDefault();ev.stopPropagation();row.focus();}
      }
    });
    $('toAction').addEventListener('click',()=>goPane('action'));
    $('actionBack').addEventListener('click',()=>goPane('detail'));
    $('actionToQueue').addEventListener('click',()=>goPane('queue'));
    $('queueRefresh').addEventListener('click',()=>loadWorkbench());
    $('queueBack').addEventListener('click',()=>{
      state.view='queue';applyView();
      (document.querySelector('#queue .queue-row[aria-current="true"]') || $('queueTitle')).focus();
    });
    // Narrow-screen pane switch. Only the visible pane changes; the open item, form choices and typed text stay.
    for(const button of document.querySelectorAll('#paneSwitch [data-pane-view]'))button.addEventListener('click',()=>{
      state.view=button.dataset.paneView;applyView();
      const target=({queue:document.querySelector('#queue .queue-row[aria-current="true"]') || $('queueTitle'),detail:$('detailTitle'),action:$('actionTitle')})[state.view];
      target?.focus({preventScroll:true});
    });
    for(const side of Object.keys(paneSides))bindSeparator(side);
    window.addEventListener('resize',()=>requestAnimationFrame(fitPanes));
    // Customer view and internal view of the open case. Switching only shows the other part; no text moves between them.
    for(const button of document.querySelectorAll('[data-case-view]'))button.addEventListener('click',()=>{
      if(!state.result || state.current?.kind!=='case')return;
      state.caseView=button.dataset.caseView==='internal'?'internal':'reply';renderInternal(state.result);
    });
    $('nextItem').addEventListener('click',()=>{const next=state.current && nextAfter(state.current.key);if(next)selectItem(next,{focus:true});});
    document.addEventListener('keydown',onKey);
    $('auditRefresh').addEventListener('click',()=>loadAudit(true).then(()=>loadWorkbench()));
    $('auditScan').addEventListener('click',async()=>{
      if(await auditCall('api/audit/scan',{},env=>t(env.review?'audit.scanMade':'audit.scanNone'),true))loadWorkbench();
    });
    $('auditForm').addEventListener('submit',decideAudit);
    // Choosing A or B only asks for an unsaved preview. Any other choice drops the draft and any request still running.
    for(const input of document.querySelectorAll('input[name="auditDecision"]'))input.addEventListener('change',()=>{
      if(!input.checked)return;
      text('auditFeedback','');
      if(operativeBases.includes(input.value))previewAudit(input.value);
      else{state.previewSeq++;state.auditPreview=null;renderAudit();}
    });
    // Clears only the basis and its unsaved draft, including a request still running. The typed reason stays.
    $('auditBasisReset').addEventListener('click',()=>{
      if(state.auditBusy)return;
      clearBasis();text('auditFeedback','');renderAudit();
      $('auditBasisJA').focus();
    });
    // Goes to the saved trace in the library. It stays folded until the reader opens it.
    $('auditTraceLink').addEventListener('click',ev=>{
      ev.preventDefault();
      if($('auditTraceBlock').hidden)return;
      showPane('library');loadPolicyMemory();$('evalBlock').open=true;
      const summary=$('auditTraceBlock').querySelector('summary');
      summary.scrollIntoView({block:'start'});summary.focus({preventScroll:true});
    });
    $('auditJump').addEventListener('click',()=>{
      // On a narrow screen the decision controls are their own pane.
      if(!wideLayout()){state.view='action';applyView();}
      const target=$('auditStepTitle');target.scrollIntoView({block:'start'});target.focus({preventScroll:true});
    });
    $('auditChannel').addEventListener('change',renderAudit);
    $('auditReason').addEventListener('input',()=>{
      const id=plain(state.audit?.review?.id);
      if(id)state.reasons.set('audit:'+id,$('auditReason').value);
    });
    $('auditOriginal').addEventListener('toggle',()=>{if($('auditOriginal').open)loadAuditOriginals();});
    // A successful apply completes the audit; the next open item follows, and the applied reply and its AI preview
    // stay reachable under Done. A refused or re-verified apply stays where it is.
    $('auditApply').addEventListener('click',async()=>{
      const review=state.audit?.review, key=state.current?.key;
      if(review && auditReviewer(state.audit) && await auditCall('api/audit/apply',{id:review.id},t('audit.appliedOk'),true))
        loadWorkbench(key ? {advanceFrom:key} : {});
    });
    $('auditReplyLoad').addEventListener('click',loadAuditReply);$('auditReplyCopy').addEventListener('click',copyAuditReply);
    $('auditToneRun').addEventListener('click',makeAuditTone);
    for(const input of document.querySelectorAll('input[name="auditVoice"]'))input.addEventListener('change',()=>{
      if(!auditVoices.includes(input.value))return;
      // Lines made for another speaker are dropped, so the preview always belongs to the speaker shown as selected.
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
    $('intakeOpen').addEventListener('click',()=>openCaseInInbox(state.intake));
    $('reply').addEventListener('input',()=>{
      state.edits=$('reply').value;
      const d=state.result;
      if(draftEditable(d)){
        const base=draftBase(d,state.replyTone);
        if(state.edits===base)state.drafts.delete(draftKey(d));else state.drafts.set(draftKey(d),{text:state.edits,tone:state.replyTone,base});
      }
      $('copy').disabled=!state.edits.trim() || !draftEditable(d);
    });
    $('reviewReason').addEventListener('input',()=>{
      const d=state.result;
      if(d?.review_id && d.workflow_state==='pending')state.reasons.set('case:'+d.review_id,$('reviewReason').value);
    });
    $('copy').addEventListener('click',copyResult);$('refresh').addEventListener('click',()=>refreshResult());
    $('receiptCopy').addEventListener('click',copyReceipt);
    $('reanalyze').addEventListener('click',reloadIntake);
    $('handoffCopy').addEventListener('click',()=>copyHandoff('handoff'));
    for(const button of document.querySelectorAll('[data-tone-choice]'))button.addEventListener('click',()=>chooseTone(button.dataset.toneChoice));
    $('compareBanner').addEventListener('click',e=>openDiff(e.currentTarget));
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
    $('abstain').addEventListener('click',async()=>{if(await logAction('ABSTAINED'))loadWorkbench();});
    $('rejectEval').addEventListener('click',async()=>{if(await logAction('REJECTED_FALSE_POSITIVE'))loadWorkbench();});
    $('reviewForm').addEventListener('submit',ev=>ev.preventDefault());
    $('makeMemo').addEventListener('click',draftMemo);
    $('approve').addEventListener('click',e=>{e.preventDefault();decide('approve_interim');});
    $('reject').addEventListener('click',e=>{e.preventDefault();decide('reject');});
    $('searchForm').addEventListener('submit',search);
    for(const id of ['kbService','kbLocale','docType','staleOnly','driftOnly'])$(id).addEventListener('change',()=>search());
    bindLibraryTools();
    $('drawerClose').addEventListener('click',()=>$('drawer').close());
    $('drawer').addEventListener('close',()=>{state.drawerVersion++;state.drawer=null;state.drawerRef=null;state.drawerLocal=false;state.drawerReader=null;state.drawerMode='single';$('drawer').removeAttribute('data-compare');drawerOpener?.focus();});
    $('drawerCompareToggle').addEventListener('click',toggleDrawerCompare);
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
    // The priority inbox opens first. A shared watch view and an offline reader open the library.
    state.pane=state.online && !observer() ? 'inbox' : 'library';
    bind();renderChrome();applyView();renderQueue();renderDetail();renderIntake();renderAuditTrace();renderAuditSummary();renderPolicyMemory();
    if(state.pane==='inbox'){
      await loadWorkbench();
      // Without a workbench the current audit is still loaded, as before, and opened without an assumed priority.
      if(state.wbError && !entry && !state.current){await loadAudit();openAuditFallback();}
    }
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
              state.intake=report;renderIntake();await openCaseInInbox(report);restored=true;
            }
          }
        } catch { /* This browser may have started a new exercise. */ }
        if(!restored){
          const made=await analyze({preventDefault(){}});
          if(made?.review_id)try{sessionStorage.setItem(receiptKey,made.review_id);}catch{}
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
    if(observer() || (state.pane==='library' && $('evalBlock').open))await loadEval(false);
    if(state.online){
      await syncLive();
      setInterval(()=>{if(document.visibilityState==='visible')syncLive();},1400);
      window.addEventListener('focus',syncLive); window.addEventListener('storage',syncLive);
      document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')syncLive();});
    }
  }
  boot();
})();
