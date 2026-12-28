import { ERROR_CODE } from '@epita-adhd/contracts';
import { AuthenticationError } from '@nestjs/authentication';

/**
 * The one answer to a wrong email, a wrong password and a suspended account: they must look
 * alike, or the answer tells an attacker which emails have an account.
 */
export const invalidCredentials = () =>
  new AuthenticationError('Invalid email or password', { code: ERROR_CODE.INVALID_CREDENTIALS });

/** A token that passed verification but whose claims are not the ones identity signs. */
export const invalidToken = () =>
  new AuthenticationError('The access token has unexpected claims', {
    code: ERROR_CODE.INVALID_TOKEN,
  });
