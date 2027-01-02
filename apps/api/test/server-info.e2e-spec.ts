import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';
import type { ServerInfo } from '@care-platform/shared';
import { AppModule } from '../src/app.module';
import { SERVER_INFO_DNS, SERVER_INFO_FETCH } from '../src/server-info/server-info.service';
import { SEED_PASSWORD } from './seed-password';

describe('Settings > Server (e2e)', () => {
  let app: INestApplication;
  let adminToken: string;
  let staffToken: string;
  const api = () => request(app.getHttpServer());
  const login = async (email: string) => (await api().post('/auth/login').send({ email, password: SEED_PASSWORD })).body.accessToken as string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ThrottlerStorage)
      .useValue({ increment: async () => ({ totalHits: 1, timeToExpire: 0, isBlocked: false, timeToBlockExpire: 0 }) })
      // No real lookups from a test run.
      .overrideProvider(SERVER_INFO_FETCH)
      .useValue(async (url: string) => (url.includes('6') ? '2001:db8::10' : '203.0.113.10'))
      .overrideProvider(SERVER_INFO_DNS)
      .useValue({ resolveTxt: async () => [], resolveMx: async () => [], resolveCname: async () => [] })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    adminToken = await login('admin@care-platform.local');
    staffToken = await login('staff@care-platform.local');
  });
  afterAll(() => app.close());

  it('shows an admin the public address, software and resources', async () => {
    const res = await api().get('/settings/server?refresh=1').set('Authorization', `Bearer ${adminToken}`).expect(200);
    const info = res.body as ServerInfo;
    expect(info.publicAddress).toMatchObject({ ipv4: '203.0.113.10', ipv6: '2001:db8::10', error: null });
    expect(info.database.version).toMatch(/^\d+\.\d+/);
    expect(info.nodeVersion).toBe(process.version);
    expect(info.memory.totalBytes).toBeGreaterThan(0);
    expect(Array.isArray(info.networkAddresses)).toBe(true);
    // Nothing secret: no passwords, keys or connection strings.
    expect(JSON.stringify(info)).not.toMatch(/password|secret|mysql:\/\//i);
  });

  it('is for admins only', async () => {
    await api().get('/settings/server').set('Authorization', `Bearer ${staffToken}`).expect(403);
    await api().get('/settings/server').expect(401);
  });
});
