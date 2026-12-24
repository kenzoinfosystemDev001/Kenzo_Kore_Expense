import { BadRequestException, Body, Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AssistantService, ChatTurn } from './assistant.service';
import { InsightsService } from './insights.service';
import { ReportType } from './reports.service';

const MAX_MESSAGE = 1200;
const MAX_HISTORY = 12;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

@Controller('api/v1/assistant')
@UseGuards(JwtAuthGuard)
export class AssistantController {
  constructor(
    private readonly assistant: AssistantService,
    private readonly insights: InsightsService,
  ) {}

  /** Whether conversational answers are available on this deployment. */
  @Get('status')
  status(@Req() req: any) {
    return { ...this.assistant.status(), reports: this.assistant.catalog(req.user.role) };
  }

  /** The exact figures the assistant works from, for the UI to display directly. */
  @Get('snapshot')
  snapshot(@Req() req: any, @Query('from') from?: string, @Query('to') to?: string) {
    return this.insights.buildSnapshot(toSnapshotUser(req.user), validRange(from, to));
  }

  /**
   * Chat. Rate limited well below the global ceiling: each call does a full
   * analytics pass and may call a model.
   */
  @Post('chat')
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  async chat(@Req() req: any, @Body() body: { message?: unknown; history?: unknown }) {
    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    if (!message) throw new BadRequestException('Ask a question to get an answer.');
    if (message.length > MAX_MESSAGE) throw new BadRequestException(`Keep your question under ${MAX_MESSAGE} characters.`);

    const history: ChatTurn[] = Array.isArray(body?.history)
      ? (body.history as any[])
          .filter((t) => t && (t.role === 'user' || t.role === 'assistant') && typeof t.content === 'string' && t.content.trim())
          .slice(-MAX_HISTORY)
          .map((t) => ({ role: t.role, content: String(t.content).slice(0, MAX_MESSAGE) }))
      : [];

    return this.assistant.chat(toSnapshotUser(req.user), message, history);
  }

  /** A finished, figure-for-figure report. */
  @Post('report')
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  async report(@Req() req: any, @Body() body: { type?: unknown; from?: unknown; to?: unknown }) {
    const type = typeof body?.type === 'string' ? (body.type as ReportType) : 'executive';
    const range = validRange(
      typeof body?.from === 'string' ? body.from : undefined,
      typeof body?.to === 'string' ? body.to : undefined,
    );
    return this.assistant.report(toSnapshotUser(req.user), type, range.from, range.to);
  }
}

function toSnapshotUser(user: any) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    departmentId: user.departmentId,
  };
}

function validRange(from?: string, to?: string) {
  if (from && !ISO_DATE.test(from)) throw new BadRequestException('"from" must be a date like 2026-01-31.');
  if (to && !ISO_DATE.test(to)) throw new BadRequestException('"to" must be a date like 2026-01-31.');
  if (from && to && from > to) throw new BadRequestException('"from" must not be later than "to".');
  return { from, to };
}
