import { Body, Controller, Delete, ForbiddenException, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PatientsService } from './patients.service';
import { PatientQueryDto } from './dto/patient-query.dto';
import { UpdateStatusDto } from './dto/update-status.dto';
import { UpdatePatientDto } from './dto/update-patient.dto';
import { UpdateCareNeedsDto } from './dto/update-care-needs.dto';
import { Roles } from '../common/decorators/roles.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { CurrentUser, AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { AuditService } from '../audit/audit.service';
import { PasswordResetService } from '../auth/password-reset.service';
import { AdminPasswordResetDto } from '../auth/dto/password-reset.dto';
import { PhoneClientDto } from '../clients/phone-client.dto';

@ApiTags('patients')
@ApiBearerAuth()
@Controller('patients')
// Staff and admin only. VERIFIER is deliberately excluded: verification is
// caregiver-credential work, and the caregiver module is the only thing they
// need. A PATIENT_GUARDIAN login gets 403 here - this is an operations view.
@Roles('ADMIN', 'STAFF')
export class PatientsController {
  constructor(
    private readonly patientsService: PatientsService,
    private readonly passwordReset: PasswordResetService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  findAll(@Query() query: PatientQueryDto) {
    return this.patientsService.findAll(query);
  }

  // "Add new client": staff and admin (class-level @Roles) add someone who
  // reached the office by phone. Phone required, email optional.
  @Post()
  @Audit({ action: 'CREATE_CLIENT', entityType: 'Patient' })
  create(@Body() dto: PhoneClientDto) {
    return this.patientsService.create(dto);
  }

  @Get(':id')
  @Audit({ action: 'VIEW_CLIENT', entityType: 'Patient' })
  findOne(@Param('id') id: string) {
    return this.patientsService.findOne(id);
  }

  // Staff and admin, inherited from the class-level @Roles: the same
  // operations view that can already read and review a client. Deliberately
  // not narrowed to ADMIN the way :id/active is - that one gates a real
  // person's ability to sign in, whereas this corrects the data attached to
  // the account. (The phone it writes IS the WhatsApp login number, but
  // writing it grants nothing: the new number has to complete an OTP before
  // phoneVerifiedAt is set again.)
  @Patch(':id')
  @Audit({ action: 'UPDATE_CLIENT', entityType: 'Patient' })
  update(@Param('id') id: string, @Body() dto: UpdatePatientDto) {
    return this.patientsService.update(id, dto);
  }

  // "Care needed" and "Where care is needed" on the client's page: the same
  // edit a client can make for themselves at PATCH /me/care-needs.
  @Patch(':id/care-needs')
  @Audit({ action: 'UPDATE_CLIENT_CARE_NEEDS', entityType: 'Patient' })
  async updateCareNeeds(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCareNeedsDto) {
    await this.patientsService.updateCareNeeds(id, dto);
    return this.patientsService.findOne(id);
  }

  @Patch(':id/status')
  @Audit({ action: 'UPDATE_CLIENT_STATUS', entityType: 'Patient' })
  updateStatus(@Param('id') id: string, @Body() dto: UpdateStatusDto) {
    return this.patientsService.updateStatus(id, dto);
  }

  // Account-level activate/deactivate is admin-only: it gates a real
  // person's ability to sign in, so staff get read + status review only.
  @Patch(':id/active')
  @Roles('ADMIN')
  @Audit({ action: 'UPDATE_CLIENT_ACCOUNT_STATUS', entityType: 'Patient' })
  setActive(@Param('id') id: string, @Body('isActive') isActive: boolean) {
    return this.patientsService.setActive(id, isActive);
  }

  @Delete(':id')
  @Roles('ADMIN')
  @Audit({ action: 'DELETE_CLIENT', entityType: 'Patient' })
  remove(@Param('id') id: string) {
    return this.patientsService.remove(id);
  }

  /**
   * Admin only, like :id/active: email the client a link to set a new
   * password, or set one to hand over. Audited without the password.
   */
  @Post(':id/password')
  @Roles('ADMIN')
  async password(@Param('id') id: string, @Body() dto: AdminPasswordResetDto, @CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    const client = await this.patientsService.findOne(id);
    const result =
      dto.mode === 'SEND_LINK'
        ? { mode: dto.mode, ...(await this.passwordReset.sendLinkFor(client.userId, user.userId)) }
        : { mode: dto.mode, ...(await this.passwordReset.setPasswordFor(client.userId, dto.newPassword)) };
    await this.audit.record({
      userId: user.userId,
      action: dto.mode === 'SEND_LINK' ? 'SEND_CLIENT_PASSWORD_LINK' : 'SET_CLIENT_PASSWORD',
      entityType: 'Patient',
      entityId: id,
      metadata: { email: result.email },
      ipAddress: req.ip,
    });
    return result;
  }
}

/** The signed-in client's own "Care needed" and "Where care is needed" (website My account > Settings). */
@ApiTags('patients')
@ApiBearerAuth()
@Roles('PATIENT_GUARDIAN')
@Controller('me/care-needs')
export class MyCareNeedsController {
  constructor(private readonly patientsService: PatientsService) {}

  @Get()
  get(@CurrentUser() user: AuthenticatedUser) {
    return this.patientsService.careNeeds(requirePatient(user));
  }

  @Patch()
  @Audit({ action: 'CLIENT_UPDATE_CARE_NEEDS', entityType: 'Patient' })
  async update(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateCareNeedsDto) {
    const id = requirePatient(user);
    await this.patientsService.updateCareNeeds(id, dto);
    return this.patientsService.careNeeds(id);
  }
}

function requirePatient(user: AuthenticatedUser): string {
  if (!user.patientId) throw new ForbiddenException('You do not have permission to perform this action');
  return user.patientId;
}
