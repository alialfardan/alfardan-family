import test from 'node:test';
import assert from 'node:assert/strict';
import { blockedParts, isAllowedAttachment } from '../../src/firebase/pendingGuard.ts';
import { describeChange } from '../../src/utils/changeDiff.ts';

const id = (k) => k;
const person = { id: 'o1', before: null, after: { k: 'o1' } };

test('الأقسام التي يستعملها المشرف فعلاً مسموحة', () => {
  for (const collection of ['member_avatars', 'grave_photos', 'family_videos', 'notable_figures', 'archival_photos'])
    assert.equal(isAllowedAttachment({ collection, key: 'o1', op: 'set' }), true, collection);
  assert.equal(isAllowedAttachment({ collection: 'grave_photos', key: 'o1', op: 'delete' }), true);
  assert.equal(isAllowedAttachment({ collection: 'settings', key: 'familyNews', op: 'set' }), true);
  assert.deepEqual(blockedParts({ people: [person], attachments: [] }, id), []);
});
test('منح صلاحيات أو كتابة إعدادات أو مسار متداخل: ممنوع', () => {
  for (const a of [
    { collection: 'admin_roles', key: 'u', op: 'set' },
    { collection: 'settings', key: 'ownerProfile', op: 'set' },
    { collection: 'settings', key: 'familyNews', op: 'delete' },
    { collection: 'family_tree', key: 'meta', op: 'delete' },
    { collection: 'family_videos', key: 'a/b/c', op: 'set' },
    { collection: 'member_avatars/x/admin_roles', key: 'u', op: 'set' },
    { collection: 'family_videos', key: 'v', op: 'other' }, null
  ]) assert.equal(isAllowedAttachment(a), false, JSON.stringify(a));
  assert.equal(blockedParts({ attachments: [{ collection: 'admin_roles', key: 'u', op: 'set' }] }, id).length, 1);
});
test('مستند شخص غير الشخص المعروض في المراجعة: ممنوع', () => {
  assert.equal(blockedParts({ people: [{ id: 'o2', after: { k: 'o1' } }] }, id).length, 1);
  assert.equal(blockedParts({ people: [{ id: 'o1/x/y', after: { k: 'o1/x/y' } }] }, id).length, 1);
});
test('الجزء الممنوع يظهر للمدير بالأحمر ولا يُخفى', () => {
  const d = describeChange({ people: [], attachments: [{ collection: 'admin_roles', key: 'u', op: 'set', data: {} }] }, () => null);
  assert.equal(d.hasDanger, true);
  assert.equal(d.sections[0].section, 'جزء غير مسموح');
});
