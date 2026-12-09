import { Test } from '@nestjs/testing';
import { StatusService } from './status.service';
import { StatusModule } from './status.module';

const urlOf = (input: Parameters<typeof fetch>[0]): string =>
  typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

describe('StatusService', () => {
  let service: StatusService;

  // The services are addressed as http://<name>:3000, so the hostname tells
  // which service a request is for.
  const stubFetch = (down: string[] = [], failing: string[] = []) =>
    jest.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const { hostname } = new URL(urlOf(input));
      if (failing.includes(hostname)) {
        return Promise.reject(new Error(`connect ECONNREFUSED ${hostname}`));
      }
      return Promise.resolve(new Response(null, { status: down.includes(hostname) ? 503 : 200 }));
    });

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      imports: [StatusModule],
    }).compile();
    service = module.get(StatusService);
  });

  afterEach(() => jest.restoreAllMocks());

  it('reports ok when every service is ready', async () => {
    stubFetch();

    await expect(service.getStatus()).resolves.toEqual({
      status: 'ok',
      services: {
        identity: 'up',
        catalog: 'up',
        booking: 'up',
        payments: 'up',
        ticketing: 'up',
        notifications: 'up',
      },
    });
  });

  it('reports which service is down as data, not as an error', async () => {
    stubFetch(['payments']);

    const result = await service.getStatus();

    expect(result.status).toBe('degraded');
    expect(result.services.payments).toBe('down');
    expect(result.services.identity).toBe('up');
  });

  it('treats an unreachable service as down without leaking the error', async () => {
    stubFetch([], ['catalog']);

    const result = await service.getStatus();

    expect(result.services.catalog).toBe('down');
    expect(JSON.stringify(result)).not.toContain('ECONNREFUSED');
  });

  it('calls each service on /health/ready', async () => {
    const fetchSpy = stubFetch();

    await service.getStatus();

    const urls = fetchSpy.mock.calls.map(([input]) => urlOf(input)).sort();
    expect(urls).toEqual([
      'http://booking:3000/health/ready',
      'http://catalog:3000/health/ready',
      'http://identity:3000/health/ready',
      'http://notifications:3000/health/ready',
      'http://payments:3000/health/ready',
      'http://ticketing:3000/health/ready',
    ]);
  });
});
