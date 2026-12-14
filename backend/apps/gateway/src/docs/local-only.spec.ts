import express from 'express';
import request from 'supertest';
import { localOnly } from './local-only';

describe('localOnly', () => {
  const app = express()
    .use('/docs', localOnly)
    .use((_request, response) => void response.send('docs'));

  it.each(['localhost', 'localhost:80'])('lets %s through', async (host) => {
    await request(app).get('/docs/json').set('Host', host).expect(200);
  });

  it.each(['passline.online', 'host.docker.internal', 'localhost.evil.example'])(
    'answers 404 to %s',
    async (host) => {
      await request(app).get('/docs/json').set('Host', host).expect(404);
      // Express ignores case in paths, so the check must too
      await request(app).get('/DOCS').set('Host', host).expect(404);
      await request(app)
        .get('/docs')
        .set('Host', host)
        .set('X-Forwarded-Host', 'localhost')
        .expect(404);
    }
  );
});
