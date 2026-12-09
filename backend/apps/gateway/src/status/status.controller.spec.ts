import { Test } from '@nestjs/testing';
import { StatusController } from './status.controller';
import { StatusService } from './status.service';
import type { StatusResponse } from './status.types';

describe('StatusController', () => {
  const response: StatusResponse = {
    status: 'degraded',
    services: {
      identity: 'up',
      catalog: 'down',
      booking: 'up',
      payments: 'up',
      ticketing: 'up',
      notifications: 'up',
    },
  };

  it('returns what the status service reports', async () => {
    const getStatus = jest.fn().mockResolvedValue(response);
    const module = await Test.createTestingModule({
      controllers: [StatusController],
      providers: [{ provide: StatusService, useValue: { getStatus } }],
    }).compile();

    await expect(module.get(StatusController).getStatus()).resolves.toBe(response);
    expect(getStatus).toHaveBeenCalledTimes(1);
  });
});
