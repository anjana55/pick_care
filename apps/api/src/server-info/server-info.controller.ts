import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Roles } from '../common/decorators/roles.decorator';
import { ServerInfoService } from './server-info.service';

/** Settings > Server (admin): the server's public address, software and resources. */
@ApiTags('settings')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('settings/server')
export class ServerInfoController {
  constructor(private readonly service: ServerInfoService) {}

  @Get()
  @ApiQuery({ name: 'refresh', required: false, description: '1 = look up the public address again now' })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  info(@Query('refresh') refresh?: string) {
    return this.service.info(refresh === '1' || refresh === 'true');
  }
}
