import { describe, expect, it } from 'vitest';
import { permissionSchema } from './permission';

describe('permissionSchema', () => {
  it.each(['booking:view', 'booking:create', 'event:publish', 'check_in:create', 'api_key:delete'])(
    'accepts %s',
    (permission) => {
      expect(permissionSchema.parse(permission)).toBe(permission);
    }
  );

  it.each([
    'booking',
    'booking:',
    ':view',
    'booking:fly',
    'bookings:view',
    'Booking:view',
    'booking:View',
    ' booking:view',
    'booking:view ',
    'booking.view',
    '*',
    '',
    null,
    undefined,
    1,
  ])('rejects %j', (permission) => {
    expect(permissionSchema.safeParse(permission).success).toBe(false);
  });
});
