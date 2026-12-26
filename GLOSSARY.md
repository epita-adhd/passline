# Passline

An event ticketing platform. Organizations sell tickets to their events, attendees buy and hold them, and door staff check them at the entrance.

## Tenants

**Tenant**:
An organization that sells tickets. Its venues, events, ticket categories and door staff belong to it and are never visible to another tenant.
_Avoid_: Organization, account, customer, company

**Tenant status**:
Whether a tenant can be used: `active`, `frozen` or `disabled`. Only an admin changes it.
_Avoid_: State, tenant state

**Frozen**:
A tenant that is temporarily blocked. Its members can still view and keep checking tickets already sold, but cannot change anything. New bookings for its events are refused and its events leave the public listing.
_Avoid_: Suspended (that is for a user), paused, locked

**Disabled**:
A tenant that is switched off. Its members can do nothing as members. Its events are hidden and cannot be booked. Tickets already sold stay with their holders.
_Avoid_: Deleted, deactivated

**Tenant-scoped**:
Data that belongs to one tenant and is only reachable inside that tenant. Events, venues, ticket categories, and the bookings and tickets made for them are. Users are not.
_Avoid_: Tenant-specific, per-tenant

**Tenant-less request**:
A request that acts for no tenant. An attendee browsing events or reading their own tickets makes one.
_Avoid_: Public request, anonymous request, global request

## People and roles

**User**:
A person with an account. The same user can be an attendee, an organizer in one tenant and door staff in another.
_Avoid_: Customer, member (a member is a user with a membership)

**Platform role**:
What a user is on the whole platform, outside any tenant: `attendee` or `admin`.
_Avoid_: Global role, system role

**Tenant role**:
What a user is inside one tenant: `organizer` or `door_staff`. A user can have a different one in each tenant.
_Avoid_: Local role, scoped role

**Membership**:
A user's tenant role in one tenant. It is how a user is known to belong to a tenant.
_Avoid_: Assignment, tenant link

**Attendee**:
A user who buys and holds tickets. Attendees belong to no tenant and act across the whole platform.
_Avoid_: Customer, buyer, guest

**Organizer**:
A member who manages a tenant's venues, events, ticket categories and door staff.
_Avoid_: Owner, manager, host

**Door staff**:
A member who checks tickets at the entrance of a tenant's events.
_Avoid_: Scanner, usher, validator

**Admin**:
A platform role that manages users and tenants: creates a tenant together with its first organizer, and freezes, disables or reactivates it. An admin acts on no tenant's events.
_Avoid_: Superuser, root, platform owner

## Access

**Permission**:
A `resource:action` pair such as `booking:view` that says what kind of thing a user may do. It does not say on which rows.
_Avoid_: Right, privilege, scope

**Access token**:
A short-lived signed token that says who the user is, their platform role and their memberships. Identity signs it and the gateway checks it. The browser holds it in a cookie it cannot read.
_Avoid_: Session, JWT (the format, not the thing)

**Refresh token**:
A long-lived token that can be spent once to get a new access token. Using one twice ends the whole sign-in.
_Avoid_: Remember-me token

**Acting in a tenant**:
Making a request as a member of a tenant, under the tenant role of the membership. It is checked against the user's memberships. An attendee booking a ticket is not acting in the event's tenant.
_Avoid_: Switching tenant, impersonating
