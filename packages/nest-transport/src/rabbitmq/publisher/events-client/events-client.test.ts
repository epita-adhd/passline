import 'reflect-metadata';
import { Inject, Injectable, Module } from '@nestjs/common';
import { ClientProxy, ClientRMQ } from '@nestjs/microservices';
import { Test } from '@nestjs/testing';
import { ClsModule } from 'nestjs-cls';
import { describe, expect, it } from 'vitest';
import { EventsClientModule } from './events-client.module';
import { rabbitMqOptions } from '../../consumer/consumer.options';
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

  it('declares the exchange exactly as the consumers do, or RabbitMQ refuses the second one', () => {
    const publisher = rabbitMqClientOptions().options;
    const consumer = rabbitMqOptions('booking').options;

    expect(publisher).toMatchObject({
      exchange: consumer?.exchange,
      exchangeType: consumer?.exchangeType,
      exchangeArguments: consumer?.exchangeArguments,
    });
  });

  it('sends the events nobody is listening for yet to the unroutable exchange', () => {
    expect(rabbitMqClientOptions().options).toMatchObject({
      exchangeArguments: { 'alternate-exchange': 'passline.events.unroutable' },
    });
  });
});
