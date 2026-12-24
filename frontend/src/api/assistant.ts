import { apiRequest } from './client';

/** Types mirror what backend/src/modules/assistant returns. */

export interface AssistantFigure {
  label: string;
  value: string;
}

export interface AssistantAction {
  title: string;
  detail: string;
  severity: 'high' | 'medium' | 'low' | string;
}

export interface ChatAnswer {
  answer: string;
  /** 'ai' when Claude wrote the prose, 'local' when the built-in engine did. */
  mode: 'ai' | 'local';
  figures: AssistantFigure[];
  actions: AssistantAction[];
  suggestions: string[];
  snapshotAt: string;
}

export interface ReportDefinition {
  id: string;
  title: string;
  description: string;
  adminOnly: boolean;
}

export interface AssistantStatus {
  aiEnabled: boolean;
  model: string | null;
  /** Which service wrote the prose, when one did. */
  provider: 'openrouter' | 'anthropic' | 'none';
  mode: 'ai' | 'local';
  note: string;
  reports: ReportDefinition[];
}

export interface InsightSnapshot {
  generatedAt: string;
  scope: 'ORGANIZATION' | 'INDIVIDUAL';
  viewer: { name: string; role: string; department: string | null };
  period: { from: string | null; to: string | null; label: string };
  currency: string;
  totals: {
    claimCount: number;
    claimedAmount: number;
    approvedAmount: number;
    approvedCount: number;
    pendingAmount: number;
    pendingCount: number;
    rejectedAmount: number;
    rejectedCount: number;
    reimbursedAmount: number;
    reimbursedCount: number;
    draftAmount: number;
    draftCount: number;
    returnedAmount: number;
    returnedCount: number;
    taxAmount: number;
    billableAmount: number;
    averageClaim: number;
    medianClaim: number;
    largestClaim: number;
    approvalRatePct: number | null;
    rejectionRatePct: number | null;
  };
  thisMonth: { label: string; approvedAmount: number; claimedAmount: number; claimCount: number };
  lastMonth: { label: string; approvedAmount: number; claimedAmount: number; claimCount: number };
  monthOverMonth: { approvedChangeAmount: number; approvedChangePct: number | null };
  byCategory: { category: string; count: number; amount: number; sharePct: number; averageAmount: number }[];
  byDepartment: {
    department: string;
    code: string;
    count: number;
    amount: number;
    approvedAmount: number;
    budgetLimit: number;
    budgetUsedPct: number | null;
    budgetRemaining: number;
  }[];
  pendingAging: {
    buckets: { label: string; count: number; amount: number }[];
    oldestDays: number | null;
    averageAgeDays: number | null;
    averageDecisionDays: number | null;
    oldest: { reference: string; title: string; employee: string; amount: number; status: string; ageDays: number }[];
  };
  policy: {
    configured: number;
    violations: { reference: string; employee: string; category: string; amount: number; limitAmount: number; overBy: number }[];
    violationOverageAmount: number;
  };
  dataQuality: {
    missingReceipt: { count: number; amount: number };
    missingBusinessPurpose: { count: number; amount: number };
    missingGstOnTaxed: { count: number; amount: number };
    staleDrafts: { count: number; amount: number };
    possibleDuplicates: { pairs: number; amount: number };
  };
}

export interface GeneratedReport {
  type: string;
  title: string;
  markdown: string;
  generatedAt: string;
  period: { from: string | null; to: string | null; label: string };
  scope: string;
  snapshot: InsightSnapshot;
}

export const getAssistantStatus = () => apiRequest<AssistantStatus>('/assistant/status');

export const getAssistantSnapshot = (range?: { from?: string; to?: string }) => {
  const params = new URLSearchParams();
  if (range?.from) params.set('from', range.from);
  if (range?.to) params.set('to', range.to);
  const query = params.toString();
  return apiRequest<InsightSnapshot>(`/assistant/snapshot${query ? `?${query}` : ''}`);
};

export const askAssistant = (message: string, history: { role: 'user' | 'assistant'; content: string }[], signal?: AbortSignal) =>
  apiRequest<ChatAnswer>('/assistant/chat', { method: 'POST', body: { message, history }, signal });

export const generateReport = (type: string, range?: { from?: string; to?: string }) =>
  apiRequest<GeneratedReport>('/assistant/report', { method: 'POST', body: { type, from: range?.from, to: range?.to } });
