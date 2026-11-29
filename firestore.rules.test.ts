import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const rulesSource = fs.readFileSync('firestore.rules', 'utf8');

test('Dirty Dozen security invariants are enforced in firestore.rules', () => {
  // 1. Blanket room enumeration denied
  assert.match(rulesSource, /match \/rooms\/\{roomCode\}[\s\S]*allow list:\s*if false;/);

  // 2. Strict keys (hasAll + hasOnly) on Room, Seat, Member, Channel, Message, Typing
  assert.match(rulesSource, /function isValidRoom[\s\S]*data\.keys\(\)\.hasAll[\s\S]*data\.keys\(\)\.hasOnly/);
  assert.match(rulesSource, /function isValidMember[\s\S]*data\.keys\(\)\.hasAll[\s\S]*data\.keys\(\)\.hasOnly/);
  assert.match(rulesSource, /function isValidMessage[\s\S]*data\.keys\(\)\.hasAll[\s\S]*data\.keys\(\)\.hasOnly/);

  // 3 & 4. Strict 6-person capacity & seat range 1..6
  assert.match(rulesSource, /data\.maxMembers == 6/);
  assert.match(rulesSource, /data\.memberCount >= 0 && data\.memberCount <= 6/);
  assert.match(rulesSource, /seatId in \['1', '2', '3', '4', '5', '6'\]/);

  // 5. Seat ownership lock required for member creation
  assert.match(rulesSource, /seatOwnedByAfter\(roomCode, string\(incoming\(\)\.seat\), memberId\)/);

  // 6. Room code ID hardening regex
  assert.match(rulesSource, /code\.matches\('\^\[A-Z0-9\]\{4,8\}\$'\)/);

  // 7 & 8. Message requires existing channel & member
  assert.match(rulesSource, /channelExistsAfter\(roomCode, incoming\(\)\.channelId\)/);
  assert.match(rulesSource, /memberExistsAfter\(roomCode, incoming\(\)\.senderId\)/);

  // 9. Content size bound <= 2000
  assert.match(rulesSource, /data\.content\.size\(\) <= 2000/);

  // 10. Immutable fields on message update
  assert.match(rulesSource, /incoming\(\)\.senderId == existing\(\)\.senderId/);
  assert.match(rulesSource, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);

  // 11. Cannot edit soft-deleted messages
  assert.match(rulesSource, /existing\(\)\.deleted == false[\s\S]*incoming\(\)\.edited == true/);

  // 12. Temporal integrity via request.time
  assert.match(rulesSource, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesSource, /incoming\(\)\.updatedAt == request\.time/);

  // 13. Voice message size & data URL bounds
  assert.match(rulesSource, /data\.audioData\.size\(\) <= 500000/);
  assert.match(rulesSource, /data\.audioDuration >= 0 && data\.audioDuration <= 120/);

  // 14. Attachment size, chunk limits, and non-enumeration
  assert.match(rulesSource, /function isValidFileMeta/);
  assert.match(rulesSource, /function isValidFileChunk/);
  assert.match(rulesSource, /data\.attachmentSize <= 20971520/);
  assert.match(rulesSource, /data\.byteSize <= 20971520/);
  assert.match(rulesSource, /data\.totalChunks <= 64/);
  assert.match(rulesSource, /match \/files\/\{fileId\}[\s\S]*allow list:\s*if false;/);
});
