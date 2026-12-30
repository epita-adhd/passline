import 'reflect-metadata';
import { ApiRequestService } from '@epita-adhd/nest-transport';
import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccessModule } from './access.module';
import { StatusClient } from './status-client';

const USER = '7f0c3c1e-6c1f-4d63-9a43-0f6f3a3b1a11';
const TENANT = '0b6f2a9e-6f1c-4a58-8d5b-2f3c9a4d1e01';

describe('StatusClient', () => {
  const apiRequest = { get: vi.fn() };
  let client: StatusClient;

  async function clientFor(identityUrl: string) {
    // ApiRequestService is the edge: it is replaced, so no call leaves the test
    const moduleRef = await Test.createTestingModule({
      imports: [AccessModule.forRoot({ identityUrl })],
    })
      .overrideProvider(ApiRequestService)
      .useValue(apiRequest)
      .compile();

    return moduleRef.get(StatusClient);
  }

  beforeEach(async () => {
    apiRequest.get.mockReset();
    client = await clientFor('http://identity:3000');
  });

  it('asks identity for the status of the user alone when the request names no tenant', async () => {
    apiRequest.get.mockResolvedValue({ user: 'active' });

    const result = await client.lookup({ userId: USER });

    expect(apiRequest.get).toHaveBeenCalledWith(`http://identity:3000/statuses?userId=${USER}`);
    expect(result).toEqual({ user: 'active' });
  });

  it('asks about the tenant the request names as well', async () => {
    apiRequest.get.mockResolvedValue({ user: 'suspended', tenant: 'frozen' });

    const result = await client.lookup({ userId: USER, tenantId: TENANT });

    expect(apiRequest.get).toHaveBeenCalledWith(
      `http://identity:3000/statuses?userId=${USER}&tenantId=${TENANT}`
    );
    expect(result).toEqual({ user: 'suspended', tenant: 'frozen' });
  });

  it('reaches identity where the module is told it is', async () => {
    client = await clientFor('http://localhost:4000');
    apiRequest.get.mockResolvedValue({ user: 'active' });

    await client.lookup({ userId: USER });

    expect(apiRequest.get).toHaveBeenCalledWith(`http://localhost:4000/statuses?userId=${USER}`);
  });

  it.each([
    ['is unreachable', new ServiceUnavailableException()],
    ['does not know the user', new NotFoundException()],
  ])(
    'passes on the failure when identity %s, so the request is never let through',
    async (_name, failure) => {
      apiRequest.get.mockRejectedValue(failure);

      await expect(client.lookup({ userId: USER })).rejects.toBe(failure);
    }
  );

  it('refuses an answer with no status for the tenant it asked about with a 503', async () => {
    apiRequest.get.mockResolvedValue({ user: 'active' });

    await expect(client.lookup({ userId: USER, tenantId: TENANT })).rejects.toBeInstanceOf(
      ServiceUnavailableException
    );
  });

  it.each([
    ['a status that does not exist', { user: 'banned' }],
    ['no status', {}],
    ['nothing', undefined],
  ])('refuses an answer with %s with a 503', async (_name, answer) => {
    apiRequest.get.mockResolvedValue(answer);

    await expect(client.lookup({ userId: USER })).rejects.toBeInstanceOf(
      ServiceUnavailableException
    );
  });
});
