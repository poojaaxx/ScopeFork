'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowRight, Check, CheckCheck, Clipboard, FileText, GitFork, HelpCircle, LoaderCircle, LockKeyhole, MessageSquare, Plus, RotateCcw, Sparkles, Split, X } from 'lucide-react';
import { applyResolution, categories, copyBrief, copyQuestions, type Brief, type Category, type Finding } from '@/lib/brief';
import { workshopPreview, workshopRequest } from '@/lib/sample';

const labels: Record<Category, string> = { confirmed: 'Confirmed', unclear: 'Unclear', missing: 'Missing', deferred: 'Deferred', excluded: 'Excluded' };
const descriptions: Record<Category, string> = {
  confirmed: 'Explicitly requested. Ready for the launch checklist.', unclear: 'More than one interpretation. Make the choice visible.', missing: 'Details the request hasn’t settled yet.', deferred: 'For later. Kept outside the launch checklist.', excluded: 'Explicitly out of scope. Kept outside launch.',
};

export default function Home() {
  const [request, setRequest] = useState('');
  const [brief, setBrief] = useState<Brief | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retrySeconds, setRetrySeconds] = useState(0);
  const [tab, setTab] = useState<'brief' | 'questions'>('brief');
  const [notice, setNotice] = useState('');
  const [copyError, setCopyError] = useState('');
  const [replace, setReplace] = useState<'review' | 'sample' | null>(null);
  const [activeQuote, setActiveQuote] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, { reply: string; preview: string | null }>>({});
  const draftRef = useRef<HTMLElement>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (retrySeconds <= 0) return;
    const timer = setTimeout(() => setRetrySeconds(seconds => Math.max(0, seconds - 1)), 1000);
    return () => clearTimeout(timer);
  }, [retrySeconds]);

  function updateItem(id: string, patch: Partial<Finding>) {
    setBrief(current => current ? { ...current, findings: current.findings.map(i => i.id === id ? { ...i, ...patch } : i) } : null);
  }
  async function review() {
    if (retrySeconds > 0) return;
    if (!request.trim()) { setError('Paste a client request to get started.'); return; }
    setLoading(true); setError(''); setReplace(null);
    try {
      const response = await fetch('/api/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request }) });
      const data = await response.json();
      if (response.status === 429) setRetrySeconds(Math.max(1, Number(data.retryAfterSeconds) || 60));
      if (!response.ok) throw new Error(data.error || 'Analysis failed. Please retry.');
      setBrief(data as Brief); setTab('brief'); setReplyDrafts({}); setActiveQuote(null);
      draftRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not connect. Please retry.'); }
    finally { setLoading(false); }
  }
  function sample() { setRequest(workshopRequest); setBrief(workshopPreview()); setTab('brief'); setError(''); setReplace(null); setReplyDrafts({}); setActiveQuote(null); }
  async function copy(kind: 'brief' | 'questions') {
    if (!brief) return;
    setNotice('');
    try {
      await navigator.clipboard.writeText(kind === 'brief' ? copyBrief(brief) : copyQuestions(brief));
      setCopyError(''); setNotice(`${kind === 'brief' ? 'Brief' : 'Questions'} copied with your latest edits.`);
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
      noticeTimer.current = setTimeout(() => setNotice(''), 4500);
    } catch { setCopyError('Clipboard access was blocked. Allow clipboard access in your browser and try again.'); }
  }
  const count = (category: Category) => brief?.findings.filter(i => i.category === category).length ?? 0;
  const questions = brief?.findings.filter(i => i.question) ?? [];
  const openCount = questions.filter(i => !i.resolution).length;
  const priority = questions.find(i => i.id === brief?.priorityFindingId && !i.resolution) ?? questions.find(i => i.question?.kind === 'scenario' && !i.resolution) ?? questions.find(i => !i.resolution);
  const quote = activeQuote ?? priority?.quote ?? null;
  function questionCard(item: Finding, ix: number) { return <QuestionCard key={item.id} item={item} index={ix} draft={replyDrafts[item.id] ?? { reply: '', preview: null }} setDraft={value => setReplyDrafts(current => ({ ...current, [item.id]: value }))} update={patch => updateItem(item.id, patch)} approve={(reply, text) => setBrief(current => current ? applyResolution(current, item.id, reply, text) : current)}/>; }

  return <>
    <header className="topbar"><Link className="brand" href="/" aria-label="ScopeFork home"><span className="brand-icon"><GitFork size={21}/></span>ScopeFork<span className="prototype">PROTOTYPE</span></Link><span className="top-note">A little clarity before you build.<span className="status-dot"/></span></header>
    <main>
      <div className="intro"><div><div className="eyebrow"><span/> FROM REQUEST TO SHARED UNDERSTANDING</div><h1>Get on the same page<span>.</span></h1><p>Turn a client’s words into a clear brief. Catch the forks before they become rework.</p></div><div className="intro-mark" aria-hidden="true"><Split size={48} strokeWidth={1.1}/></div></div>
      <nav className="steps" aria-label="Review process"><span className="step active"><b>1</b>Bring the request</span><div/><span className={`step ${brief ? 'active' : ''}`}><b>2</b>Review the brief</span><div/><span className={`step ${brief && openCount === 0 ? 'active' : ''}`}><b>3</b>Resolve the forks</span></nav>
      <div className="workspace">
        <aside className="source-panel">
          <div className="panel-heading"><span className="section-index">01 / THE SOURCE</span><FileText size={17}/></div>
          <h2>What did the client say?</h2><p className="muted">Start with their words. A message, an email, a beautifully messy idea.</p>
          {brief && <div className="annotated-source"><div className="source-caption">ORIGINAL REQUEST · READ ONLY</div><SourceText source={brief.source} quote={quote}/><div className="margin-note"><span>↳</span>{priority ? 'This passage leaves a choice about how the feature behaves. The scenario beside it makes that choice concrete.' : 'Source evidence stays intact as you edit the draft.'}</div>{request !== brief.source && <small>The input has changed. This draft still uses the original above.</small>}</div>}
          <label className="field-label" htmlFor="request">Client request</label>
          <textarea id="request" className="request-input" value={request} maxLength={12000} disabled={loading} onChange={e => setRequest(e.target.value)} placeholder={'“Build a booking page for my workshop. There are 20 places. People should be able to join a waiting list if it fills up. Add online payments after launch.”'}/>
          <div className="input-footer"><span>Plain words welcome.</span><span>{request.length.toLocaleString()} / 12,000</span></div>
          <button className="example-button" disabled={loading} onClick={() => { setRequest(workshopRequest); setError(''); }}><Plus size={14}/>Load workshop example<ArrowDown size={13}/></button>
          <div className="privacy"><LockKeyhole size={16}/><p>Reviewing sends this request to <strong>Groq</strong>, the configured model provider. Redact confidential details first. Request text and replies are not logged by this app.</p></div>
          <button className="primary review-button" disabled={loading || retrySeconds > 0} onClick={() => brief ? setReplace('review') : void review()}>{loading ? <><LoaderCircle size={17} className="spin"/>Reviewing evidence…</> : <><Sparkles size={17}/>Review request<ArrowRight size={17}/></>}</button>
          {error && <div className="error" role="alert"><strong>Couldn’t review the request</strong><p>{error}</p><button disabled={loading || retrySeconds > 0} onClick={() => void review()}><RotateCcw size={13}/>{retrySeconds > 0 ? `Retry in ${retrySeconds}s` : 'Retry analysis'}</button></div>}
          <div className="sample-link">Just looking around? <button disabled={loading} onClick={() => brief ? setReplace('sample') : sample()}>Explore a sample draft <ArrowRight size={12}/></button><span>Fixed workshop preview · no model call</span></div>
          <div className="source-bottom"><span className="little-fork"><GitFork size={17}/></span><p>Good briefs don’t hide assumptions.<br/><strong>They make the next conversation easier.</strong></p></div>
        </aside>

        <section className="draft-panel" ref={draftRef} aria-label="Draft workspace" aria-busy={loading}>
          <div className="draft-toolbar"><div className="panel-heading"><span className="section-index">02 / THE WORKING DRAFT</span><span className="draft-tag">{brief ? 'EDITABLE DRAFT' : 'AWAITING REQUEST'}</span></div>
            <div className="tabs"><button className={tab === 'brief' ? 'selected' : ''} onClick={() => setTab('brief')}><FileText size={15}/>Draft brief</button><button className={tab === 'questions' ? 'selected' : ''} onClick={() => setTab('questions')}><MessageSquare size={15}/>Client questions<span className="tab-count">{openCount}</span></button></div>
          </div>
          {!brief ? <div className="empty-state"><div className="paper-illustration" aria-hidden="true"><div className="paper-top"><span/><GitFork size={22}/></div><div className="paper-line long"/><div className="paper-line"/><div className="paper-rule"/><div className="paper-check"><Check size={13}/><span/></div><div className="paper-check"><Check size={13}/><span/></div><div className="paper-question"><Split size={16}/> A decision worth asking.</div><div className="floating-tag"><span/>Evidence, attached.</div></div><span className="eyebrow">LESS GUESSWORK. BETTER STARTS.</span><h2>A clear brief starts here.</h2><p>Bring a request. We’ll separate what’s agreed,<br className="desktop-break"/> what’s ambiguous, and what needs a conversation.</p><div className="legend"><span><i className="green"/>Confirmed</span><span><i className="amber"/>Unclear</span><span><i className="gray"/>Missing</span></div><div className="empty-foot"><LockKeyhole size={13}/>You review every decision. Nothing gets sent to the client.</div></div> : <>
            <div className={`mode-banner ${brief.mode}`}>{brief.mode === 'sample' ? <><HelpCircle size={15}/><span><strong>Workshop preview.</strong> Fixed sample data, not live model analysis.</span></> : <><CheckCheck size={16}/><span>Model-assisted draft · {brief.model} · Evidence checked on server. Review before sharing.</span></>}</div>
            {tab === 'brief' ? <div className="draft-content"><div className="document-heading"><span className="eyebrow">PROJECT BRIEF / V0.1</span><div className="copy-actions"><button className="copy-button" onClick={() => void copy('questions')}><MessageSquare size={14}/>Copy questions</button><button className="copy-button" onClick={() => void copy('brief')}><Clipboard size={14}/>Copy brief</button></div></div>
              <label className="sr-only" htmlFor="brief-title">Brief title</label><input id="brief-title" className="title-input" value={brief.title} maxLength={140} onChange={e => setBrief({ ...brief, title: e.target.value })}/>
              <label className="field-label" htmlFor="summary">Overview <span>· edit in place</span></label><textarea id="summary" className="summary-input" value={brief.summary} onChange={e => setBrief({ ...brief, summary: e.target.value })}/>
              <div className="brief-counts"><span><i className="green"/>{count('confirmed')} confirmed</span><span><i className="amber"/>{count('unclear')} unclear</span><span><i className="gray"/>{count('missing')} missing</span></div>
              {priority && <div className="priority-decision" onMouseEnter={() => setActiveQuote(priority.quote)} onFocus={() => setActiveQuote(priority.quote)}><div className="margin-heading"><Split size={15}/><span>THE DECISION THAT CHANGES THE BUILD</span></div><p className="annotation-note">{priority.question?.kind === 'scenario' ? 'Two possible behaviors. Neither is agreed until there’s a client reply.' : 'An open detail. Ask the client directly before making it a requirement.'}</p>{questionCard(priority, questions.indexOf(priority))}</div>}
              {categories.map(category => (count(category) > 0 || category === 'confirmed') && <section key={category} className={`finding-group ${category}`} aria-label={`${labels[category]} findings`}><div className="group-heading"><h3><span className="category-icon">{category === 'confirmed' ? <Check size={13}/> : category === 'unclear' ? <Split size={13}/> : category === 'missing' ? <HelpCircle size={13}/> : <ArrowRight size={13}/>}</span>{labels[category]}<span className="count">{count(category)}</span></h3>{category === 'confirmed' && <span className="group-note">LAUNCH CHECKLIST</span>}{(category === 'deferred' || category === 'excluded') && <span className="group-note">OUTSIDE LAUNCH</span>}</div><p className="group-description">{descriptions[category]}</p>
                {brief.findings.filter(i => i.category === category).map(item => <div className="finding-card" key={item.id} onMouseEnter={() => setActiveQuote(item.quote)} onFocus={() => setActiveQuote(item.quote)}><div className="finding-line">{category === 'confirmed' && <Check size={16} className="check-marker"/>}<label className="sr-only" htmlFor={item.id}>{labels[category]} wording: {item.text}</label><textarea id={item.id} className="finding-input" value={item.text} rows={2} onChange={e => updateItem(item.id, { text: e.target.value })}/></div>
                  {item.quote ? <blockquote><span>CLIENT’S WORDS</span>“{item.quote}”</blockquote> : <div className="to-confirm">To be confirmed{item.verification === 'unverified' && ' · Evidence not verified'}</div>}
                  <p className="reasoning">{item.reasoning}</p>
                  {item.resolution && <div className="approved-reply"><CheckCheck size={14}/><div><strong>Client clarification · approved</strong><p>“{item.resolution.reply}”</p></div></div>}
                  {item.question && !item.resolution && <button className="decision-link" onClick={() => { setTab('questions'); draftRef.current?.scrollIntoView({ behavior: 'smooth' }); }}><Split size={13}/>Explore this decision<ArrowRight size={13}/></button>}
                </div>)}{count(category) === 0 && <p className="muted">No confirmed launch requirements yet.</p>}
              </section>)}
              <div className="document-footer"><span>YOUR REVIEW, YOUR CALL.</span><p>Edits stay in this tab until you copy them. Refreshing clears the draft.</p><button className="copy-button" onClick={() => void copy('brief')}><Clipboard size={14}/>Copy brief</button></div>
            </div> : <div className="questions-content"><div className="document-heading"><span className="eyebrow">03 / RESOLVE THE FORKS</span><button className="copy-button" onClick={() => void copy('questions')}><Clipboard size={14}/>Copy questions</button></div><h2>Ask about the difference.</h2><p className="muted">A practical choice, not another vague question. Edit before sharing, then bring the client’s reply back here.</p>{questions.length === 0 && <div className="no-questions"><CheckCheck size={26}/><h3>No scenario questions to ask.</h3><p>Check the Missing section for any details still to confirm.</p></div>}{questions.map(questionCard)}<div className="privacy reply-privacy"><LockKeyhole size={15}/><p>Client replies stay in this browser tab. Preview uses the reply verbatim; it does not call the model. Copy questions to share them yourself.</p></div></div>}
          </>}
        </section>
      </div>
      <footer className="site-footer"><span className="footer-brand"><GitFork size={15}/>ScopeFork</span><span>Clear scope. Fewer surprises.</span><span>Built for the conversation before the work.</span></footer>
    </main>
    <div className="toast-region" role="status" aria-live="polite">{notice && <div className="toast"><CheckCheck size={17}/>{notice}</div>}</div>{copyError && <div className="copy-error" role="alert">{copyError}<button onClick={() => setCopyError('')} aria-label="Dismiss clipboard error"><X size={16}/></button></div>}
    {replace && <div className="modal-backdrop"><div className="modal" role="dialog" aria-modal="true" aria-labelledby="replace-title"><h2 id="replace-title">Start a fresh draft?</h2><p>{replace === 'sample' ? 'The sample will replace the current request and draft.' : 'A successful new analysis will replace this draft.'} Copy your current work first if you want to keep it.</p><div className="modal-actions"><button autoFocus className="copy-button" onClick={() => setReplace(null)}>Keep editing</button><button className="primary" onClick={() => replace === 'sample' ? sample() : void review()}>Start fresh<ArrowRight size={15}/></button></div></div></div>}
  </>;
}

function QuestionCard({ item, index, update, approve, draft, setDraft }: { item: Finding; index: number; update: (patch: Partial<Finding>) => void; approve: (reply: string, text: string) => void; draft: {reply: string; preview: string | null}; setDraft: (value: {reply: string; preview: string | null}) => void }) {
  const { reply, preview } = draft;
  const setReply = (reply: string) => setDraft({ ...draft, reply });
  const setPreview = (preview: string | null) => setDraft({ ...draft, preview });
  const question = item.question!;
  return <article className={`question-card ${item.resolution ? 'resolved' : ''}`}><div className="question-kicker"><span>{question.kind === 'scenario' ? 'FORK' : 'DIRECT QUESTION'} {String(index + 1).padStart(2, '0')}</span><span>{item.resolution ? 'RESOLVED' : 'NEEDS A DECISION'}</span></div>
    <label className="field-label" htmlFor={`question-${item.id}`}>{question.kind === 'scenario' ? 'Scenario question' : 'Question for the missing detail'}</label><textarea id={`question-${item.id}`} className="scenario-input" value={question.scenario} disabled={!!item.resolution} onChange={e => update({ question: { ...question, scenario: e.target.value } })}/>
    {item.quote && <blockquote><span>BASED ON</span>“{item.quote}”</blockquote>}
    {question.kind === 'scenario' && <div className="options">{question.options.map((option, ix) => <label className="option" key={ix}><span>{String.fromCharCode(65 + ix)}</span><textarea rows={2} aria-label={`Option ${String.fromCharCode(65 + ix)} for fork ${index + 1}`} value={option} disabled={!!item.resolution} onChange={e => update({ question: { ...question, options: question.options.map((o, n) => n === ix ? e.target.value : o) } })}/></label>)}<div className="option other"><span>↳</span>Or tell us another approach.</div></div>}
    {item.resolution ? <div className="resolution"><CheckCheck size={18}/><div><strong>Clarification approved</strong><p>“{item.resolution.reply}”</p><p className="muted">Only this decision was added to Confirmed. Its original quote is preserved.</p></div></div> : <><div className="reply-header"><MessageSquare size={15}/><h4>Bring back the client’s answer</h4></div><label className="sr-only" htmlFor={`reply-${item.id}`}>Client reply for fork {index + 1}</label><textarea id={`reply-${item.id}`} className="reply-input" value={reply} maxLength={4000} disabled={preview !== null} onChange={e => setReply(e.target.value)} placeholder="Paste their reply — including a different approach…"/>
    {preview === null ? <button className="preview-button" disabled={!reply.trim()} onClick={() => setPreview(reply)}>Preview change<ArrowRight size={14}/></button> : <div className="change-preview"><span className="eyebrow">PROPOSED CHANGE · NOT APPLIED</span><p>Move only this decision to Confirmed. Approve only if the reply settles it; otherwise go back and clarify.</p><div className="before-after"><span>BEFORE · {labels[item.category]}</span><p>{item.text}</p><span>AFTER · CONFIRMED</span></div><label className="field-label" htmlFor={`proposal-${item.id}`}>Proposed checklist wording</label><textarea id={`proposal-${item.id}`} value={preview} onChange={e => setPreview(e.target.value)}/><p className="retained-note">The original quote, exact client reply, and all other edits will be preserved. Replies stay in this tab; no model call.</p><div className="preview-actions"><button className="copy-button" onClick={() => setPreview(null)}>Back to reply</button><button className="primary" disabled={!preview.trim()} onClick={() => approve(reply, preview.trim())}><Check size={15}/>Approve & apply</button></div></div>}</>}
  </article>;
}

function SourceText({ source, quote }: { source: string; quote: string | null }) {
  const at = quote ? source.indexOf(quote) : -1;
  return <p className="source-words">{at >= 0 && quote ? <>{source.slice(0, at)}<mark>{quote}</mark>{source.slice(at + quote.length)}</> : source}</p>;
}
