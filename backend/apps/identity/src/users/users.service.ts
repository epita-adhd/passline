import {
  ERROR_CODE,
  EVENT_TYPES,
  userRegisteredPayloadSchema,
  type RegisteredUser,
  type RegisterRequest,
} from '@epita-adhd/contracts';
import { EventPublisher } from '@epita-adhd/nest-transport';
import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryFailedError } from 'typeorm';
import { BcryptPasswordHasher } from '../password/bcrypt-password-hasher';
import { UserEntity } from './entities/user.entity';

/** Postgres error code for a unique constraint violation, and the constraint on `users.email`. */
const UNIQUE_VIOLATION = '23505';
const EMAIL_CONSTRAINT = 'users_email_key';

@Injectable()
export class UsersService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly passwordHasher: BcryptPasswordHasher,
    private readonly events: EventPublisher
  ) {}

  /**
   * Creates an active attendee and publishes `user.registered`. The user and the event are
   * saved in one transaction, so there is never one without the other.
   */
  async register({ email, name, password }: RegisterRequest): Promise<RegisteredUser> {
    // Outside the transaction: hashing takes a few hundred ms, no need to hold a connection for it
    const passwordHash = await this.passwordHasher.hash(password);

    try {
      return await this.dataSource.transaction(async (manager) => {
        const user = await manager.save(
          UserEntity,
          manager.create(UserEntity, { email, name, passwordHash })
        );

        await this.events.publish(
          manager,
          {
            type: EVENT_TYPES.USER_REGISTERED,
            producer: 'identity',
            payload: { userId: user.id, email: user.email, name: user.name },
          },
          userRegisteredPayloadSchema
        );

        return { id: user.id, email: user.email, name: user.name, role: user.role };
      });
    } catch (error) {
      if (isEmailTaken(error)) {
        throw new ConflictException({
          message: 'An account with this email already exists',
          errorCode: ERROR_CODE.EMAIL_ALREADY_REGISTERED,
        });
      }
      throw error;
    }
  }
}

function isEmailTaken(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) {
    return false;
  }
  const { code, constraint } = error.driverError as { code?: string; constraint?: string };
  return code === UNIQUE_VIOLATION && constraint === EMAIL_CONSTRAINT;
}
