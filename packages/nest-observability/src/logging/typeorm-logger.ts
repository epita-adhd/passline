import { Logger } from '@nestjs/common';
import { AbstractLogger, type LogLevel, type LogMessage } from 'typeorm';

/**
 * Sends what TypeORM logs to the logger of the service, instead of plain text on the
 * console. With the default settings that is only a failed migration.
 *
 * @example
 * TypeOrmModule.forRoot({ type: 'postgres', logger: new TypeOrmLogger() })
 */
export class TypeOrmLogger extends AbstractLogger {
  private readonly logger = new Logger('TypeORM');

  protected writeLog(level: LogLevel, logMessage: LogMessage | LogMessage[]) {
    const messages = [logMessage].flat();
    // Never the `parameters`: they are the values of the query
    const text = messages
      .map(({ prefix, message }) => (prefix ? `${prefix}: ${message}` : message))
      .join(', ');

    // TypeORM only uses this type for failures
    if (messages[0]?.type === 'migration') this.logger.error(text);
    else if (level === 'warn') this.logger.warn(text);
    else this.logger.log(text);
  }
}
