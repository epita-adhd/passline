import 'reflect-metadata';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  ACCESS_TOKEN_TYPE,
  ERROR_CODE,
} from '@epita-adhd/contracts';
import { JwtSigner } from '@nestjs/authentication';
import {
  Controller,
  Get,
  HttpException,
  Req,
  ServiceUnavailableException,
  type INestApplication,
} from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { Request } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccessTokenAuthModule } from '../access-token/access-token-auth.module';
import { Public } from '../index';
import { AccessGuard } from './access.guard';
import { IdentityHeadersInterceptor } from './identity-headers.interceptor';
import { AnyAuthenticatedUser, RequireAllPermissions, RequireAnyRole } from './access-requirements';
import { StatusClient } from './status-client';

const USER = '7f0c3c1e-6c1f-4d63-9a43-0f6f3a3b1a11';
const TENANT = '0b6f2a9e-6f1c-4a58-8d5b-2f3c9a4d1e01';
const OTHER_TENANT = 'c3a1f5b2-9d4e-4c71-8a06-5e2b7d9f0a12';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const keyFile = join(mkdtempSync(join(tmpdir(), 'nest-auth-guard-')), 'public.pem');
writeFileSync(keyFile, publicKey.export({ type: 'spki', format: 'pem' }));

/** An access token as identity signs it. */
function tokenFor(
  claims: { role?: 'attendee' | 'admin'; memberships?: Record<string, string> } = {}
) {
  return new JwtSigner({
    key: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
    alg: 'ES256',
    issuer: ACCESS_TOKEN_ISSUER,
    audience: ACCESS_TOKEN_AUDIENCE,
    type: ACCESS_TOKEN_TYPE,
    ttl: '15m',
  }).sign({
    sub: USER,
    role: claims.role ?? 'attendee',
    memberships: claims.memberships ?? { [TENANT]: 'organizer' },
  });
}

/** What ApiRequestService throws when identity answers with an error. */
const identityAnswered = (status: number, errorCode: string) =>
  new HttpException({ message: 'identity says no', errorCode }, status);

@Controller()
class TestController {
  @AnyAuthenticatedUser()
  @Get('signed-in')
  signedIn() {
    return { ok: true };
  }

  @Public()
  @Get('public')
  open() {
    return { ok: true };
  }

  // What a service behind the gateway would receive
  @AnyAuthenticatedUser()
  @Get('echo')
  echo(@Req() request: Request) {
    return request.headers;
  }

  @Public()
  @Get('public-echo')
  publicEcho(@Req() request: Request) {
    return request.headers;
  }

  // Private, and asks for nothing
  @Get('unmarked')
  unmarked() {
    return { ok: true };
  }

  @RequireAnyRole('organizer')
  @Get('organizer-only')
  organizerOnly() {
    return { ok: true };
  }

  @RequireAnyRole('admin')
  @Get('admin-only')
  adminOnly() {
    return { ok: true };
  }

  @RequireAnyRole('organizer', 'door_staff')
  @Get('any-staff')
  anyStaff() {
    return { ok: true };
  }

  @RequireAllPermissions('event:publish')
  @Get('publish')
  publish() {
    return { ok: true };
  }

  // Only the organizer role grants it: an attendee cannot view venues
  @RequireAllPermissions('venue:view')
  @Get('view-venues')
  viewVenues() {
    return { ok: true };
  }

  @RequireAllPermissions('booking:create')
  @Get('book')
  book() {
    return { ok: true };
  }

  @RequireAllPermissions('event:view', 'event:publish')
  @Get('view-and-publish')
  viewAndPublish() {
    return { ok: true };
  }

  @RequireAnyRole('organizer')
  @RequireAllPermissions('event:publish')
  @Get('organizer-who-publishes')
  organizerWhoPublishes() {
    return { ok: true };
  }
}

