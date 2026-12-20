import { Controller, Get, Put, Delete, Body, Param, Inject } from '@nestjs/common';
import { ApiTags, ApiCookieAuth } from '@nestjs/swagger';
import { z } from 'zod';
import { TradingSetupService } from './trading-setup.ts';
import { MarketplaceService } from './service.ts';
import { SERVICE } from './controller.ts';
import { fail } from './errors.ts';
import { Actor } from './auth.ts';
import { Id, TradeUrlInput } from '../../../packages/contracts/src/index.ts';

export const TRADING_SETUP_SERVICE = 'TRADING_SETUP_SERVICE';
const parse = <T>(schema: z.ZodType<T>, input: unknown): T => {
  const parsed = schema.safeParse(input);
  // Never echo the submitted URL: it carries a secret token.
  if (!parsed.success) fail(422, 'INVALID_INPUT', 'Invalid request body');
  return parsed.data;
};

@ApiTags('Steam trading setup · demo')
@ApiCookieAuth('session')
@Controller('api/v1')
export class TradingSetupController {
  constructor(@Inject(TRADING_SETUP_SERVICE) private readonly setup: TradingSetupService, @Inject(SERVICE) private readonly svc: MarketplaceService) {}

  @Get('me/trading-setup')
  async status(@Actor() actor: string) { return this.setup.status(await this.svc.actor(actor)); }

  @Put('me/trading-setup/trade-url')
  async save(@Actor() actor: string, @Body() body: unknown) { return this.setup.save(await this.svc.actor(actor), parse(TradeUrlInput, body).url); }

  @Delete('me/trading-setup/trade-url')
  async remove(@Actor() actor: string) { return this.setup.remove(await this.svc.actor(actor)); }

  @Get('trades/:id/handoff')
  async handoff(@Actor() actor: string, @Param('id') id: string) { return this.setup.handoff(await this.svc.actor(actor), parse(Id, id)); }
}
