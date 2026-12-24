import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Send, Sparkles, AlertTriangle, RotateCcw, Database, Bot, User as UserIcon } from 'lucide-react';
import { askAssistant, type AssistantAction, type AssistantFigure, type ChatAnswer } from '../../api/assistant';
import { Badge, Button, Card, CardBody, Spinner, cn } from '../ui';
import { Markdown } from './Markdown';

interface Turn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mode?: 'ai' | 'local';
  figures?: AssistantFigure[];
  actions?: AssistantAction[];
  error?: boolean;
}

const SEVERITY_TONE: Record<string, 'danger' | 'warning' | 'neutral'> = {
  high: 'danger',
  medium: 'warning',
  low: 'neutral',
};

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export const ChatPanel: React.FC<{ opening: string; starters: string[] }> = ({ opening, starters }) => {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>(starters);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => setSuggestions(starters), [starters]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns, busy]);

  // Cancel an in-flight answer if the user navigates away
  useEffect(() => () => abortRef.current?.abort(), []);

  const send = useCallback(
    async (text: string) => {
      const question = text.trim();
      if (!question || busy) return;

      const history = turns.filter(t => !t.error).map(t => ({ role: t.role, content: t.content }));
      setTurns(prev => [...prev, { id: newId(), role: 'user', content: question }]);
      setDraft('');
      setBusy(true);

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const res = await askAssistant(question, history, controller.signal);

      if (controller.signal.aborted) return;
      setBusy(false);

      if (!res.ok || !res.data) {
        setTurns(prev => [
          ...prev,
          { id: newId(), role: 'assistant', content: res.message || 'The assistant could not answer that. Try again.', error: true },
        ]);
        return;
      }

      const answer: ChatAnswer = res.data;
      setTurns(prev => [
        ...prev,
        { id: newId(), role: 'assistant', content: answer.answer, mode: answer.mode, figures: answer.figures, actions: answer.actions },
      ]);
      if (answer.suggestions?.length) setSuggestions(answer.suggestions);
    },
    [busy, turns],
  );

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void send(draft);
    }
  };

  const reset = () => {
    abortRef.current?.abort();
    setTurns([]);
    setBusy(false);
    setSuggestions(starters);
    inputRef.current?.focus();
  };

  return (
    <Card className="flex h-[calc(100vh-16rem)] min-h-[520px] flex-col overflow-hidden">
      {/* Conversation */}
      <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-5" aria-live="polite" aria-atomic="false">
        {turns.length === 0 && (
          <div className="mx-auto max-w-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white">
                <Sparkles className="h-4 w-4" />
              </div>
              <div className="min-w-0 rounded-lg rounded-tl-none border border-line bg-slate-50/70 px-4 py-3">
                <Markdown source={opening} />
              </div>
            </div>
          </div>
        )}

        <div className="mx-auto max-w-2xl space-y-5">
          {turns.map(turn =>
            turn.role === 'user' ? (
              <div key={turn.id} className="flex items-start justify-end gap-3">
                <div className="max-w-[85%] rounded-lg rounded-tr-none bg-navy-700 px-4 py-2.5 text-sm leading-relaxed text-white">
                  {turn.content}
                </div>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-navy-50 text-navy-700">
                  <UserIcon className="h-4 w-4" />
                </div>
              </div>
            ) : (
              <div key={turn.id} className="flex items-start gap-3">
                <div
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white',
                    turn.error ? 'bg-danger' : 'bg-teal-700',
                  )}
                >
                  {turn.error ? <AlertTriangle className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                </div>

                <div className="min-w-0 flex-1 space-y-3">
                  <div
                    className={cn(
                      'rounded-lg rounded-tl-none border px-4 py-3',
                      turn.error ? 'border-danger-border bg-danger-soft' : 'border-line bg-white',
                    )}
                  >
                    <Markdown source={turn.content} />
                  </div>

                  {!!turn.figures?.length && (
                    <div>
                      <div className="mb-1.5 flex items-center gap-1.5 text-2xs font-medium uppercase tracking-wider text-muted">
                        <Database className="h-3 w-3" />
                        Figures used — read live from your data
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {turn.figures.map(f => (
                          <div key={f.label} className="rounded-md border border-line bg-slate-50/70 px-3 py-2">
                            <div className="text-2xs uppercase tracking-wide text-muted">{f.label}</div>
                            <div className="mt-0.5 text-sm font-semibold text-ink tabular">{f.value}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {!!turn.actions?.length && (
                    <div className="rounded-md border border-line bg-white">
                      <div className="border-b border-line px-3 py-2 text-2xs font-medium uppercase tracking-wider text-muted">
                        Recommended next steps
                      </div>
                      <ul className="divide-y divide-line">
                        {turn.actions.slice(0, 4).map(a => (
                          <li key={a.title} className="flex items-start gap-2.5 px-3 py-2.5">
                            <Badge tone={SEVERITY_TONE[a.severity] || 'neutral'} dot className="mt-0.5 shrink-0">
                              {a.severity}
                            </Badge>
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-ink">{a.title}</div>
                              <div className="mt-0.5 text-xs leading-relaxed text-muted">{a.detail}</div>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {turn.mode === 'local' && !turn.error && (
                    <p className="text-2xs text-muted">
                      Answered by the built-in analytics engine. Figures are exact; the wording is a template.
                    </p>
                  )}
                </div>
              </div>
            ),
          )}

          {busy && (
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white">
                <Bot className="h-4 w-4" />
              </div>
              <div className="flex items-center gap-2 rounded-lg rounded-tl-none border border-line bg-white px-4 py-3 text-sm text-muted">
                <Spinner className="h-4 w-4" />
                Reading your expense data…
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>

      {/* Composer */}
      <CardBody className="border-t border-line bg-slate-50/60 px-4 py-3 sm:px-5">
        {!!suggestions.length && !busy && (
          <div className="mb-2.5 flex flex-wrap gap-1.5">
            {suggestions.map(s => (
              <button
                key={s}
                type="button"
                onClick={() => void send(s)}
                className="cursor-pointer rounded-full border border-line bg-white px-3 py-1 text-xs text-muted transition-colors hover:border-teal-300 hover:text-teal-800"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            rows={1}
            maxLength={1200}
            placeholder="Ask about your spend, approvals, budgets or policy — or how to do something here"
            aria-label="Ask the assistant"
            className="max-h-32 min-h-[38px] flex-1 resize-y rounded-md border border-line bg-white px-3 py-2 text-sm text-ink placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
          />
          {turns.length > 0 && (
            <Button variant="ghost" size="icon" onClick={reset} title="Start a new conversation" aria-label="Start a new conversation">
              <RotateCcw />
            </Button>
          )}
          <Button onClick={() => void send(draft)} disabled={!draft.trim()} loading={busy} icon={<Send />} aria-label="Send question">
            Ask
          </Button>
        </div>
      </CardBody>
    </Card>
  );
};
