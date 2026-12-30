import 'reflect-metadata';
import { Controller, Get } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { describe, expect, it } from 'vitest';
import {
  getAccessRequirements,
  RequireAllPermissions,
  RequireAnyRole,
} from './access-requirements';

/** The context a guard gets when a request reaches `handler` of `controller`. */
const contextOf = (controller: new () => object, handler: (...args: never[]) => unknown) =>
  new ExecutionContextHost([], controller, handler);

const requirementsOf = (controller: new () => object, handler: (...args: never[]) => unknown) =>
  getAccessRequirements(new Reflector(), contextOf(controller, handler));

describe('what a route asks of the caller', () => {
  it('asks for nothing when the route has no decorator', () => {
    @Controller()
    class Plain {
      @Get()
      handler() {}
    }

    expect(requirementsOf(Plain, Plain.prototype.handler)).toEqual({ roles: [], permissions: [] });
  });

  it('lists the roles of @RequireAnyRole on a handler', () => {
    @Controller()
    class Admin {
      @RequireAnyRole('admin', 'organizer')
      @Get()
      handler() {}
    }

    expect(requirementsOf(Admin, Admin.prototype.handler).roles).toEqual(['admin', 'organizer']);
  });

  it('lists the permissions of @RequireAllPermissions on a handler', () => {
    @Controller()
    class Events {
      @RequireAllPermissions('event:update', 'event:publish')
      @Get()
      handler() {}
    }

    expect(requirementsOf(Events, Events.prototype.handler).permissions).toEqual([
      'event:update',
      'event:publish',
    ]);
  });

  describe('on a controller', () => {
    @RequireAnyRole('organizer')
    @RequireAllPermissions('event:view')
    @Controller()
    class Events {
      @Get()
      inherits() {}

      @RequireAnyRole('admin')
      @Get()
      ownRoles() {}

      @RequireAllPermissions('event:cancel')
      @Get()
      ownPermissions() {}
    }

    it('applies to every handler that says nothing of its own', () => {
      expect(requirementsOf(Events, Events.prototype.inherits)).toEqual({
        roles: ['organizer'],
        permissions: ['event:view'],
      });
    });

    it('is replaced, not merged, by the roles of a handler', () => {
      expect(requirementsOf(Events, Events.prototype.ownRoles)).toEqual({
        roles: ['admin'],
        permissions: ['event:view'],
      });
    });

    it('is replaced, not merged, by the permissions of a handler', () => {
      expect(requirementsOf(Events, Events.prototype.ownPermissions)).toEqual({
        roles: ['organizer'],
        permissions: ['event:cancel'],
      });
    });
  });
});
