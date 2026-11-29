# Security Specification — Altılı (6-Person Serverless Chat)

## Architecture & Access Model
- **Anonymous Room-Code Access**: Users join rooms on Web and Android Capacitor APK (`http://localhost`) using a shared secret `roomCode` (`^[A-Z0-9]{4,8}$`) and a display name, without requiring a separate server or Google account popup (which is blocked inside Android WebViews).
- **No PII Stored**: No email addresses, phone numbers, or addresses are persisted anywhere in Firestore.
- **No Room Enumeration**: `allow list: if false;` on `/rooms` prevents scraping or discovering room codes. Clients can only `get` a room when they already possess its exact `roomCode`.

## Data Invariants
1. **Strict 6-Seat Capacity**: `room.maxMembers == 6`, `0 <= room.memberCount <= 6`, `seatId in ['1','2','3','4','5','6']`, and every created `Member` must atomically occupy an existing/new `Seat` document (`existsAfter` / `exists`).
2. **Master Gate Relational Integrity**: No `Channel`, `Message`, or `TypingStatus` can exist without an existing parent `Room`. No `Message` can be created without an existing `Channel` and an existing `Member` (`senderId`) in that room.
3. **Immutability**: `room.code`, `room.createdAt`, `room.maxMembers`, `member.id`, `member.seat`, `member.joinedAt`, `message.id`, `message.channelId`, `message.senderId`, `message.createdAt` cannot be modified after creation.
4. **Action-Based Updates & Strict Keys**: Every `create` checks `keys().hasAll(...) && keys().hasOnly(...)`; every `update` separates permitted actions with `affectedKeys().hasOnly(...)` and runs `isValid[Entity](incoming())`.
5. **Temporal Integrity**: All `createdAt`, `updatedAt`, `joinedAt`, `claimedAt` timestamps are strictly verified against `request.time`.

## The "Dirty Dozen" Adversarial Payloads (Must All Be Denied)
1. **Blanket Room Enumeration (`list /rooms`)**: Attempting to query `/rooms` without knowing a specific `roomCode`.
2. **Ghost / Shadow Field Injection on Room Create**: Creating `/rooms/TEST01` with an extra `{ isAdmin: true }` field.
3. **Capacity Bypass (`maxMembers: 99`)**: Creating `/rooms/TEST02` with `maxMembers: 99` or `memberCount: 7`.
4. **Invalid Seat Slot (`seats/7`)**: Creating `/rooms/HALKA6/seats/7` with `seat: 7` to break the 6-person limit.
5. **Orphaned Member Without Seat**: Creating `/rooms/HALKA6/members/m_orphan` without an accompanying `/seats/{seat}` lock document.
6. **Spoofed / Non-Existent Room Code ID Poisoning**: Attempting `get` or `create` with a 200-char or lowercase room code `/rooms/invalid_long_code_id`.
7. **Orphaned Message in Missing Channel**: Creating a message referencing `channelId: "nonexistent"` when that channel doc does not exist.
8. **Spoofed Sender Not in Room**: Creating a message with `senderId: "ghost_user"` when `/rooms/HALKA6/members/ghost_user` does not exist.
9. **Oversized Content DoS (>2000 chars)**: Creating or editing a message with a 2500-character `content` string.
10. **Immutable Field Tampering on Message Edit**: Updating a message with `affectedKeys` including `senderId` or `createdAt` or `channelId`.
11. **Editing a Soft-Deleted Message**: Updating `content` on a message where `existing().deleted == true`.
12. **Client-Forged Timestamp**: Creating a message or room with a client-supplied past timestamp instead of `request.time`.
