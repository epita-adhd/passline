import { NotFoundException } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

/**
 * Hides a route from everyone who didn't open it through localhost.
 * nginx passes on the host the visitor used, so on the public domain this is a 404.
 */
export function localOnly(request: Request, _response: Response, next: NextFunction): void {
  next(request.hostname === 'localhost' ? undefined : new NotFoundException());
}
