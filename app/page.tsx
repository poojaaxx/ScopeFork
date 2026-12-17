'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, CheckCheck, Clipboard, FileText, GitFork, HelpCircle, LoaderCircle, LockKeyhole, MessageSquare, RotateCcw, Sparkles, Split, X } from 'lucide-react';
import { undoDecision, undoImpact, sourceQuotes, applyResolution, categories, copyBrief, copyQuestions, ensureNextActions, openQuestions, priorityQuestion, resolutionTarget, reviewerChecks, type Brief, type Category, type Finding } from '@/lib/brief';
import { workshopPreview, workshopRequest } from '@/lib/sample';
import { ensureHandover } from '@/lib/handover';
import { guardConflicts } from '@/lib/conflicts';
import { basicReview } from '@/lib/basic-review';
import { retryAfterSeconds } from '@/lib/retry';

const labels: Record<Category, string> = { confirmed: 'Confirmed', unclear: 'Unclear', missing: 'Missing', deferred: 'Deferred', excluded: 'Excluded' };
const descriptions: Record<Category, string> = {
  confirmed: 'Explicitly requested. Ready for the launch checklist.', unclear: 'An open interpretation. Ask before choosing how to build it.',
  missing: 'Not specified yet. Ask the client or review the evidence.', deferred: 'For later. Outside the launch checklist.', excluded: 'Explicitly out of scope. Outside launch.',
};
type Entry = 'own' | 'example' | 'conflict' | 'preview';
type ReplyDraft = { reply: string; preview: string | null; open: boolean };

