import { Public } from '@nestjs/authentication';
import { Controller, Get, Inject, UseFilters } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { HealthCheck, HealthCheckService, TypeOrmHealthIndicator } from '@nestjs/terminus';
import { HEALTH_OPTIONS } from './health.constants';
import type { HealthModuleOptions } from './health.options';

@Controller('health')
// A failed check keeps Terminus' own body (which dependency is down) instead of
// being rewritten by ProblemDetailsFilter
@UseFilters(BaseExceptionFilter)
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: TypeOrmHealthIndicator,
    @Inject(HEALTH_OPTIONS) private readonly options: Required<HealthModuleOptions>
  ) {}

  /**
   * Liveness: "is the process itself broken?"
   * Public: probes (nginx, Docker, Kubernetes) carry no access token.
   * No indicators on purpose. Answering at all proves the event loop and the
   * HTTP server work, and a restart can't fix a dependency outage, so
   * dependencies must never be checked here.
   */
  @Public()
  @Get('live')
  @HealthCheck()
  live() {
    return this.health.check([]);
  }

  /**
   * Readiness: "can this instance serve traffic right now?" Public, like `live`.
   * Checks what the service can't work without. A failure answers 503 and
   * takes the instance out of rotation without restarting it.
   */
  @Public()
  @Get('ready')
  @HealthCheck()
  ready() {
    return this.health.check(
      this.options.database ? [() => this.db.pingCheck('database').withTimeout('1s')] : []
    );
  }
}
