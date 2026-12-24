import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles, MessageSquare, FileText, Wallet, Clock, ShieldAlert, TrendingUp, TrendingDown } from 'lucide-react';
import { useApp } from '../AppContext';
import { getAssistantSnapshot, getAssistantStatus, type AssistantStatus, type InsightSnapshot } from '../api/assistant';
import { Alert, Badge, Card, CardBody, LoadingState, PageHeader, StatCard, cn, formatINR } from './ui';

/** "1 claim" / "4 claims". */
const plural = (count: number, singular: string, pluralForm = `${singular}s`) => `${count} ${count === 1 ? singular : pluralForm}`;
import { ChatPanel } from './assistant/ChatPanel';
import { ReportsPanel } from './assistant/ReportsPanel';

type Tab = 'chat' | 'reports';

/** The assistant's first message, written from the viewer's real figures. */
const openingLine = (s: InsightSnapshot | null, name: string): string => {
  if (!s) return `Hello ${name.split(' ')[0]} — ask me anything about your expense data or how to get something done here.`;
  const t = s.totals;
  const org = s.scope === 'ORGANIZATION';
  if (!t.claimCount) {
    return [
      `Hello ${name.split(' ')[0]} — I am the Kenzo Kore assistant.`,
      '',
      org
        ? 'There are no expense claims in the system yet, so there is nothing to analyse. Once claims start coming in I can report on spend, approvals, budgets and policy breaches with exact figures.'
        : 'You have not filed a claim yet. Once you do, I can tell you exactly where your money is and what needs fixing. Ask me how to create a claim to get started.',
    ].join('\n');
  }
  return [
    `Hello ${name.split(' ')[0]} — here is where ${org ? 'the organisation' : 'your spend'} stands right now.`,
    '',
    `- **${formatINR(t.claimedAmount)}** claimed across **${plural(t.claimCount, 'claim')}**`,
    `- **${formatINR(t.approvedAmount)}** approved, **${formatINR(t.pendingAmount)}** still waiting on ${plural(t.pendingCount, 'decision')}`,
    t.approvalRatePct === null
      ? `- No claim has been decided yet`
      : `- Approval rate **${t.approvalRatePct}%** across ${plural(t.approvedCount + t.rejectedCount, 'decided claim')}`,
    '',
    'Every number I give you is read from this database when you ask — I do not estimate. What would you like to know?',
  ].join('\n');
};