describe('the access guard', () => {
  let app: INestApplication;
  const status = { lookup: vi.fn() };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      // The base guard is switched off: AccessGuard is the one global guard, as in the gateway
      imports: [AccessTokenAuthModule.forRoot({ publicKeyFile: keyFile, globalGuard: false })],
      controllers: [TestController],
      providers: [
        // StatusClient is the edge: identity is not called
        { provide: StatusClient, useValue: status },
        { provide: APP_GUARD, useClass: AccessGuard },
        { provide: APP_INTERCEPTOR, useClass: IdentityHeadersInterceptor },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    status.lookup.mockReset();
    status.lookup.mockResolvedValue({ user: 'active', tenant: 'active' });
  });

  const get = (path: string, token = tokenFor()) =>
    request(app.getHttpServer()).get(path).set('Cookie', `access_token=${token}`);

  it('still refuses a request with no access token', async () => {
    const response = await request(app.getHttpServer()).get('/signed-in');

    expect(response.status).toBe(401);
    expect(response.body.errorCode).toBe(ERROR_CODE.MISSING_CREDENTIALS);
    expect(status.lookup).not.toHaveBeenCalled();
  });

  it('lets a public route through without asking identity anything', async () => {
    const response = await request(app.getHttpServer())
      .get('/public')
      .set('X-Tenant-Id', 'not even a uuid');

    expect(response.status).toBe(200);
    expect(status.lookup).not.toHaveBeenCalled();
  });

  describe('for a request that names no tenant', () => {
    it('asks identity about the user alone', async () => {
      const response = await get('/signed-in');

      expect(response.status).toBe(200);
      expect(status.lookup).toHaveBeenCalledWith({ userId: USER });
    });
  });

  describe('for a request that names a tenant', () => {
    it('asks identity about the user and that tenant when the caller is a member', async () => {
      const response = await get('/signed-in').set('X-Tenant-Id', TENANT);

      expect(response.status).toBe(200);
      expect(status.lookup).toHaveBeenCalledWith({ userId: USER, tenantId: TENANT });
    });

    it('refuses with a 403, before asking identity, when the caller has no membership in it', async () => {
      const response = await get('/signed-in').set('X-Tenant-Id', OTHER_TENANT);

      expect(response.status).toBe(403);
      expect(response.body.errorCode).toBe(ERROR_CODE.TENANT_NOT_A_MEMBER);
      expect(status.lookup).not.toHaveBeenCalled();
    });

    it.each(['not-a-uuid', '', `${TENANT}, ${OTHER_TENANT}`])(
      'refuses with a 400 when the header is %j',
      async (header) => {
        const response = await get('/signed-in').set('X-Tenant-Id', header);

        expect(response.status).toBe(400);
        expect(response.body.errorCode).toBe(ERROR_CODE.INVALID_TENANT_ID);
        expect(status.lookup).not.toHaveBeenCalled();
      }
    );

    it('takes the tenant whatever the case of its UUID, as the token holds it in lowercase', async () => {
      const response = await get('/echo').set('X-Tenant-Id', TENANT.toUpperCase());

      expect(response.status).toBe(200);
      expect(status.lookup).toHaveBeenCalledWith({ userId: USER, tenantId: TENANT });
      expect(response.body['x-tenant-id']).toBe(TENANT);
    });

    it('refuses with a 403 when identity does not know the tenant', async () => {
      status.lookup.mockRejectedValue(identityAnswered(404, ERROR_CODE.TENANT_NOT_FOUND));

      const response = await get('/signed-in').set('X-Tenant-Id', TENANT);

      expect(response.status).toBe(403);
      expect(response.body.errorCode).toBe(ERROR_CODE.TENANT_NOT_A_MEMBER);
    });
  });

  describe('when identity answers about the user', () => {
    it('refuses a suspended user with a 403, even with a token that is still valid', async () => {
      status.lookup.mockResolvedValue({ user: 'suspended' });

      const response = await get('/signed-in');

      expect(response.status).toBe(403);
      expect(response.body.errorCode).toBe(ERROR_CODE.USER_SUSPENDED);
    });

    it('refuses with a 401 a user it does not know, such as a deleted one', async () => {
      status.lookup.mockRejectedValue(identityAnswered(404, ERROR_CODE.USER_NOT_FOUND));

      const response = await get('/signed-in');

      expect(response.status).toBe(401);
      expect(response.body.errorCode).toBe(ERROR_CODE.INVALID_TOKEN);
    });
  });

  describe('what the route asks for', () => {
    const asOrganizer = (path: string, tenantStatus = 'active') => {
      status.lookup.mockResolvedValue({ user: 'active', tenant: tenantStatus });
      return get(path).set('X-Tenant-Id', TENANT);
    };

    const refusedAsMissingPermission = (response: request.Response) => {
      expect(response.status).toBe(403);
      expect(response.body.errorCode).toBe(ERROR_CODE.INSUFFICIENT_PERMISSIONS);
    };

    it('refuses a private route that asks for nothing, so no route is open by accident', async () => {
      refusedAsMissingPermission(await get('/unmarked'));
    });

    it('refuses it without asking identity, which would only slow the refusal down', async () => {
      await get('/unmarked');

      expect(status.lookup).not.toHaveBeenCalled();
    });

    describe('@RequireAnyRole', () => {
      it('accepts the role the caller has in the tenant of the request', async () => {
        expect((await asOrganizer('/organizer-only')).status).toBe(200);
      });

      it('accepts any one of several roles', async () => {
        expect((await asOrganizer('/any-staff')).status).toBe(200);
      });

      it('does not count the tenant role when the request names no tenant', async () => {
        refusedAsMissingPermission(await get('/organizer-only'));
      });

      it('does not count a role the caller only has in another tenant', async () => {
        const token = tokenFor({
          memberships: { [TENANT]: 'door_staff', [OTHER_TENANT]: 'organizer' },
        });

        refusedAsMissingPermission(await get('/organizer-only', token).set('X-Tenant-Id', TENANT));
      });

      it('accepts the platform role', async () => {
        const response = await get('/admin-only', tokenFor({ role: 'admin', memberships: {} }));

        expect(response.status).toBe(200);
      });

      it('refuses a role the caller does not have', async () => {
        refusedAsMissingPermission(await get('/admin-only'));
      });

      it('still counts the tenant role of a frozen tenant', async () => {
        expect((await asOrganizer('/organizer-only', 'frozen')).status).toBe(200);
      });

      it('stops counting the tenant role of a disabled tenant', async () => {
        refusedAsMissingPermission(await asOrganizer('/organizer-only', 'disabled'));
      });
    });

    describe('@RequireAllPermissions', () => {
      it('accepts the permissions of the role in the tenant of the request', async () => {
        expect((await asOrganizer('/publish')).status).toBe(200);
      });

      it('does not give the permissions of a tenant role to a request that names no tenant', async () => {
        refusedAsMissingPermission(await get('/publish'));
      });

      it('accepts a permission of the platform role', async () => {
        expect((await get('/book')).status).toBe(200);
      });

      it('needs every permission, not just one', async () => {
        expect((await asOrganizer('/view-and-publish')).status).toBe(200);

        const token = tokenFor({ memberships: { [TENANT]: 'door_staff' } });
        status.lookup.mockResolvedValue({ user: 'active', tenant: 'active' });
        refusedAsMissingPermission(
          await get('/view-and-publish', token).set('X-Tenant-Id', TENANT)
        );
      });

      it('limits a frozen tenant to viewing', async () => {
        expect((await asOrganizer('/view-venues', 'frozen')).status).toBe(200);
        refusedAsMissingPermission(await asOrganizer('/publish', 'frozen'));
      });

      it('takes everything the tenant role grants from a disabled tenant', async () => {
        refusedAsMissingPermission(await asOrganizer('/view-venues', 'disabled'));
      });

      it('leaves the platform permissions of a member of a disabled tenant alone', async () => {
        const response = await asOrganizer('/book', 'disabled');

        expect(response.status).toBe(200);
      });
    });

    it('needs the role and the permissions when a route asks for both', async () => {
      expect((await asOrganizer('/organizer-who-publishes')).status).toBe(200);
      // The role matches, the permission is limited by the frozen tenant
      refusedAsMissingPermission(await asOrganizer('/organizer-who-publishes', 'frozen'));
    });
  });

  describe('the identity headers a service receives', () => {
    const spoofed = {
      'X-User-Id': '11111111-1111-4111-8111-111111111111',
      'X-Platform-Role': 'admin',
      'X-Tenant-Role': 'organizer',
    };

    it('are the ones the gateway verified, for a request that names no tenant', async () => {
      const response = await get('/echo');

      expect(response.body).toMatchObject({ 'x-user-id': USER, 'x-platform-role': 'attendee' });
      expect(response.body).not.toHaveProperty('x-tenant-id');
      expect(response.body).not.toHaveProperty('x-tenant-role');
    });

    it('add the tenant and the role in it, for a request that names a tenant', async () => {
      const response = await get('/echo').set('X-Tenant-Id', TENANT);

      expect(response.body).toMatchObject({
        'x-user-id': USER,
        'x-platform-role': 'attendee',
        'x-tenant-id': TENANT,
        'x-tenant-role': 'organizer',
      });
    });

    it('replace the ones a client sent, which it could have made up', async () => {
      const response = await get('/echo').set(spoofed);

      expect(response.body).toMatchObject({ 'x-user-id': USER, 'x-platform-role': 'attendee' });
      // It sent a tenant role and no tenant: it acts for no tenant, so there is no role either
      expect(response.body).not.toHaveProperty('x-tenant-role');
    });

    it('leave out the tenant role of a disabled tenant, which the guard no longer counts', async () => {
      status.lookup.mockResolvedValue({ user: 'active', tenant: 'disabled' });

      const response = await get('/echo').set('X-Tenant-Id', TENANT);

      expect(response.body['x-tenant-id']).toBe(TENANT);
      expect(response.body).not.toHaveProperty('x-tenant-role');
    });

    it('keep the tenant role of a frozen tenant', async () => {
      status.lookup.mockResolvedValue({ user: 'active', tenant: 'frozen' });

      const response = await get('/echo').set('X-Tenant-Id', TENANT);

      expect(response.body['x-tenant-role']).toBe('organizer');
    });

    it('are all removed from a public route, and none is set', async () => {
      const response = await request(app.getHttpServer())
        .get('/public-echo')
        .set({ ...spoofed, 'X-Tenant-Id': TENANT });

      for (const header of ['x-user-id', 'x-platform-role', 'x-tenant-id', 'x-tenant-role']) {
        expect(response.body).not.toHaveProperty(header);
      }
    });

    it('leave the other headers alone', async () => {
      const correlationId = '3b241101-e2bb-4255-8caf-4136c566a962';
      const response = await get('/echo')
        .set('X-Request-Source', 'pwa')
        .set('X-Correlation-Id', correlationId);

      expect(response.body['x-request-source']).toBe('pwa');
      expect(response.body['x-correlation-id']).toBe(correlationId);
    });
  });

  it('never lets a request through when identity cannot answer', async () => {
    status.lookup.mockRejectedValue(new ServiceUnavailableException());

    const response = await get('/signed-in');

    expect(response.status).toBe(503);
  });
});
