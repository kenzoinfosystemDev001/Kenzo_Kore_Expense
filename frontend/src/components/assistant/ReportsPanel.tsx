import React, { useState } from 'react';
import { FileText, Download, Copy, Check, Clock } from 'lucide-react';
import { generateReport, type GeneratedReport, type ReportDefinition } from '../../api/assistant';
import { Button, Card, CardBody, CardHeader, EmptyState, Input, Spinner, cn, formatDate } from '../ui';
import { Markdown } from './Markdown';

const todayIso = () => new Date().toISOString().slice(0, 10);

export const ReportsPanel: React.FC<{ reports: ReportDefinition[] }> = ({ reports }) => {
  const [selected, setSelected] = useState<string>(reports[0]?.id || 'executive');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [report, setReport] = useState<GeneratedReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const rangeInvalid = !!from && !!to && from > to;

  const run = async (type: string) => {
    if (rangeInvalid) return;
    setSelected(type);
    setBusy(true);
    setError('');
    const res = await generateReport(type, { from: from || undefined, to: to || undefined });
    setBusy(false);
    if (!res.ok || !res.data) {
      setError(res.message || 'The report could not be generated.');
      setReport(null);
      return;
    }
    setReport(res.data);
  };

  const copy = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report.markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Your browser blocked copying. Select the text and copy it manually.');
    }
  };

  const download = () => {
    if (!report) return;
    const stamp = report.generatedAt.slice(0, 10);
    const blob = new Blob([`# ${report.title}\n\nGenerated ${stamp} · ${report.period.label}\n\n${report.markdown}\n`], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kenzo-${report.type}-report-${stamp}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
      {/* Picker */}
      <div className="space-y-4">
        <Card>
          <CardHeader title="Choose a report" description="Every figure is read from your live data at the moment you generate it." icon={<FileText />} />
          <CardBody className="space-y-1.5">
            {reports.map(r => (
              <button
                key={r.id}
                type="button"
                onClick={() => void run(r.id)}
                disabled={busy || rangeInvalid}
                className={cn(
                  'w-full cursor-pointer rounded-md border px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                  selected === r.id && report ? 'border-teal-600 bg-teal-50' : 'border-line bg-white hover:border-slate-300 hover:bg-slate-50',
                )}
              >
                <div className="text-sm font-medium text-ink">{r.title}</div>
                <div className="mt-0.5 text-xs leading-relaxed text-muted">{r.description}</div>
              </button>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Date range" description="Leave both empty to cover every claim on record." icon={<Clock />} />
          <CardBody className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="report-from" className="mb-1 block text-2xs font-medium uppercase tracking-wide text-muted">
                  From
                </label>
                <Input id="report-from" type="date" value={from} max={to || todayIso()} onChange={e => setFrom(e.target.value)} />
              </div>
              <div>
                <label htmlFor="report-to" className="mb-1 block text-2xs font-medium uppercase tracking-wide text-muted">
                  To
                </label>
                <Input id="report-to" type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} />
              </div>
            </div>
            {rangeInvalid && <p className="text-xs text-danger-strong">The start date must not be later than the end date.</p>}
            {(from || to) && (
              <Button variant="ghost" size="sm" onClick={() => { setFrom(''); setTo(''); }}>
                Clear range
              </Button>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Output */}
      <Card className="min-h-[420px]">
        {busy ? (
          <CardBody className="flex h-full min-h-[420px] flex-col items-center justify-center gap-3 text-sm text-muted">
            <Spinner className="h-5 w-5" />
            Reading your data and writing the report…
          </CardBody>
        ) : error ? (
          <CardBody className="pt-5">
            <div className="rounded-md border border-danger-border bg-danger-soft px-4 py-3 text-sm text-danger-strong">{error}</div>
          </CardBody>
        ) : report ? (
          <>
            <CardHeader
              title={report.title}
              description={`${report.scope === 'ORGANIZATION' ? 'Organisation-wide' : 'Your own claims'} · ${report.period.label} · generated ${formatDate(
                report.generatedAt,
              )}`}
              actions={
                <>
                  <Button variant="secondary" size="sm" icon={copied ? <Check /> : <Copy />} onClick={() => void copy()}>
                    {copied ? 'Copied' : 'Copy'}
                  </Button>
                  <Button variant="secondary" size="sm" icon={<Download />} onClick={download}>
                    Download
                  </Button>
                </>
              }
            />
            <CardBody>
              <Markdown source={report.markdown} />
            </CardBody>
          </>
        ) : (
          <CardBody className="flex h-full min-h-[420px] items-center justify-center pt-5">
            <EmptyState
              icon={<FileText />}
              title="Pick a report to generate"
              description="Reports are written from the numbers in your database — no estimates, no sample data."
            />
          </CardBody>
        )}
      </Card>
    </div>
  );
};
