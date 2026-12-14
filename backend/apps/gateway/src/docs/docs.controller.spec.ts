import { Test } from '@nestjs/testing';
import { ApiRequestService } from '@epita-adhd/nest-transport';
import { DocsController } from './docs.controller';

describe('DocsController', () => {
  const get = jest.fn().mockResolvedValue({ openapi: '3.0.0' });
  let controller: DocsController;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      controllers: [DocsController],
      providers: [{ provide: ApiRequestService, useValue: { get } }],
    }).compile();
    controller = module.get(DocsController);
  });

  afterEach(() => get.mockClear());

  it('fetches the document of a known service', async () => {
    await expect(controller.getServiceDocs('identity')).resolves.toEqual({ openapi: '3.0.0' });
    expect(get).toHaveBeenCalledWith('http://identity:3000/docs/json');
  });

  it('answers 404 without calling anything for an unknown service', () => {
    expect(() => controller.getServiceDocs('evil.example')).toThrow('Not Found');
    expect(get).not.toHaveBeenCalled();
  });
});
