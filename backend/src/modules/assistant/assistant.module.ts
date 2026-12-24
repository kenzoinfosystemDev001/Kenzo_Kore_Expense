import { Module } from '@nestjs/common';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { InsightsService } from './insights.service';
import { ReportsService } from './reports.service';

@Module({
  controllers: [AssistantController],
  providers: [AssistantService, InsightsService, ReportsService],
  exports: [InsightsService],
})
export class AssistantModule {}
