import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SAMPLE_TEMPLATE,
  computeProgress,
  countOpenComments,
  createDemoState,
  decodeSharePayload,
  encodeSharePayload,
  filterTasks,
  formatRelativeTime,
  getInitials,
  parseChecklistOutline,
  parsedTasksToTaskItems,
  safeValidateState,
  serializeToMarkdown,
  splitInlineNote,
} from './checklist';

test('splitInlineNote separates title and optional note cleanly', () => {
  assert.deepEqual(splitInlineNote('Upload logo :: SVG preferred'), {
    title: 'Upload logo',
    note: 'SVG preferred',
  });
  assert.deepEqual(splitInlineNote('Confirm DNS'), {
    title: 'Confirm DNS',
    note: '',
  });
});

test('parseChecklistOutline parses tasks, subtasks, checkboxes, and notes', () => {
  const parsed = parseChecklistOutline(SAMPLE_TEMPLATE);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].title, 'Brand Assets & Copy');
  assert.equal(parsed[0].note, 'Please share everything in the project Drive folder');
  assert.equal(parsed[0].subtasks.length, 3);
  assert.equal(parsed[0].subtasks[0].completed, true);
  assert.equal(parsed[0].subtasks[0].note, 'Transparent background');
  assert.equal(parsed[0].subtasks[1].completed, false);
  assert.equal(parsed[2].subtasks.length, 2);
});

test('parseChecklistOutline handles tabs, headings, and blank lines', () => {
  const raw = `\n## Launch Prep\n\t- [x] Verify SSL :: Auto-renew\n\t- Enable redirects\n\n* Follow-up\n`;
  const parsed = parseChecklistOutline(raw);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].title, 'Launch Prep');
  assert.equal(parsed[0].subtasks[0].completed, true);
  assert.equal(parsed[0].subtasks[0].note, 'Auto-renew');
  assert.equal(parsed[0].subtasks[1].title, 'Enable redirects');
  assert.equal(parsed[1].title, 'Follow-up');
});

test('computeProgress counts main tasks and subtasks accurately', () => {
  const demo = createDemoState(1_700_000_000_000);
  // Demo: 3 main tasks (1 done) + 7 subtasks (4 done) => 5 / 10 = 50%
  assert.deepEqual(computeProgress(demo.tasks), {
    completed: 5,
    total: 10,
    percent: 50,
  });
  assert.deepEqual(computeProgress([]), {
    completed: 0,
    total: 0,
    percent: 0,
  });
});

test('countOpenComments counts only unresolved comments across tasks and subtasks', () => {
  const demo = createDemoState(1_700_000_000_000);
  assert.equal(countOpenComments(demo.tasks), 2);
});

test('filterTasks handles all, remaining, and completed filters', () => {
  const demo = createDemoState(1_700_000_000_000);
  assert.equal(filterTasks(demo.tasks, 'all').length, 3);

  const completed = filterTasks(demo.tasks, 'completed');
  // All 3 main tasks either are completed or have a completed subtask
  assert.equal(completed.length, 3);
  assert.equal(completed[0].visibleSubtasks.length, 2);
  assert.equal(completed[1].visibleSubtasks.length, 1);
  assert.equal(completed[2].visibleSubtasks.length, 1);

  const remaining = filterTasks(demo.tasks, 'remaining');
  assert.equal(remaining.length, 2);
  assert.equal(remaining[0].visibleSubtasks.length, 2);
  assert.equal(remaining[1].visibleSubtasks.length, 1);
});

test('serializeToMarkdown produces parseable outline markdown', () => {
  const demo = createDemoState(1_700_000_000_000);
  const md = serializeToMarkdown(demo);
  assert.ok(md.startsWith('# Website Redesign'));
  assert.ok(md.includes('1. [x] Brand Assets & Content Handoff'));
  assert.ok(md.includes('  - [ ] Confirm Cloudflare DNS access'));
});

test('encodeSharePayload and decodeSharePayload round-trip unicode state safely', () => {
  const state = {
    title: 'Checklist — Café Launch 🚀',
    tasks: parsedTasksToTaskItems(
      parseChecklistOutline('1. Menu :: Español & 日本語\n  - [x] Print PDF')
    ),
  };
  const hash = encodeSharePayload(state);
  assert.ok(hash.startsWith('#data='));
  const decoded = decodeSharePayload(hash);
  assert.deepEqual(decoded, state);
});

test('decodeSharePayload rejects invalid or corrupted payloads', () => {
  assert.equal(decodeSharePayload(''), null);
  assert.equal(decodeSharePayload('#other=123'), null);
  assert.equal(decodeSharePayload('#data=!!!not-base64!!!'), null);
  assert.equal(safeValidateState({ title: 123, tasks: [] }), null);
  assert.equal(safeValidateState({ title: 'ok', tasks: [{ bad: true }] }), null);
});

test('formatRelativeTime and getInitials produce clean labels', () => {
  const now = Date.parse('2026-12-20T12:00:00.000Z');
  assert.equal(formatRelativeTime('2026-12-20T11:59:45.000Z', now), 'just now');
  assert.equal(formatRelativeTime('2026-12-20T11:45:00.000Z', now), '15m ago');
  assert.equal(formatRelativeTime('2026-12-20T09:00:00.000Z', now), '3h ago');
  assert.equal(formatRelativeTime('2026-12-18T12:00:00.000Z', now), '2d ago');
  assert.equal(getInitials('Maya Lin'), 'ML');
  assert.equal(getInitials('Alex (Client)'), 'AC');
  assert.equal(getInitials('Client'), 'CL');
});
