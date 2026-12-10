import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { FetchHealthIndicator, HealthCheckResult, HealthCheckService } from '@nestjs/terminus';
import { SERVICES, ServiceName, serviceUrl } from './services';
import type { OverallStatus, ServiceStates, StatusResponse } from './status.types';

/** Every service exposes its readiness check at this path (see @epita-adhd/nest-observability). */
const READINESS_PATH = '/health/ready';

/** A service that hasn't answered within this time is reported as down. */
const READINESS_TIMEOUT = '2s';

/**
 * Works out which downstream services are up, for the public status page.
 *
 * This is deliberately NOT part of the gateway's own /health/ready. Readiness
 * must not depend on downstream services: if it did, one service outage would
 * pull both gateways out of rotation and take down every route, including the
 * ones that still work.
 */
@Injectable()
export class StatusService {
  constructor(
    private readonly health: HealthCheckService,
    private readonly http: FetchHealthIndicator
  ) {}

  /** Asks every downstream service whether it is ready and summarises the answers. */
  async getStatus(): Promise<StatusResponse> {
    const result = await this.checkDownstreamServices();
    const services = this.toServiceStates(result);

    return { status: this.summarize(services), services };
  }

  /**
   * Calls the readiness endpoint of every downstream service, in parallel.
   *
   * Terminus throws a 503 as soon as one indicator is down. For a status page
   * that is an expected answer, not an error, so the result carried by the
   * exception is unwrapped and returned like a successful one.
   */
  private async checkDownstreamServices(): Promise<HealthCheckResult> {
    try {
      return await this.health.check(SERVICES.map((name) => this.readinessCheckOf(name)));
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        return error.getResponse() as HealthCheckResult;
      }
      throw error;
    }
  }

  /** A Terminus indicator that is `up` when the service's readiness endpoint answers 2xx. */
  private readinessCheckOf(name: ServiceName) {
    const url = `${serviceUrl(name)}${READINESS_PATH}`;

    return () => this.http.pingCheck(name, url).withTimeout(READINESS_TIMEOUT);
  }

  /**
   * Reduces Terminus' detailed result to up/down per service.
   *
   * The raw details also carry error messages (hostnames, ports, status
   * texts) that must not be exposed on a public endpoint.
   */
  private toServiceStates(result: HealthCheckResult): ServiceStates {
    const states = {} as ServiceStates;

    for (const name of SERVICES) {
      states[name] = result.details?.[name]?.status === 'up' ? 'up' : 'down';
    }

    return states;
  }

  private summarize(services: ServiceStates): OverallStatus {
    const everyServiceIsUp = Object.values(services).every((state) => state === 'up');

    return everyServiceIsUp ? 'ok' : 'degraded';
  }
}