export const AssistantView: React.FC = () => {
  const { currentUser } = useApp();
  const [tab, setTab] = useState<Tab>('chat');
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  const [snapshot, setSnapshot] = useState<InsightSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [statusRes, snapshotRes] = await Promise.all([getAssistantStatus(), getAssistantSnapshot()]);
      if (cancelled) return;
      setLoading(false);
      if (statusRes.ok && statusRes.data) setStatus(statusRes.data);
      if (snapshotRes.ok && snapshotRes.data) setSnapshot(snapshotRes.data);
      else setError(snapshotRes.message || 'Could not load your figures.');
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const starters = useMemo(() => {
    if (!snapshot) return ['What is my current position?', 'What needs my attention?'];
    const out: string[] = [];
    if (snapshot.totals.pendingCount) out.push(`What is holding up the ${plural(snapshot.totals.pendingCount, 'pending claim')}?`);
    if (snapshot.byCategory.length) out.push(`Why is ${snapshot.byCategory[0].category} our biggest category?`);
    if (snapshot.scope === 'ORGANIZATION') out.push('Which departments are closest to their budget?');
    out.push('Show me every compliance problem right now');
    out.push(`How does ${snapshot.thisMonth.label} compare with ${snapshot.lastMonth.label}?`);
    return out.slice(0, 5);
  }, [snapshot]);

  const name = currentUser?.name || 'there';
  const opening = openingLine(snapshot, name);

  const momUp = (snapshot?.monthOverMonth.approvedChangeAmount ?? 0) >= 0;
  const complianceCount =
    (snapshot?.policy.violations.length || 0) +
    (snapshot?.dataQuality.possibleDuplicates.pairs || 0) +
    (snapshot?.dataQuality.missingReceipt.count || 0);

  const reports = status?.reports || [];

  if (loading) return <LoadingState label="Reading your expense data…" />;

  return (
    <div className="space-y-5">
      <PageHeader
        title={
          <span className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-teal-700 text-white">
              <Sparkles className="h-4 w-4" />
            </span>
            AI Assistant
          </span>
        }
        description={
          snapshot
            ? `${snapshot.scope === 'ORGANIZATION' ? 'Organisation-wide view' : 'Your own claims'} · figures read live from ${plural(
                snapshot.totals.claimCount,
                'claim',
              )}`
            : 'Ask questions and generate reports from your live expense data.'
        }
        actions={
          status && (
            <Badge tone={status.aiEnabled ? 'teal' : 'neutral'} dot title={status.note}>
              {status.aiEnabled ? status.model : 'Analytics engine'}
            </Badge>
          )
        }
      />

      {error && <Alert tone="danger" title="Could not load your figures">{error}</Alert>}

      {status && !status.aiEnabled && (
        <Alert tone="info" title="Running on the built-in analytics engine">
          Answers and reports are complete and the figures are exact, but the wording comes from templates rather than a language model. Set{' '}
          <code className="rounded bg-white/60 px-1 py-0.5 text-[0.85em]">OPEN_ROUTER_API_KEY</code> on the server for conversational answers.
        </Alert>
      )}

      {/* Live figures the assistant is working from */}
      {snapshot && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Total claimed"
            value={formatINR(snapshot.totals.claimedAmount)}
            hint={`${plural(snapshot.totals.claimCount, 'claim')} · average ${formatINR(snapshot.totals.averageClaim)}`}
            icon={<Wallet />}
          />
          <StatCard
            label="Awaiting decision"
            value={formatINR(snapshot.totals.pendingAmount)}
            hint={
              snapshot.pendingAging.averageAgeDays === null
                ? plural(snapshot.totals.pendingCount, 'claim')
                : `${plural(snapshot.totals.pendingCount, 'claim')} · ${snapshot.pendingAging.averageAgeDays} days average wait`
            }
            icon={<Clock />}
          />
          <StatCard
            label={`Approved in ${snapshot.thisMonth.label}`}
            value={formatINR(snapshot.thisMonth.approvedAmount)}
            hint={`${momUp ? '+' : '−'}${formatINR(Math.abs(snapshot.monthOverMonth.approvedChangeAmount))} vs ${snapshot.lastMonth.label}`}
            icon={momUp ? <TrendingUp /> : <TrendingDown />}
          />
          <StatCard
            label="Needs review"
            value={`${complianceCount}`}
            hint={`${plural(snapshot.policy.violations.length, 'policy breach', 'policy breaches')} · ${plural(
              snapshot.dataQuality.possibleDuplicates.pairs,
              'duplicate',
            )} · ${snapshot.dataQuality.missingReceipt.count} missing receipts`}
            icon={<ShieldAlert />}
          />
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 border-b border-line">
        {([
          { id: 'chat' as const, label: 'Ask', icon: MessageSquare },
          { id: 'reports' as const, label: 'Reports', icon: FileText },
        ]).map(t => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative flex cursor-pointer items-center gap-2 px-4 py-2.5 text-sm font-medium transition-colors',
                active ? 'text-teal-800' : 'text-muted hover:text-ink',
              )}
            >
              <Icon className="h-4 w-4" />
              {t.label}
              {active && <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-t bg-teal-700" aria-hidden />}
            </button>
          );
        })}
      </div>

      {tab === 'chat' ? (
        <ChatPanel opening={opening} starters={starters} />
      ) : reports.length ? (
        <ReportsPanel reports={reports} />
      ) : (
        <Card>
          <CardBody className="pt-5 text-sm text-muted">No reports are available for your role.</CardBody>
        </Card>
      )}
    </div>
  );
};
