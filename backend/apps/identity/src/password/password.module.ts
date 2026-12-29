import { Module } from '@nestjs/common';
import { BcryptPasswordHasher } from './bcrypt-password-hasher';

@Module({
  providers: [BcryptPasswordHasher],
  exports: [BcryptPasswordHasher],
})
export class PasswordModule {}
