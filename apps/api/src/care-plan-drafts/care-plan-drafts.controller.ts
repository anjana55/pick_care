import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Roles } from '../common/decorators/roles.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { CurrentUser, type AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { CarePlanDraftsService } from './care-plan-drafts.service';
import { CarePlanRulesService } from './care-plan-rules.service';
import { CarePlanRuleDto, DraftQuestionsDto, GenerateDraftDto, UpdateDraftDto } from './care-plan-drafts.dto';

/** Settings > Care plans > Drafting rules. Staff can read them; admins change them. */
@ApiTags('care-plan-drafts')
@ApiBearerAuth()
@Controller('care-plan-rules')
export class CarePlanRulesController {
  constructor(private readonly rules: CarePlanRulesService) {}

  @Get()
  @Roles('ADMIN', 'STAFF')
  list() {
    return this.rules.list();
  }

  @Post()
  @Roles('ADMIN')
  @Audit({ action: 'CREATE_CARE_PLAN_RULE', entityType: 'CarePlanRule' })
  create(@Body() dto: CarePlanRuleDto) {
    return this.rules.create(dto);
  }

  @Put(':id')
  @Roles('ADMIN')
  @Audit({ action: 'UPDATE_CARE_PLAN_RULE', entityType: 'CarePlanRule' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CarePlanRuleDto) {
    return this.rules.update(id, dto);
  }

  @Delete(':id')
  @Roles('ADMIN')
  @Audit({ action: 'DELETE_CARE_PLAN_RULE', entityType: 'CarePlanRule' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.rules.remove(id);
  }
}

/** The draft on a care request, for staff - also while on the phone with the client. */
@ApiTags('care-plan-drafts')
@ApiBearerAuth()
@Roles('ADMIN', 'STAFF')
@Controller('care-requests')
export class StaffCarePlanDraftController {
  constructor(private readonly drafts: CarePlanDraftsService) {}

  @Get(':id/care-plan-draft')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.drafts.getForStaff(id);
  }

  @Post(':id/care-plan-draft/questions')
  @HttpCode(200)
  questions(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DraftQuestionsDto) {
    return this.drafts.questionsForStaff(id, dto.context);
  }

  @Post(':id/care-plan-draft/generate')
  @HttpCode(200)
  @Audit({ action: 'GENERATE_CARE_PLAN_DRAFT', entityType: 'CareRequest' })
  generate(@Param('id', ParseUUIDPipe) id: string, @Body() dto: GenerateDraftDto, @CurrentUser() user: AuthenticatedUser) {
    return this.drafts.generateForStaff(user, id, dto);
  }

  @Put(':id/care-plan-draft')
  @Audit({ action: 'UPDATE_CARE_PLAN_DRAFT', entityType: 'CareRequest' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDraftDto, @CurrentUser() user: AuthenticatedUser) {
    return this.drafts.updateByStaff(user, id, dto);
  }
}

/** The client's own draft, right after sending a request. */
@ApiTags('care-plan-drafts')
@ApiBearerAuth()
@Roles('PATIENT_GUARDIAN')
@Controller('me/care-requests')
export class MyCarePlanDraftController {
  constructor(private readonly drafts: CarePlanDraftsService) {}

  @Get(':id/care-plan-draft')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.drafts.getForClient(user, id);
  }

  @Post(':id/care-plan-draft/questions')
  @HttpCode(200)
  questions(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DraftQuestionsDto, @CurrentUser() user: AuthenticatedUser) {
    return this.drafts.questionsForClient(user, id, dto.context);
  }

  // The AI step is a paid call: a client gets a handful of drafts a minute.
  @Put(':id/care-plan-draft')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Audit({ action: 'CLIENT_DRAFT_CARE_PLAN', entityType: 'CareRequest' })
  generate(@Param('id', ParseUUIDPipe) id: string, @Body() dto: GenerateDraftDto, @CurrentUser() user: AuthenticatedUser) {
    return this.drafts.generateForClient(user, id, dto);
  }
}
