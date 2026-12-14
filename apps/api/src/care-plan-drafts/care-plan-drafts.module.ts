import { Module } from '@nestjs/common';
import { CarePlanDraftsService } from './care-plan-drafts.service';
import { CarePlanRulesService } from './care-plan-rules.service';
import { CarePlanRulesController, MyCarePlanDraftController, StaffCarePlanDraftController } from './care-plan-drafts.controller';

/**
 * Draft care plans: admin-editable rules (with a built-in starter set) and AI
 * turn what a client asked for into a first care plan on their care request;
 * staff edit it and start the booking's plan from it (CarePlansService).
 * The AI settings and model client come from the global AiCoreModule.
 */
@Module({
  controllers: [CarePlanRulesController, StaffCarePlanDraftController, MyCarePlanDraftController],
  providers: [CarePlanDraftsService, CarePlanRulesService],
})
export class CarePlanDraftsModule {}
