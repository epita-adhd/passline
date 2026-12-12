import 'reflect-metadata';
import { Inject, Injectable, Module } from '@nestjs/common';
import { ClientProxy, ClientRMQ } from '@nestjs/microservices';
import { Test } from '@nestjs/testing';
import { ClsModule } from 'nestjs-cls';
import { describe, expect, it } from 'vitest';
import { EventsClientModule } from './events-client.module';
import { rabbitMqClientOptions } from './events-client.options';
import { EVENTS_CLIENT } from './tokens';

@Injectable()
class Publisher {
  constructor(@Inject(EVENTS_CLIENT) readonly events: ClientProxy) {}
}

// Like a service's own module: it imports the client module and injects the client
@Module({
  imports: [ClsModule.forRoot({ global: true }), EventsClientModule.register()],
  providers: [Publisher],
})
class ServiceModule {}

describe('EventsClientModule', () => {
  it('lets the importing module inject the events client', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [ServiceModule] }).compile();

    expect(moduleRef.get(Publisher).events).toBeInstanceOf(ClientRMQ);
  });

  it('publishes persistent messages to the shared topic exchange', () => {
    const { options } = rabbitMqClientOptions();

    expect(options).toMatchObject({
      exchange: 'passline.events',
      exchangeType: 'topic',
      wildcards: true,
      persistent: true,
    });
  });

  it('declares no queue and leaves noAck alone', () => {
    const { options } = rabbitMqClientOptions();

    expect(options).not.toHaveProperty('queue');
    expect(options).not.toHaveProperty('noAck');
  });
});
