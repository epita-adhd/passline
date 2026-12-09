import type { ServiceName } from './services';

/** Whether a single downstream service is ready to serve traffic. */
export type ServiceState = 'up' | 'down';

/** `ok` when every service is up, `degraded` when at least one is down. */
export type OverallStatus = 'ok' | 'degraded';

/** The state of every known downstream service, keyed by service name. */
export type ServiceStates = Record<ServiceName, ServiceState>;

/** Body returned by `GET /status`. */
export interface StatusResponse {
  status: OverallStatus;
  services: ServiceStates;
}
