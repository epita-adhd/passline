import { Module } from '@nestjs/common';
import { ApiRequestModule } from '@epita-adhd/nest-transport';
import { DocsController } from './docs.controller';

@Module({
  imports: [ApiRequestModule],
  controllers: [DocsController],
})
export class DocsModule {}