// Server markup cannot accept input until React owns the controlled fields.
const subscribeReady = () => () => {};
const clientReady = () => true;
const serverReady = () => false;
export default function Home() {
  const ready = useSyncExternalStore(subscribeReady, clientReady, serverReady);
  const [request, setRequest] = useState('');
  const [brief, setBrief] = useState<Brief | null>(null);
  const [entry, setEntry] = useState<Entry>('own');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastAttempt, setLastAttempt] = useState({ source: '', example: false });
  const [retrySeconds, setRetrySeconds] = useState(0);
  const [tab, setTab] = useState<'brief' | 'questions' | 'history'>('brief');
  const [notice, setNotice] = useState('');
  const [copyError, setCopyError] = useState('');
  const [replace, setReplace] = useState<Entry | 'live' | null>(null);
  const [pendingLive, setPendingLive] = useState<Brief | null>(null);
  const [rateLimited, setRateLimited] = useState(false);
  const [activeQuote, setActiveQuote] = useState<string | null>(null);
  const [focusedFindingId, setFocusedFindingId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, ReplyDraft>>({});
  const [approvedId, setApprovedId] = useState<string | null>(null);
  const [reviewVersion, setReviewVersion] = useState(0);
  const draftRef = useRef<HTMLElement>(null);
  const basicHeadingRef = useRef<HTMLHeadingElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [undoId, setUndoId] = useState<string | null>(null);
  const undoDialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (undoId) undoDialogRef.current?.showModal(); else undoDialogRef.current?.close(); }, [undoId]);
  const activeRun = useRef(0);
  const liveController = useRef<AbortController | null>(null);
  const retryUntil = useRef(0);
  useEffect(() => () => { activeRun.current++; liveController.current?.abort(); }, []);
  const hasWork = !!brief || !!request.trim();
  useEffect(() => {
    if (!hasWork) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasWork]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (retrySeconds <= 0) return;
    const timer = setTimeout(() => setRetrySeconds(seconds => Math.max(0, seconds - 1)), 1000);
    return () => clearTimeout(timer);
  }, [retrySeconds]);
  useEffect(() => {
    if (!reviewVersion) return;
    (brief?.mode === 'basic' ? basicHeadingRef.current : draftRef.current)?.focus({ preventScroll: true });
    draftRef.current?.scrollIntoView({ behavior: 'instant', block: 'start' });
  }, [reviewVersion, brief?.mode]);
  useEffect(() => {
    if (replace) dialogRef.current?.showModal(); else dialogRef.current?.close();
  }, [replace]);
  useEffect(() => {
    if (approvedId && tab === 'brief') focusFinding(approvedId);
  }, [approvedId, tab]);

  function focusFinding(id: string) {
    const target = document.getElementById(`finding-${id}`);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function updateItem(id: string, patch: Partial<Finding>) {
    setBrief(current => current ? { ...current, findings: current.findings.map(item => item.id === id ? { ...item, ...patch, ...(patch.text !== undefined ? { reviewerEdited: true } : {}) } : item) } : null);
  }
  function showDraft(data: Brief, nextEntry: Entry) {
    dialogRef.current?.close();
    setPendingLive(null);
    setBrief(ensureHandover(guardConflicts({ ...data, findings: ensureNextActions(data.findings) }))); setUndoId(null); setEntry(nextEntry); setTab('brief');
    setReplyDrafts({}); setActiveQuote(null); setFocusedFindingId(null); setApprovedId(null); setReviewVersion(version => version + 1);
  }
  async function review(source: string, example = false, retrying = false) {
    if (!source.trim()) { setLastAttempt({ source: '', example }); setError('Paste a client request to get started.'); document.getElementById('request')?.focus(); return; }
    if (retrying && (loading || Date.now() < retryUntil.current)) return;
    const run = ++activeRun.current;
    liveController.current?.abort();
    const controller = new AbortController(); liveController.current = controller;
    setLastAttempt({ source, example }); setError(''); setReplace(null); setNotice('');
    // Make the editable workspace available before waiting for any provider.
    if (!retrying) showDraft(basicReview(source), example ? 'example' : 'own');
    if (Date.now() < retryUntil.current) { setLoading(false); setRateLimited(true); return; }
    setLoading(true); setRateLimited(false);
    try {
      const response = await fetch('/api/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request: source }), signal: controller.signal });
      const data = await response.json();
      if (run !== activeRun.current) return;
      if (response.status === 429) {
        const bodyDelay = Number(data.retryAfterSeconds);
        const headerDelay = retryAfterSeconds(response.headers.get('Retry-After') ?? (Number.isFinite(bodyDelay) && bodyDelay > 0 ? String(bodyDelay) : null));
        const delay = Math.max(headerDelay, Number.isFinite(bodyDelay) ? Math.ceil(bodyDelay) : 0);
        retryUntil.current = Date.now() + delay * 1000;
        setRetrySeconds(delay);
        setRateLimited(true);
        return;
      }
      if (!response.ok) throw new Error(data.error || 'Analysis failed. Please retry.');
      setRateLimited(false);
      setPendingLive(ensureHandover(guardConflicts(data as Brief)));
      setNotice('Live review ready. Inspect it when you are ready; your draft is unchanged.');
    } catch (e) { if (run === activeRun.current && !controller.signal.aborted) setError(e instanceof Error ? e.message : 'Could not connect. Your draft is still here. Please retry.'); }
    finally { if (run === activeRun.current) setLoading(false); }
  }
  function start(nextEntry: Entry) {
    if (brief) { setReplace(nextEntry); return; }
    launch(nextEntry);
  }
  function launch(nextEntry: Entry) {
    setReplace(null);
    if (nextEntry === 'preview') { activeRun.current++; liveController.current?.abort(); setLoading(false); showDraft(workshopPreview(), 'preview'); setRateLimited(false); setError(''); setNotice('Fixed workshop preview loaded. No model call was made.'); }
    else void review(nextEntry === 'conflict' ? workshopRequest.replace('There are 20 places.', 'The workshop has 20 places.') + ' The same workshop has 30 places.' : nextEntry === 'example' ? workshopRequest : request, nextEntry !== 'own');
  }
  async function copy(kind: 'brief' | 'questions') {
    if (!brief) return;
    setNotice('');
    try {
      await navigator.clipboard.writeText(kind === 'brief' ? copyBrief(brief) : copyQuestions(brief));
      setCopyError(''); setNotice(`${kind === 'brief' ? 'Brief' : 'Questions'} copied with your latest edits.`);
    } catch { setCopyError('Clipboard access was blocked. Allow clipboard access in your browser and try again.'); }
  }
  function approve(id: string, reply: string, text: string) {
    const targetId = brief ? resolutionTarget(brief, id)?.id : id;
    setBrief(current => current ? applyResolution(current, id, reply, text) : current);
    setTab('brief'); setApprovedId(targetId ?? id); setNotice('Client reply approved. The changed checklist item is in Confirmed; your other edits are preserved.');
  }
  const undoRecord = brief?.history?.find(record => record.id === undoId);
  function confirmUndo() {
    if (!brief || !undoId || !undoRecord) return;
    const questionId = undoRecord.questionId;
    setBrief(current => current ? undoDecision(current, undoId) : current);
    const impact = undoImpact(brief, undoId);
    const decisionIds = new Set(impact.map(record => record.id));
    const resetIds = new Set([...impact.map(record => record.questionId), ...brief.findings.filter(item => item.parentDecisionId && decisionIds.has(item.parentDecisionId)).map(item => item.id)]);
    setReplyDrafts(current => Object.fromEntries(Object.entries(current).filter(([id]) => !resetIds.has(id))));
    setApprovedId(null); setUndoId(null); setTab('questions');
    setNotice('Decision undone. Its question is open; unrelated edits and decisions are preserved.');
    requestAnimationFrame(() => document.getElementById('question-' + questionId)?.focus());
  }
  const count = (category: Category) => brief?.findings.filter(item => item.category === category).length ?? 0;
  const questions = brief?.findings.filter(item => item.question && (item.resolution || item.category === 'unclear' || item.category === 'missing')) ?? [];
  const open = brief ? openQuestions(brief) : [];
  const checks = brief ? reviewerChecks(brief) : [];
  const priority = brief ? priorityQuestion(brief) : undefined;
  const focusedFinding = brief?.findings.find(item => item.id === focusedFindingId);
  const quote = focusedFinding ? focusedFinding.quote : activeQuote ?? priority?.quote ?? null;
  const allSettled = !!brief && open.length === 0 && checks.length === 0;
  const approved = brief?.findings.find(item => item.id === approvedId);
  function questionCard(item: Finding, index: number) {
    return <QuestionCard key={item.id} item={item} target={brief ? resolutionTarget(brief, item.id) : undefined} index={index} draft={replyDrafts[item.id] ?? { reply: '', preview: null, open: false }}
      setDraft={value => setReplyDrafts(current => ({ ...current, [item.id]: value }))} update={patch => updateItem(item.id, patch)} approve={(reply, text) => approve(item.id, reply, text)}/>;
  }
  const copyButton = (className = 'copy-button') => <button className={className} onClick={() => void copy('brief')}><Clipboard size={14}/>Copy brief</button>;
  const settledMessage = <div className="settled-state"><CheckCheck size={22}/><div><h3>{brief?.findings.length ? 'No open decisions in this draft.' : 'No findings in this draft.'}</h3><p>{brief?.findings.length ? 'Review the confirmed checklist, then copy your brief. You can still edit every finding.' : 'Review the source or try a more detailed request. You can still copy this draft.'}</p>{!brief?.findings.length && <button className="copy-button" onClick={() => document.getElementById('request')?.focus()}>Edit request</button>}</div>{copyButton('primary')}</div>;

  return <>
    <header className="topbar"><Link className="brand" href="/" aria-label="ScopeFork home"><span className="brand-icon"><GitFork size={21}/></span>ScopeFork<span className="prototype">PROTOTYPE</span></Link><span className="top-note">A little clarity before you build.<span className="status-dot"/></span></header>
    <main>
      <div className="intro"><div><div className="eyebrow"><span/> FROM REQUEST TO SHARED UNDERSTANDING</div><h1>Get on the same page<span>.</span></h1><p>Turn a client’s words into a clear brief. Catch the forks before they become rework.</p></div><div className="intro-mark" aria-hidden="true"><Split size={48} strokeWidth={1.1}/></div></div>
      <nav className="steps" aria-label="Review process"><span className="step active"><b>1</b>Bring the request</span><div/><span className={`step ${brief ? 'active' : ''}`}><b>2</b>Review the brief</span><div/><span className={`step ${allSettled ? 'active' : ''}`}><b>3</b>Resolve the forks</span></nav>
      <div className="workspace">
        <aside className="source-panel">
          <div className="panel-heading"><span className="section-index">01 / THE SOURCE</span><FileText size={17}/></div>
          <h2>What did the client say?</h2><p className="muted">Paste their request, or try a live review of the workshop example.</p>
          {brief && <div className="annotated-source"><div className="source-caption">ORIGINAL REQUEST · READ ONLY</div><SourceText source={brief.source} quote={quote}/><div className="margin-note"><span>↳</span>{priority ? 'The highlighted passage is the evidence. The question beside it keeps the open choice visible.' : 'Source evidence stays intact as you edit the draft.'}</div>{entry !== 'own' && request && <small>Your typed request is kept below while you explore this example.</small>}{entry === 'own' && request !== brief.source && <small>The input has changed. This draft still uses the original above.</small>}</div>}
          <label className="field-label" htmlFor="request">Client request</label>
          <textarea id="request" disabled={!ready} className="request-input" value={request} maxLength={12000} onChange={e => setRequest(e.target.value)} placeholder={workshopRequest}/>
          <p className="session-note">Requests and drafts are not saved. Refreshing or closing this tab clears them. Copy your brief first.</p><div className="input-footer"><span>Your words stay here while you try the example.</span><span>{request.length.toLocaleString()} / 12,000</span></div>
          <div className="privacy"><LockKeyhole size={16}/><p>Live review actions send the reviewed request to <strong>Groq</strong>. Redact confidential details first. Request text and replies are not logged by this app.</p></div>
          <button className="primary review-button" disabled={!ready} onClick={() => start('own')}><Sparkles size={17}/>Review request<ArrowRight size={17}/></button>
          <button className="example-button live-example" disabled={!ready} onClick={() => start('example')}><Sparkles size={15}/>Try workshop example<ArrowRight size={14}/></button>
          <button className="example-button" disabled={!ready} onClick={() => start('conflict')}>Try a capacity conflict<ArrowRight size={14}/></button>
          {error && <div className="error" role="alert"><strong>{lastAttempt.source ? 'Live analysis unavailable' : 'Check the request'}</strong><p>{error}</p><p>Your input and any existing draft are still here.</p>{lastAttempt.source && <button disabled={loading || retrySeconds > 0} onClick={() => void review(lastAttempt.source, lastAttempt.example, !!brief)}><RotateCcw size={13}/>{retrySeconds > 0 ? `Retry in ${retrySeconds}s` : 'Retry analysis'}</button>}</div>}
          <div className="sample-link">Prefer to explore without a model call? <button disabled={!ready} onClick={() => start('preview')}>Explore a sample draft <ArrowRight size={12}/></button><span>Fixed workshop preview · not live analysis</span></div>
          <div className="source-bottom"><span className="little-fork"><GitFork size={17}/></span><p>Good briefs don’t hide assumptions.<br/><strong>They make the next conversation easier.</strong></p></div>
        </aside>
        <section className="draft-panel" ref={draftRef} tabIndex={-1} aria-label="Draft workspace">
          <div className="draft-toolbar"><div className="panel-heading"><span className="section-index">02 / THE WORKING DRAFT</span><span className="draft-tag">{brief ? 'EDITABLE DRAFT' : 'AWAITING REQUEST'}</span></div>
            <div className="tabs" role="tablist" aria-label="Draft views" onKeyDown={event => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return; event.preventDefault(); const views = ['brief', 'questions', 'history'] as const; const next = event.key === 'Home' ? views[0] : event.key === 'End' ? views[2] : views[(views.indexOf(tab) + (event.key === 'ArrowLeft' ? 2 : 1)) % 3]; setTab(next); document.getElementById(`${next}-tab`)?.focus(); }}><button id="brief-tab" role="tab" tabIndex={tab === 'brief' ? 0 : -1} aria-selected={tab === 'brief'} className={tab === 'brief' ? 'selected' : ''} onClick={() => setTab('brief')}><FileText size={15}/>Draft brief</button><button id="questions-tab" role="tab" tabIndex={tab === 'questions' ? 0 : -1} aria-selected={tab === 'questions'} className={tab === 'questions' ? 'selected' : ''} onClick={() => setTab('questions')}><MessageSquare size={15}/>Client questions<span className="tab-count">{open.length}</span></button><button id="history-tab" role="tab" tabIndex={tab === 'history' ? 0 : -1} aria-selected={tab === 'history'} className={tab === 'history' ? 'selected' : ''} onClick={() => setTab('history')}><RotateCcw size={15}/>Decision history</button></div>
          </div>
          {!brief ? <div className="empty-state"><div className="paper-illustration" aria-hidden="true"><div className="paper-top"><span/><GitFork size={22}/></div><div className="paper-line long"/><div className="paper-line"/><div className="paper-rule"/><div className="paper-check"><Check size={13}/><span/></div><div className="paper-check"><Check size={13}/><span/></div><div className="paper-question"><Split size={16}/> A decision worth asking.</div><div className="floating-tag"><span/>Evidence, attached.</div></div><span className="eyebrow">LESS GUESSWORK. BETTER STARTS.</span><h2>A clear brief starts here.</h2><p>Review a request. Copy the draft immediately,<br className="desktop-break"/> or clarify a decision before sharing it.</p><div className="legend"><span><i className="green"/>Confirmed</span><span><i className="amber"/>Unclear</span><span><i className="gray"/>Missing</span></div><div className="empty-foot"><LockKeyhole size={13}/>You approve every reply. Nothing is sent to the client.</div></div> : <>
            <div className={`mode-banner ${brief.mode}`}>{brief.mode === 'sample' ? <><HelpCircle size={15}/><span><strong>Workshop preview.</strong> Fixed sample data, not live model analysis.</span></> : brief.mode === 'basic' ? <><FileText size={16}/><div><h2 ref={basicHeadingRef} tabIndex={-1}>Basic review · processed in this browser</h2><p>Conservative rules, not live model analysis. Check the source before sharing.</p></div></> : <><CheckCheck size={16}/><span>Live Groq draft · {brief.model} · Model findings and source-based checks · Review the evidence before sharing.</span></>}</div>
            <p className="session-note draft-session">Only in this tab · Copy before refreshing or closing.</p>
            {(loading || rateLimited || pendingLive) && <div className="basic-recovery" aria-live="polite"><p>{pendingLive ? 'Live review ready' : loading ? <><LoaderCircle size={14} className="spin"/> Live analysis is running in the background. You can edit, answer and copy now.</> : 'Live analysis is temporarily busy. You can review and edit your request below.'}</p>{pendingLive ? <button className="copy-button" onClick={() => setReplace('live')}>Inspect live review</button> : !loading && <button className="copy-button" disabled={retrySeconds > 0} onClick={() => void review(lastAttempt.source, lastAttempt.example, true)}><RotateCcw size={13}/>Retry live analysis{retrySeconds > 0 ? ` in ${retrySeconds}s` : ''}</button>}<span>{pendingLive ? 'Your current draft, edits and approved replies stay until you approve replacing it.' : loading ? 'The basic review is yours to use while Groq checks the request.' : retrySeconds > 0 ? `Live retry available in ${retrySeconds} seconds. Editing and copying are available now.` : 'Live retry is optional. Your current draft stays until you approve replacing it.'}</span></div>}
            {tab === 'brief' ? <div className="draft-content"><div className="document-heading"><span className="eyebrow">PROJECT BRIEF / V0.1</span><div className="copy-actions">{open.length > 0 && <button className="copy-button" onClick={() => void copy('questions')}><MessageSquare size={14}/>Copy questions</button>}{copyButton('primary')}</div></div>
              <label className="sr-only" htmlFor="brief-title">Brief title</label><input id="brief-title" className="title-input" value={brief.title} maxLength={140} onChange={e => setBrief({ ...brief, title: e.target.value })}/>
              <label className="field-label" htmlFor="summary">Overview <span>· edit in place</span></label><textarea id="summary" className="summary-input" value={brief.summary} onChange={e => setBrief({ ...brief, summary: e.target.value })}/>
              <div className="brief-counts"><span><i className="green"/>{count('confirmed')} confirmed</span><span><i className="amber"/>{count('unclear')} unclear</span><span><i className="gray"/>{count('missing')} missing</span><span>{open.length} open {open.length === 1 ? 'question' : 'questions'}</span>{checks.length > 0 && <span>{checks.length} reviewer {checks.length === 1 ? 'check' : 'checks'}</span>}</div>
              {approved?.resolution && <div className="approval-receipt" aria-label="Approved change"><CheckCheck size={19}/><div><strong>Client reply approved · checklist updated</strong><p>{approved.text}</p><button onClick={() => focusFinding(approved.id)}>View changed item<ArrowRight size={13}/></button></div>{copyButton()}</div>}
              {allSettled && settledMessage}
              {priority && !priority.parentDecisionId && <div className="priority-decision" onMouseEnter={() => setActiveQuote(priority.quote)} onFocus={() => setFocusedFindingId(priority.id)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocusedFindingId(current => current === priority.id ? null : current); }}><div className="margin-heading"><Split size={15}/><span>THE DECISION THAT CHANGES THE BUILD</span></div><p className="annotation-note">{priority.question?.kind === 'scenario' ? 'Two possible behaviors. Neither is agreed until you approve a client reply.' : 'Ask directly. No answer or implementation rule has been assumed.'}</p>{questionCard(priority, questions.indexOf(priority))}</div>}
              {checks.length > 0 && <div className="reviewer-checks"><h3>{checks.length} {checks.length === 1 ? 'passage needs' : 'passages need'} your judgement</h3><p>These are not confirmed requirements or client questions. Read the source and edit or remove the passage.</p>{checks.map(item => <button key={item.id} className="copy-button" onClick={() => focusFinding(item.id)}>Review: {item.text.slice(0, 80)}<ArrowRight size={13}/></button>)}</div>}
              {categories.map(category => (count(category) > 0 || category === 'confirmed') && <section key={category} className={`finding-group ${category}`} aria-label={`${labels[category]} findings`}><div className="group-heading"><h3><span className="category-icon">{category === 'confirmed' ? <Check size={13}/> : category === 'unclear' ? <Split size={13}/> : category === 'missing' ? <HelpCircle size={13}/> : <ArrowRight size={13}/>}</span>{labels[category]}<span className="count">{count(category)}</span></h3>{category === 'confirmed' && <span className="group-note">LAUNCH CHECKLIST</span>}{(category === 'deferred' || category === 'excluded') && <span className="group-note">OUTSIDE LAUNCH</span>}</div><p className="group-description">{descriptions[category]}</p>
                {brief.findings.filter(item => item.category === category).map(item => <article className={`finding-card ${approvedId === item.id ? 'just-approved' : ''}`} id={`finding-${item.id}`} tabIndex={-1} key={item.id} onMouseEnter={() => setActiveQuote(item.quote)} onFocus={() => setFocusedFindingId(item.id)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocusedFindingId(current => current === item.id ? null : current); }}>
                  {approvedId === item.id && <div className="updated-label"><CheckCheck size={14}/>Updated checklist item</div>}
                  {item.reviewerEdited && <div className="edited-label">Reviewer wording · source unchanged</div>}
                  <div className="finding-line">{category === 'confirmed' && <Check size={16} className="check-marker"/>}<label className="sr-only" htmlFor={item.id}>{labels[category]} wording: {item.text}</label><textarea id={item.id} className="finding-input" value={item.text} rows={2} onChange={e => updateItem(item.id, { text: e.target.value })}/></div>
                  {sourceQuotes(item).length ? sourceQuotes(item).map(q => <blockquote key={q}><span>CLIENT’S WORDS</span>“{q}”</blockquote>) : <div className="to-confirm">{item.resolution ? 'Not specified in the original request' : 'To be confirmed'}{item.verification === 'unverified' && ' · Evidence not verified'}</div>}
                  {item.answerEvidence && <blockquote><span>BASED ON APPROVED CLIENT REPLY</span>“{item.answerEvidence}”</blockquote>}
                  <p className="reasoning">{item.reasoning}</p>
                  {item.resolution && <div className="approved-reply"><CheckCheck size={14}/><div><strong>Client clarification · approved</strong><p>“{item.resolution.reply}”</p></div></div>}
                  {item.resolution?.decisionId && open.filter(child => child.parentDecisionId === item.resolution!.decisionId).map(child => <div className="dependent-question" key={child.id}><h4>Follow-up to this decision</h4>{questionCard(child, questions.indexOf(child))}</div>)}
                  {item.question && !item.resolution && <button className="decision-link" onClick={() => { setTab('questions'); draftRef.current?.focus(); }}><MessageSquare size={13}/>Edit question or add a reply<ArrowRight size={13}/></button>}
                  {item.actionNote && !item.question && !item.resolution && <div className="evidence-action"><p>{item.actionNote}</p><button className="copy-button" onClick={() => { setBrief({ ...brief, findings: brief.findings.filter(finding => finding.id !== item.id) }); setNotice('Passage removed from this draft.'); }}>{item.reviewRequired ? 'Remove passage' : 'Remove suggestion'}</button></div>}
                </article>)}{count(category) === 0 && <p className="muted">No confirmed launch requirements yet. {open.length ? 'Review the open questions before sharing.' : 'Check the original request before sharing this draft.'}</p>}
              </section>)}
              <div className="document-footer"><span>YOUR REVIEW, YOUR CALL.</span><p>You can copy this draft with open questions at any time. Edits stay in this tab; refreshing clears them.</p>{copyButton()}</div>
            </div> : tab === 'history' ? <div className="questions-content decision-history"><div className="document-heading"><h2>Decision history</h2>{copyButton()}</div><p className="muted">Approvals and reversals stay in this browser tab. Undo previews the affected item before applying.</p>{!(brief.history?.length) && <p>No client decisions approved yet.</p>}{brief.history?.map(record => <article className="history-card" key={record.id}><div className="question-kicker"><span>{record.parentDecisionId ? 'FOLLOW-UP' : record.before.conflict ? 'CONFLICT' : 'CLIENT DECISION'}</span><span>{record.status === 'active' ? 'APPROVED' : 'UNDONE'}</span></div><h3>{record.question}</h3><p><strong>Exact client reply:</strong> “{record.reply}”</p><div className="before-after"><span>BEFORE</span><p>{record.before.text}</p><span>AFTER APPROVAL · AFFECTED CHECKLIST ITEM</span><p>{record.afterText}</p></div>{sourceQuotes(record.before).map(q => <blockquote key={q}>“{q}”</blockquote>)}{record.status === 'active' && <button className="copy-button" onClick={() => setUndoId(record.id)}><RotateCcw size={14}/>Undo decision</button>}</article>)}</div> : <div className="questions-content"><div className="document-heading"><span className="eyebrow">RESOLVE THE OPEN DECISIONS</span><div className="copy-actions">{open.length > 0 && <button className="copy-button" onClick={() => void copy('questions')}><Clipboard size={14}/>Copy questions</button>}{copyButton()}</div></div><h2>{open.length ? 'Ask about the difference.' : 'Your next step.'}</h2>{open.length > 0 && <p className="muted">{open.length} open {open.length === 1 ? 'question' : 'questions'}. Edit before sharing, then add the client’s reply. Only approval changes the checklist.</p>}{allSettled && settledMessage}{checks.length > 0 && <div className="reviewer-checks"><h3>Evidence needs your review</h3><p>No client question should be built on an unverified suggestion.</p><button className="copy-button" onClick={() => { setTab('brief'); requestAnimationFrame(() => focusFinding(checks[0].id)); }}>Review source and suggestions<ArrowRight size={13}/></button></div>}{questions.map(questionCard)}<div className="privacy reply-privacy"><LockKeyhole size={15}/><p>Replies stay in this browser tab. Preview uses the reply verbatim, without a model call. Copy questions to share them yourself.</p></div></div>}
          </>}
        </section>
      </div>
      <footer className="site-footer"><span className="footer-brand"><GitFork size={15}/>ScopeFork</span><span>Clear scope. Fewer surprises.</span><span>Built for the conversation before the work.</span></footer>
    </main>
    <div className="toast-region" role="status" aria-live="polite">{notice && <div className="toast"><CheckCheck size={17}/>{notice}</div>}</div>{copyError && <div className="copy-error" role="alert">{copyError}<button onClick={() => setCopyError('')} aria-label="Dismiss clipboard error"><X size={16}/></button></div>}
    <dialog ref={undoDialogRef} className="modal" aria-labelledby="undo-title" onCancel={() => setUndoId(null)}><h2 id="undo-title">Preview undo</h2>{undoRecord && brief && <><p>The question will reopen. Dependent follow-ups leave the active brief and remain in history.</p><div className="before-after"><span>CURRENT WORDING</span><p>{brief.findings.find(f => f.id === undoRecord.targetId)?.text ?? 'Item no longer in draft'}</p><span>RESTORE BEFORE APPROVAL</span><p>{undoRecord.before.text}</p></div>{brief.findings.find(f => f.id === undoRecord.targetId)?.text !== undoRecord.afterText && <p role="alert">This item was edited after approval. Undo will replace that later wording with the text shown above.</p>}<p>{undoImpact(brief, undoRecord.id).length - 1} approved dependent follow-ups will be undone. Unanswered dependent questions will also be removed.</p><div className="modal-actions"><button autoFocus className="copy-button" onClick={() => setUndoId(null)}>Cancel undo</button><button className="primary" onClick={confirmUndo}>Confirm undo</button></div></>}</dialog>
    <dialog ref={dialogRef} className="modal" aria-labelledby="replace-title" onCancel={() => setReplace(null)}><h2 id="replace-title">{replace === 'live' ? 'Inspect live review' : 'Start a fresh draft?'}</h2><p>{replace === 'live' ? 'This live candidate has not changed your draft. Replacing it will discard your edits and approved replies. Copy your current brief first, or keep editing it.' : 'A new draft will replace the current one. Your typed request stays in its field. Copy the current brief first if you want to keep your draft edits.'}</p>{replace === 'live' && pendingLive && <div className="live-candidate"><h3>{pendingLive.title}</h3><p>{pendingLive.summary}</p>{pendingLive.findings.map(item => <article key={item.id}><strong>{labels[item.category]}</strong><p>{item.text}</p>{sourceQuotes(item).length ? sourceQuotes(item).map(q => <blockquote key={q}>“{q}”</blockquote>) : <small>To be confirmed</small>}{item.question && <p>Open question: {item.question.scenario}</p>}{item.question?.options.map(option => <p key={option}>Possibility, not agreed: {option}</p>)}</article>)}</div>}<div className="modal-actions"><button autoFocus className="copy-button" onClick={() => { setReplace(null); if (pendingLive) setNotice('Live result kept for later. Your draft is unchanged.'); }}>Keep editing</button><button className="primary" onClick={() => { if (replace === 'live' && pendingLive) { showDraft(pendingLive, lastAttempt.example ? 'example' : 'own'); setPendingLive(null); setRateLimited(false); setReplace(null); } else if (replace && replace !== 'live') launch(replace); }}>{replace === 'live' ? 'Replace with live draft' : 'Start fresh'}<ArrowRight size={15}/></button></div></dialog>
  </>;
}

