import { BadRequestException, Body, Controller, Get, Post, Query, Req, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { AuditService } from '../audit/audit.service';
import { CaregiverTransferService } from './caregiver-transfer.service';
import { ClientTransferService } from './client-transfer.service';
import { BookingTransferService } from './booking-transfer.service';
import { BillingTransferService } from './billing-transfer.service';
import { PayoutTransferService } from './payout-transfer.service';
import {
  BillingExportDto,
  BookingExportDto,
  CaregiverExportDto,
  ClientExportDto,
  ImportOptionsDto,
  PaymentImportOptionsDto,
  PayoutExportDto,
} from './dto/transfer.dto';
import { MAX_IMPORT_BYTES, MAX_IMPORT_ROWS, type ImportReport } from './import-types';

/** Reads an uploaded spreadsheet export as text: UTF-8 (with or without BOM), UTF-16 or, failing that, Windows-1252. */
export function decodeUpload(buffer: Buffer): string {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return buffer.subarray(2).toString('utf16le');
  const text = buffer.toString('utf8');
  return text.includes('�') ? buffer.toString('latin1') : text;
}

/**
 * Spreadsheet import and export of caregivers, clients, bookings, invoices
 * and payments, and caregiver payouts.
 *
 * Admin only: an export holds every NIC, phone number and address on the
 * platform (and, for bookings, client rates and caregiver pay), and an import
 * creates records in bulk. Every export and every
 * import that changes something is in the audit log, with its filters and
 * counts (never the data itself).
 */
@ApiTags('data-transfer')
@ApiBearerAuth()
@Controller('data-transfer')
@Roles('ADMIN')
export class DataTransferController {
  constructor(
    private readonly caregiverTransfer: CaregiverTransferService,
    private readonly clientTransfer: ClientTransferService,
    private readonly bookingTransfer: BookingTransferService,
    private readonly billingTransfer: BillingTransferService,
    private readonly payoutTransfer: PayoutTransferService,
    private readonly audit: AuditService,
  ) {}

  @Get('caregivers/template')
  caregiverTemplate(@Res({ passthrough: true }) res: Response) {
    return this.csvFile(res, this.caregiverTransfer.template(), 'caregivers-template.csv');
  }

  @Get('clients/template')
  clientTemplate(@Res({ passthrough: true }) res: Response) {
    return this.csvFile(res, this.clientTransfer.template(), 'clients-template.csv');
  }

  @Get('caregivers/export')
  async exportCaregivers(
    @Query() filter: CaregiverExportDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { csv, count } = await this.caregiverTransfer.export(filter);
    await this.audit.record({
      userId: user.userId,
      action: 'EXPORT_CAREGIVERS',
      entityType: 'Caregiver',
      metadata: { count, filter: { ...filter } },
      ipAddress: req.ip ?? null,
    });
    return this.csvFile(res, csv, `caregivers-${this.today()}.csv`);
  }

  @Get('clients/export')
  async exportClients(
    @Query() filter: ClientExportDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { csv, count } = await this.clientTransfer.export(filter);
    await this.audit.record({
      userId: user.userId,
      action: 'EXPORT_CLIENTS',
      entityType: 'Patient',
      metadata: { count, filter: { ...filter } },
      ipAddress: req.ip ?? null,
    });
    return this.csvFile(res, csv, `clients-${this.today()}.csv`);
  }

  @Post('caregivers/import')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_BYTES + 1024 } }))
  async importCaregivers(
    @UploadedFile() file: Express.Multer.File,
    @Body() options: ImportOptionsDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    const report = await this.caregiverTransfer.import(this.readFile(file), options.dryRun !== false);
    await this.recordImport(report, 'IMPORT_CAREGIVERS', 'Caregiver', user, req, file);
    return this.checkReport(report);
  }

  @Post('clients/import')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_BYTES + 1024 } }))
  async importClients(
    @UploadedFile() file: Express.Multer.File,
    @Body() options: ImportOptionsDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    const report = await this.clientTransfer.import(this.readFile(file), options.dryRun !== false);
    await this.recordImport(report, 'IMPORT_CLIENTS', 'Patient', user, req, file);
    return this.checkReport(report);
  }

  @Get('bookings/template')
  bookingTemplate(@Res({ passthrough: true }) res: Response) {
    return this.csvFile(res, this.bookingTransfer.template(), 'bookings-template.csv');
  }

  @Get('bookings/export')
  async exportBookings(
    @Query() filter: BookingExportDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { csv, count } = await this.bookingTransfer.export(filter);
    await this.audit.record({
      userId: user.userId,
      action: 'EXPORT_BOOKINGS',
      entityType: 'Booking',
      metadata: { count, filter: { ...filter } },
      ipAddress: req.ip ?? null,
    });
    return this.csvFile(res, csv, `bookings-${this.today()}.csv`);
  }

  /** One row per shift of the bookings the filter selects - for payroll and billing checks. */
  @Get('bookings/shifts/export')
  async exportBookingShifts(
    @Query() filter: BookingExportDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { csv, count } = await this.bookingTransfer.exportShifts(filter);
    await this.audit.record({
      userId: user.userId,
      action: 'EXPORT_BOOKING_SHIFTS',
      entityType: 'Booking',
      metadata: { count, filter: { ...filter } },
      ipAddress: req.ip ?? null,
    });
    return this.csvFile(res, csv, `booking-shifts-${this.today()}.csv`);
  }

  /** Rows become DRAFT bookings (with draft shifts) for staff to check and confirm. */
  @Post('bookings/import')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_BYTES + 1024 } }))
  async importBookings(
    @UploadedFile() file: Express.Multer.File,
    @Body() options: ImportOptionsDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    const report = await this.bookingTransfer.import(this.readFile(file), options.dryRun !== false, user);
    await this.recordImport(report, 'IMPORT_BOOKINGS', 'Booking', user, req, file);
    return this.checkReport(report);
  }

  @Get('invoices/export')
  async exportInvoices(
    @Query() filter: BillingExportDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { csv, count } = await this.billingTransfer.exportInvoices(filter);
    await this.audit.record({
      userId: user.userId,
      action: 'EXPORT_INVOICES',
      entityType: 'Invoice',
      metadata: { count, filter: { ...filter } },
      ipAddress: req.ip ?? null,
    });
    return this.csvFile(res, csv, `invoices-${this.today()}.csv`);
  }

  @Get('payments/template')
  paymentTemplate(@Res({ passthrough: true }) res: Response) {
    return this.csvFile(res, this.billingTransfer.paymentTemplate(), 'payments-template.csv');
  }

  @Get('payments/export')
  async exportPayments(
    @Query() filter: BillingExportDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { csv, count } = await this.billingTransfer.exportPayments(filter);
    await this.audit.record({
      userId: user.userId,
      action: 'EXPORT_PAYMENTS',
      entityType: 'Invoice',
      metadata: { count, filter: { ...filter } },
      ipAddress: req.ip ?? null,
    });
    return this.csvFile(res, csv, `payments-${this.today()}.csv`);
  }

  /** Records many payments at once (a bank statement, a cash book), each as if entered on its invoice. */
  @Post('payments/import')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_BYTES + 1024 } }))
  async importPayments(
    @UploadedFile() file: Express.Multer.File,
    @Body() options: PaymentImportOptionsDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    const report = await this.billingTransfer.importPayments(this.readFile(file), options.dryRun !== false, user, options.notify !== false);
    await this.recordImport(report, 'IMPORT_PAYMENTS', 'Invoice', user, req, file);
    return this.checkReport(report);
  }

  /** The transfer list: approved pay statements with each caregiver's bank account, for the bank's bulk payment. */
  @Get('payouts/export')
  async exportPayouts(
    @Query() filter: PayoutExportDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { csv, count } = await this.payoutTransfer.export(filter);
    await this.audit.record({
      userId: user.userId,
      action: 'EXPORT_PAYOUTS',
      entityType: 'PayoutStatement',
      metadata: { count, filter: { ...filter } },
      ipAddress: req.ip ?? null,
    });
    return this.csvFile(res, csv, `payouts-${this.today()}.csv`);
  }

  @Get('payouts/template')
  payoutTemplate(@Res({ passthrough: true }) res: Response) {
    return this.csvFile(res, this.payoutTransfer.resultTemplate(), 'payouts-template.csv');
  }

  /** The bank's results: marks the statements paid, as the Mark paid button does. */
  @Post('payouts/import')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_BYTES + 1024 } }))
  async importPayouts(
    @UploadedFile() file: Express.Multer.File,
    @Body() options: PaymentImportOptionsDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    const report = await this.payoutTransfer.importResults(this.readFile(file), options.dryRun !== false, user, options.notify !== false);
    await this.recordImport(report, 'IMPORT_PAYOUT_RESULTS', 'PayoutStatement', user, req, file);
    return this.checkReport(report);
  }

  private readFile(file: Express.Multer.File | undefined): string {
    if (!file?.buffer?.length) throw new BadRequestException('Choose a CSV file to import.');
    if (file.size > MAX_IMPORT_BYTES) throw new BadRequestException('The file is too large. Import at most 2 MB at a time.');
    if (!/\.(csv|txt)$/i.test(file.originalname ?? '') && !/csv|text\/plain/.test(file.mimetype ?? '')) {
      throw new BadRequestException('Save the spreadsheet as CSV (UTF-8) and upload that file.');
    }
    return decodeUpload(file.buffer);
  }

  /** A file the importer can't use at all is a 400, so the page shows it as an error rather than an empty report. */
  private checkReport(report: ImportReport): ImportReport {
    if (report.missingColumns.length)
      throw new BadRequestException(`The file is missing required columns: ${report.missingColumns.join(', ')}. Start from the template.`);
    if (report.total === 0) throw new BadRequestException('The file has no rows to import.');
    if (report.total > MAX_IMPORT_ROWS) throw new BadRequestException(`Import at most ${MAX_IMPORT_ROWS} rows at a time; this file has ${report.total}.`);
    return report;
  }

  private async recordImport(report: ImportReport, action: string, entityType: string, user: AuthenticatedUser, req: Request, file: Express.Multer.File) {
    if (report.dryRun || report.created === 0) return;
    await this.audit.record({
      userId: user.userId,
      action,
      entityType,
      metadata: {
        file: file.originalname,
        rows: report.total,
        created: report.created,
        duplicates: report.duplicates,
        errors: report.errors,
        ids: report.rows.filter((r) => r.id).map((r) => r.id),
      },
      ipAddress: req.ip ?? null,
    });
  }

  private csvFile(res: Response, csv: string, filename: string) {
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    });
    return new StreamableFile(Buffer.from(csv, 'utf8'));
  }

  private today() {
    return new Date().toISOString().slice(0, 10);
  }
}
