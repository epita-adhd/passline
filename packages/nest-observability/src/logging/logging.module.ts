import {
  CAUSATION_ID_KEY,
  CORRELATION_ID_HEADER,
  CORRELATION_ID_KEY,
  TENANT_ID_HEADER,
  TENANT_ID_KEY,
  USER_ID_KEY,
  tenantIdSchema,
} from '@epita-adhd/contracts';
import { DynamicModule, ExecutionContext, Logger, Module } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ClsServiceManager } from 'nestjs-cls';
import {
  Logger as JsonLogger,
  LoggerModule,
  type MicroserviceParams,
  getRpcInfo,
} from 'nestjs-pino';
import { type DestinationStream, stdSerializers, stdTimeFunctions } from 'pino';
import type { Options } from 'pino-http';
import { maskEmails } from './mask-emails';
import { REDACT_PATHS } from './sensitive-fields';

export interface LoggingOptions {
  /** Name of the service, written on every line. */
  service: string;
  /** Where the lines go. Defaults to stdout; tests pass their own to read them. */
  stream?: DestinationStream;
}

/**
 * Makes a service log one JSON line per entry, with the IDs of the current request or
 * event, and with sensitive fields hidden. Import once, in the root module, and use
 * the logger in `main.ts`. The rest of the code keeps using Nest's `Logger`.
 *
 * @example
 * // main.ts, with `Logger` from nestjs-pino
 * const app = await NestFactory.create(BookingModule, { bufferLogs: true });
 * app.useLogger(app.get(Logger));
 *
 * // anywhere else, with `Logger` from @nestjs/common
 * this.logger.log({ holdId }, 'Hold created');
 */
@Module({})
export class LoggingModule {
  // Set here already, and the lines held back by `bufferLogs` written: a service whose database
  // is down never reaches `useLogger` in its `main.ts`. Only a failure before this module is
  // created, like a missing provider, is still plain text.
  constructor(logger: JsonLogger) {
    Logger.overrideLogger(logger);
    Logger.flush();
  }

  static forRoot({ service, stream }: LoggingOptions): DynamicModule {
    const options = pinoOptions(service);

    return {
      module: LoggingModule,
      imports: [
        LoggerModule.forRoot({
          pinoHttp: stream ? [options, stream] : options,
          microservice: eventLineOptions,
        }),
      ],
    };
  }
}

/**
 * Logs why a service could not start (RabbitMQ is down, for example), then stops it.
 * Otherwise Node prints the error itself, as plain text.
 *
 * @example
 * void bootstrap().catch(exitOnStartupError);
 */
export function exitOnStartupError(err: unknown): void {
  new Logger('Bootstrap').fatal({ err }, 'The service failed to start');
  process.exit(1);
}

function pinoOptions(service: string): Options<Request, Response> {
  return {
    base: { service },
    timestamp: stdTimeFunctions.isoTime,
    formatters: { level: (label) => ({ level: label }), log: withErrorFields },
    mixin: currentIds,
    serializers: { err: errorFields, error: errorFields },
    redact: { paths: REDACT_PATHS, censor: '[HIDDEN]' },
    hooks: {
      streamWrite: maskEmails,
      // `redact` throws on a few objects, like a URL or a Buffer, and logging must never break
      // its caller. Each attempt logs less than the one before.
      logMethod(args, method) {
        const [fields] = args as unknown[] as [object];
        const message = args.find((arg) => typeof arg === 'string');
        const attempts = [
          () => method.apply(this, args),
          () => method.apply(this, [withoutObjects(fields), message]),
          () => method.apply(this, [{ fieldsDropped: Object.keys(fields) }, message]),
        ];

        for (const attempt of attempts) {
          try {
            return attempt();
          } catch {
            // Try the next one
          }
        }
      },
    },

    // Without these, pino-http logs the headers of every request
    quietReqLogger: true,
    quietResLogger: true,
    customSuccessObject: (request, response, { responseTime }) =>
      requestFields(request, response, responseTime),
    customErrorObject: (request, response, _error, { responseTime }) =>
      requestFields(request, response, responseTime),

    // The correlation ID already identifies the request
    genReqId: () => undefined as never,
    customLogLevel: (_request, response) => (response.statusCode >= 500 ? 'error' : 'info'),
    autoLogging: { ignore: (request) => request.originalUrl.startsWith('/health/') },
  };
}

/** Keeps the simple values and the errors, and names the fields it drops. */
function withoutObjects(fields: object) {
  const isSafe = ([, value]: [string, unknown]) =>
    typeof value !== 'object' || value === null || value instanceof Error;
  const entries = Object.entries(fields);
  const safeEntries = entries
    .filter(isSafe)
    .map(([name, value]) => [name, value instanceof Error ? unfrozen(value) : value]);

  return {
    ...Object.fromEntries(safeEntries),
    fieldsDropped: entries.filter((entry) => !isSafe(entry)).map(([name]) => name),
  };
}

/** pino marks the errors it serializes, which fails on a frozen one. */
function unfrozen(error: Error) {
  if (Object.isExtensible(error)) return error;

  const copy = new Error(error.message);
  copy.stack = error.stack;
  return copy;
}

/** Logs an error the same way under any name, not only `err`, which pino-http takes care of. */
function withErrorFields(fields: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(fields).map(([name, value]) => [
      name,
      name !== 'err' && value instanceof Error ? errorFields(stdSerializers.err(value)) : value,
    ])
  );
}

/**
 * The fields of an error already serialized by pino. Only these: a database error also
 * carries the values of the failed query. Always an object, so the field keeps one type.
 */
function errorFields(value: unknown) {
  if (typeof value !== 'object' || value === null) return { message: String(value) };
  if (!('stack' in value)) return value;

  const { type, message, stack } = value as Record<string, unknown>;
  return { type, message, stack };
}

/** The line written once an event has been handled. Its payload is never logged. */
const eventLineOptions: MicroserviceParams = {
  quietRpcLogger: true,
  quietResLogger: true,
  genReqId: () => undefined as never,
  customSuccessObject: (context, _result, value) => eventFields(context, value),
  customErrorObject: (context, err, value) => ({ ...eventFields(context, value), err }),
};

function eventFields(context: ExecutionContext, value: object) {
  const { pattern, handler } = getRpcInfo(context);

  return { event: pattern, handler, durationMs: (value as { responseTime: number }).responseTime };
}

/** The IDs stored for the request or event being handled. Read again for every line. */
function currentIds() {
  const cls = ClsServiceManager.getClsService();
  const read = (key: string) => (cls.isActive() ? cls.get<string | undefined>(key) : null) ?? null;

  return {
    correlationId: read(CORRELATION_ID_KEY),
    causationId: read(CAUSATION_ID_KEY),
    tenantId: read(TENANT_ID_KEY),
    userId: read(USER_ID_KEY),
  };
}

/** The route Nest gives a request when only a middleware matched it. */
const WILDCARD_ROUTE = /^\/\{\*\w+\}$/;

function requestFields(request: Request, response: Response, durationMs: number) {
  const tenantId = tenantIdSchema.safeParse(request.headers[TENANT_ID_HEADER.toLowerCase()]);
  const route = (request.route as { path?: string } | undefined)?.path;

  return {
    // From the headers: the line of a request the client gave up on is written outside its context
    correlationId: response.getHeader(CORRELATION_ID_HEADER) ?? null,
    tenantId: tenantId.data ?? null,
    method: request.method,
    route: route && WILDCARD_ROUTE.test(route) ? undefined : route,
    path: request.originalUrl.split('?')[0],
    status: response.writableFinished ? response.statusCode : null,
    durationMs,
  };
}