function QuestionCard({ item, target, index, update, approve, draft, setDraft }: { item: Finding; target?: Finding; index: number; update: (patch: Partial<Finding>) => void; approve: (reply: string, text: string) => void; draft: ReplyDraft; setDraft: (value: ReplyDraft) => void }) {
  const { reply, preview } = draft;
  const question = item.question!;
  const replyRef = useRef<HTMLTextAreaElement>(null);
  const proposalRef = useRef<HTMLTextAreaElement>(null);
  const previewOpen = preview !== null;
  useEffect(() => { if (previewOpen) proposalRef.current?.focus(); }, [previewOpen]);
  return <article className={`question-card ${item.resolution ? 'resolved' : ''}`}><div className="question-kicker"><span>{question.kind === 'scenario' ? 'FORK' : 'DIRECT QUESTION'} {String(index + 1).padStart(2, '0')}</span><span>{item.resolution ? 'APPROVED' : 'NEEDS A DECISION'}</span></div>
    <label className="field-label" htmlFor={`question-${item.id}`}>{question.kind === 'scenario' ? 'Scenario question' : 'Client question'}</label><textarea id={`question-${item.id}`} className="scenario-input" value={question.scenario} disabled={!!item.resolution} onChange={e => update({ question: { ...question, scenario: e.target.value } })}/>
    {sourceQuotes(item).length ? sourceQuotes(item).map(q => <blockquote key={q}><span>BASED ON THE ORIGINAL REQUEST</span>“{q}”</blockquote>) : <div className="to-confirm">To be confirmed · not specified in the request</div>}
    {item.answerEvidence && <blockquote><span>BASED ON APPROVED CLIENT REPLY</span>“{item.answerEvidence}”</blockquote>}
    {item.conflict && !item.resolution && <div className="conflict-choices"><span className="possibility-label">Conflicting statements · choose the client-confirmed value, or enter their correction below</span>{item.conflict.alternatives.map((text, ix) => <button key={text} className="copy-button" onClick={() => { setDraft({ reply: text, open: true, preview: null }); requestAnimationFrame(() => replyRef.current?.focus()); }}>Use statement {ix + 1}: {text}</button>)}</div>}
    <p className="question-impact"><strong>Why ask?</strong> {item.reasoning}</p>
    {question.kind === 'scenario' && <div className="options"><span className="possibility-label">Possibilities for discussion · not agreed</span>{question.options.map((option, ix) => <label className="option" key={ix}><span>{String.fromCharCode(65 + ix)}</span><textarea rows={2} aria-label={`Option ${String.fromCharCode(65 + ix)} for fork ${index + 1}`} value={option} disabled={!!item.resolution} onChange={e => update({ question: { ...question, options: question.options.map((value, n) => n === ix ? e.target.value : value) } })}/></label>)}<div className="option other"><span>↳</span>Or tell us another approach.</div></div>}
    {item.resolution ? <div className="resolution"><CheckCheck size={18}/><div><strong>Clarification approved</strong><p>“{item.resolution.reply}”</p><p className="muted">Changed checklist wording: {item.text}</p></div></div> : !draft.open && !reply && !previewOpen ? <button className="primary add-reply" onClick={() => { setDraft({ ...draft, open: true }); requestAnimationFrame(() => replyRef.current?.focus()); }}><MessageSquare size={15}/>Add client reply</button> : <div className="reply-flow"><div className="reply-header"><MessageSquare size={15}/><h4>Client reply</h4></div><p className="reply-help">Paste their answer, including another approach. Trying the example? You can type a test reply.</p><label className="sr-only" htmlFor={`reply-${item.id}`}>Client reply for question {index + 1}</label><textarea ref={replyRef} id={`reply-${item.id}`} className="reply-input" value={reply} maxLength={4000} disabled={previewOpen} onChange={e => setDraft({ ...draft, reply: e.target.value })} placeholder="Their answer — nothing changes until you approve…"/>
      {!previewOpen ? <button className="preview-button" disabled={!reply.trim()} onClick={() => setDraft({ ...draft, preview: reply })}>Preview change<ArrowRight size={14}/></button> : <div className="change-preview"><span className="eyebrow">PROPOSED CHANGE · NOT APPLIED</span><p>{target && target.id !== item.id ? 'Update this existing confirmed requirement. No extra deliverable will be added.' : 'Only this decision will move to Confirmed.'} Approve if the reply settles it; otherwise go back and clarify.</p><div className="before-after"><span>BEFORE · {labels[target?.category ?? item.category]}</span><p>{target?.text ?? item.text}</p><span>AFTER · CONFIRMED</span></div><label className="field-label" htmlFor={`proposal-${item.id}`}>Proposed checklist wording</label><textarea ref={proposalRef} id={`proposal-${item.id}`} value={preview ?? ''} onChange={e => setDraft({ ...draft, preview: e.target.value })}/><p className="retained-note">Original evidence, exact reply, and all unrelated edits will be preserved.</p><div className="preview-actions"><button className="copy-button" onClick={() => { setDraft({ ...draft, preview: null }); requestAnimationFrame(() => replyRef.current?.focus()); }}>Back to reply</button><button className="primary" disabled={!preview?.trim()} onClick={() => approve(reply, preview!.trim())}><Check size={15}/>Approve & apply</button></div></div>}
    </div>}
  </article>;
}

function SourceText({ source, quote }: { source: string; quote: string | null }) {
  const at = quote ? source.indexOf(quote) : -1;
  return <p className="source-words">{at >= 0 && quote ? <>{source.slice(0, at)}<mark>{quote}</mark>{source.slice(at + quote.length)}</> : source}</p>;
}
