import { Controller, Get, Post, Body, Param, Inject } from '@nestjs/common';
import { ApiTags, ApiCookieAuth } from '@nestjs/swagger';
import { z } from 'zod';
import { ModerationService } from './moderation.ts';
import { MarketplaceService } from './service.ts';
import { SERVICE } from './controller.ts';
import { fail } from './errors.ts';
import { Actor } from './auth.ts';
import { RateLimit } from './rate-limit.ts';
import { Id, ReportInput, DisputeInput, ResolveReportInput, ResolveDisputeInput, SanctionInput, NoteInput, ResolveAppealInput, ResolveAgreementCaseInput } from '../../../packages/contracts/src/index.ts';

export const MODERATION_SERVICE = 'MODERATION_SERVICE';
const parse = <T>(schema: z.ZodType<T>, input: unknown): T => {
  const parsed = schema.safeParse(input);
  if (!parsed.success) fail(422, 'INVALID_INPUT', parsed.error.issues.map(x => `${x.path.join('.') || 'body'}: ${x.message}`).join('; '));
  return parsed.data;
};

@ApiTags('Moderation · demo')
@ApiCookieAuth('session')
@Controller('api/v1')
export class ModerationController {
  constructor(
    @Inject(MODERATION_SERVICE) private readonly mod: ModerationService,
    @Inject(SERVICE) private readonly svc: MarketplaceService,
  ) {}

  @RateLimit('report') @Post('reports')
  async report(@Actor() actor: string, @Body() body: unknown) { return this.mod.report(await this.svc.actor(actor), parse(ReportInput, body)); }

  @Get('me/reports')
  async myReports(@Actor() actor: string) { return this.mod.myReports(await this.svc.actor(actor)); }

  @RateLimit('report') @Post('trades/:id/disputes')
  async dispute(@Actor() actor: string, @Param('id') id: string, @Body() body: unknown) { return this.mod.openDispute(await this.svc.actor(actor), parse(Id, id), parse(DisputeInput, body)); }

  @Get('trades/:id/disputes')
  async disputes(@Actor() actor: string, @Param('id') id: string) { return this.mod.tradeDisputes(await this.svc.actor(actor), parse(Id, id)); }

  @Get('admin/queue')
  async queue(@Actor() actor: string) { return this.mod.queue(await this.svc.actor(actor)); }

  @Get('admin/disputes/:id')
  async disputeCase(@Actor() actor: string, @Param('id') id: string) { return this.mod.disputeCase(await this.svc.actor(actor), parse(Id, id)); }

  @Post('admin/reports/:id/resolve')
  async resolveReport(@Actor() actor: string, @Param('id') id: string, @Body() body: unknown) { return this.mod.resolveReport(await this.svc.actor(actor), parse(Id, id), parse(ResolveReportInput, body)); }

  @Post('admin/disputes/:id/resolve')
  async resolveDispute(@Actor() actor: string, @Param('id') id: string, @Body() body: unknown) { return this.mod.resolveDispute(await this.svc.actor(actor), parse(Id, id), parse(ResolveDisputeInput, body)); }

  @Post('admin/sanctions')
  async sanction(@Actor() actor: string, @Body() body: unknown) { return this.mod.issueSanction(await this.svc.actor(actor), parse(SanctionInput, body)); }

  @Get('admin/sanctions')
  async sanctions(@Actor() actor: string) { return this.mod.sanctionsOverview(await this.svc.actor(actor)); }

  @Post('admin/sanctions/:id/revoke')
  async revoke(@Actor() actor: string, @Param('id') id: string, @Body() body: unknown) { return this.mod.revokeSanction(await this.svc.actor(actor), parse(Id, id), parse(NoteInput, body).note); }

  @Post('admin/appeals/:id/resolve')
  async resolveAppeal(@Actor() actor: string, @Param('id') id: string, @Body() body: unknown) { return this.mod.resolveAppeal(await this.svc.actor(actor), parse(Id, id), parse(ResolveAppealInput, body)); }

  @Get('admin/agreement-cases')
  async agreementCases(@Actor() actor: string) { return this.mod.agreementCases(await this.svc.actor(actor)); }

  @Get('admin/agreement-cases/:id')
  async agreementCase(@Actor() actor: string, @Param('id') id: string) { return this.mod.agreementCase(await this.svc.actor(actor), parse(Id, id)); }

  @Post('admin/agreement-cases/:id/resolve')
  async resolveAgreementCase(@Actor() actor: string, @Param('id') id: string, @Body() body: unknown) { return this.mod.resolveAgreementCase(await this.svc.actor(actor), parse(Id, id), parse(ResolveAgreementCaseInput, body)); }

  @Get('me/agreement-cases')
  async myAgreementCases(@Actor() actor: string) { return this.mod.myAgreementCases(await this.svc.actor(actor)); }

  @RateLimit('report') @Post('me/agreement-cases/:id/statement')
  async explain(@Actor() actor: string, @Param('id') id: string, @Body() body: unknown) { return this.mod.explainAgreementCase(await this.svc.actor(actor), parse(Id, id), parse(NoteInput, body).note); }

  @Get('me/sanctions')
  async mySanctions(@Actor() actor: string) { return this.mod.mySanctions(await this.svc.actor(actor)); }

  @RateLimit('report') @Post('me/sanctions/:id/appeal')
  async appeal(@Actor() actor: string, @Param('id') id: string, @Body() body: unknown) { return this.mod.appeal(await this.svc.actor(actor), parse(Id, id), parse(NoteInput, body).note); }
}
