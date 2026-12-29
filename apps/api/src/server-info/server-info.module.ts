import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module';
import { ServerInfoController } from './server-info.controller';
import { SERVER_INFO_DNS, SERVER_INFO_FETCH, ServerInfoService, fetchText, systemDns } from './server-info.service';

@Module({
  imports: [EmailModule],
  controllers: [ServerInfoController],
  providers: [ServerInfoService, { provide: SERVER_INFO_FETCH, useValue: fetchText }, { provide: SERVER_INFO_DNS, useValue: systemDns }],
})
export class ServerInfoModule {}
