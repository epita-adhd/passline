export interface HealthModuleOptions {
  /**
   * Whether readiness depends on this service's own database.
   * Set to `false` for services without one (the gateway).
   * @default true
   */
  database?: boolean;
}
