import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanInquiry, renderInquiry, INQUIRY_FIELDS } from '../inquiry.mjs';

const good = () => ({ name: 'Sam Sample', email: 'sam@example.com', phone: '(555) 123-4567', date: '2026-12-01', looking: 'A family session', location: 'Brooklyn', heard: '', message: 'Hello,\nwe would love photos.', site: 'Studio', labels: { looking: 'What kind of photography?' } });

test('a good inquiry is accepted, blank optional fields are dropped, renamed labels are kept', () => {
  const r = cleanInquiry(good());
  assert.equal(r.ok, true);
  assert.equal(r.values.name, 'Sam Sample');
  assert.equal(r.values.heard, undefined);
  assert.equal(r.values.message, 'Hello,\nwe would love photos.');
  assert.equal(r.labels.looking, 'What kind of photography?');
  assert.equal(r.labels.name, 'Name');
  assert.equal(r.site, 'Studio');
});

test('required fields, a real-looking email, plain text and length limits are enforced', () => {
  for (const id of ['name', 'email', 'message']) assert.equal(cleanInquiry({ ...good(), [id]: '  ' }).field, id);
  assert.equal(cleanInquiry({ ...good(), email: 'not an email' }).field, 'email');
  assert.equal(cleanInquiry({ ...good(), email: 'a@b.com\nBcc: x@y.com' }).field, 'email', 'no header injection through the reply address');
  assert.equal(cleanInquiry({ ...good(), name: { x: 1 } }).field, 'name');
  assert.equal(cleanInquiry({ ...good(), message: 'x'.repeat(5001) }).field, 'message');
  assert.equal(cleanInquiry(null).ok, false);
  assert.equal(cleanInquiry('nope').ok, false);
});

test('a filled honeypot looks like success to a bot but is marked as spam', () => {
  assert.deepEqual(cleanInquiry({ ...good(), website: 'http://spam.example' }), { ok: true, spam: true });
});

test('single-line fields lose line breaks; extra fields are ignored', () => {
  const r = cleanInquiry({ ...good(), name: 'Sam\r\nSample', admin: 'yes' });
  assert.equal(r.values.name, 'Sam Sample');
  assert.equal(r.values.admin, undefined);
  assert.equal(INQUIRY_FIELDS.some((f) => f.id === 'admin'), false);
});

test('the email to the owner lists the answers, escapes HTML and replies to the visitor', () => {
  const r = cleanInquiry({ ...good(), name: 'Sam <b>Sample</b>', message: '<script>alert(1)</script>\nThanks' });
  const m = renderInquiry(r);
  assert.equal(m.replyTo, 'sam@example.com');
  assert.match(m.subject, /^New inquiry from Sam <b>Sample<\/b> · Studio$/);
  assert.ok(!/[\r\n]/.test(m.subject));
  assert.match(m.text, /What kind of photography\?: A family session/);
  assert.match(m.text, /Phone: \(555\) 123-4567/);
  assert.ok(!m.html.includes('<script>') && m.html.includes('&lt;script&gt;'));
  assert.ok(!m.html.includes('<b>Sample</b>'));
  assert.ok(m.html.includes('Brooklyn'));
});
