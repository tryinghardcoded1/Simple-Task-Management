import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_SUBTASKS_PER_TASK,
  SAMPLE_TEMPLATE,
  computeProgress,
  countOpenComments,
  createDemoState,
  decodeSharePayload,
  encodeSharePayload,
  filterTasks,
  formatRelativeTime,
  getInitials,
  moveChecklistItem,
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

test('parseChecklistOutline groups unindented checkboxes and items under numbered tasks', () => {
  const raw = `1. Epic Signs
- [ ] Homepage and service pages.
- [ ] Portfolio and project gallery.
- [ ] Contact and quotation forms.
- [ ] SEO and mobile optimization.
- [ ] Storefront signs listed as a service, not a shop product.
Rapid Signs
- [ ] Online shop.
- [ ] Product catalog and categories.
2. Online Design Studio
- [ ] Product configurator for banners.
- [x] PNG artwork export.
3. Central CRM
- [ ] Shared customer database.`;

  const parsed = parseChecklistOutline(raw);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].title, 'Epic Signs');
  assert.equal(parsed[0].subtasks.length, 8);
  assert.equal(parsed[0].subtasks[0].title, 'Homepage and service pages.');
  assert.equal(parsed[0].subtasks[5].title, 'Rapid Signs');
  assert.equal(parsed[0].subtasks[6].title, 'Online shop.');
  assert.equal(parsed[1].title, 'Online Design Studio');
  assert.equal(parsed[1].subtasks.length, 2);
  assert.equal(parsed[1].subtasks[1].completed, true);
  assert.equal(parsed[2].title, 'Central CRM');
  assert.equal(parsed[2].subtasks.length, 1);
});

test('parseChecklistOutline keeps flat plain bullet lists as separate main tasks', () => {
  const parsed = parseChecklistOutline('- Task A\n- Task B\n- Task C');
  assert.equal(parsed.length, 3);
  assert.deepEqual(
    parsed.map((t) => t.title),
    ['Task A', 'Task B', 'Task C']
  );
  assert.equal(parsed[0].subtasks.length, 0);
});

test('parseChecklistOutline supports unnumbered headers with unindented checkboxes', () => {
  const parsed = parseChecklistOutline('Epic Signs\n- [ ] Homepage\nRapid Signs\n- [ ] Online shop');
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].title, 'Epic Signs');
  assert.equal(parsed[0].subtasks[0].title, 'Homepage');
  assert.equal(parsed[1].title, 'Rapid Signs');
  assert.equal(parsed[1].subtasks[0].title, 'Online shop');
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

test('moveChecklistItem reorders tasks, nests tasks as subtasks, and promotes subtasks', () => {
  const demo = createDemoState(1_700_000_000_000);

  // Move task 3 before task 1
  const reordered = moveChecklistItem(
    demo.tasks,
    { kind: 'task', taskId: 't_dns_launch' },
    { kind: 'task', taskId: 't_brand_assets', position: 'before' }
  );
  assert.equal(reordered.ok, true);
  if (reordered.ok) {
    assert.deepEqual(
      reordered.tasks.map((t) => t.id),
      ['t_dns_launch', 't_brand_assets', 't_staging_review']
    );
  }

  // Nest task 3 (with 2 subtasks) into task 1
  const nested = moveChecklistItem(
    demo.tasks,
    { kind: 'task', taskId: 't_dns_launch' },
    { kind: 'task', taskId: 't_brand_assets', position: 'into' }
  );
  assert.equal(nested.ok, true);
  if (nested.ok) {
    assert.equal(nested.tasks.length, 2);
    assert.equal(nested.flattenedCount, 2);
    assert.deepEqual(
      nested.tasks[0].subtasks.map((s) => s.id),
      ['s_brand_1', 's_brand_2', 't_dns_launch', 's_dns_1', 's_dns_2']
    );
  }

  // Promote a subtask to become a main task before task 1
  const promoted = moveChecklistItem(
    demo.tasks,
    { kind: 'subtask', taskId: 't_staging_review', subtaskId: 's_staging_2' },
    { kind: 'task', taskId: 't_brand_assets', position: 'before' }
  );
  assert.equal(promoted.ok, true);
  if (promoted.ok) {
    assert.equal(promoted.tasks.length, 4);
    assert.equal(promoted.tasks[0].id, 's_staging_2');
    assert.equal(promoted.tasks[2].subtasks.length, 2);
  }

  // Reorder subtask within same task
  const subReorder = moveChecklistItem(
    demo.tasks,
    { kind: 'subtask', taskId: 't_staging_review', subtaskId: 's_staging_3' },
    { kind: 'subtask', taskId: 't_staging_review', subtaskId: 's_staging_1', position: 'before' }
  );
  assert.equal(subReorder.ok, true);
  if (subReorder.ok) {
    assert.deepEqual(
      subReorder.tasks[1].subtasks.map((s) => s.id),
      ['s_staging_3', 's_staging_1', 's_staging_2']
    );
  }

  // Move subtask across tasks
  const crossSub = moveChecklistItem(
    demo.tasks,
    { kind: 'subtask', taskId: 't_dns_launch', subtaskId: 's_dns_1' },
    { kind: 'subtask', taskId: 't_brand_assets', subtaskId: 's_brand_1', position: 'after' }
  );
  assert.equal(crossSub.ok, true);
  if (crossSub.ok) {
    assert.deepEqual(
      crossSub.tasks[0].subtasks.map((s) => s.id),
      ['s_brand_1', 's_dns_1', 's_brand_2']
    );
    assert.equal(crossSub.tasks[2].subtasks.length, 1);
  }

  // Self-drop is noop
  const selfDrop = moveChecklistItem(
    demo.tasks,
    { kind: 'task', taskId: 't_brand_assets' },
    { kind: 'task', taskId: 't_brand_assets', position: 'after' }
  );
  assert.deepEqual(selfDrop, { ok: false, reason: 'noop' });

  // Subtask limit guard
  const fullTarget = {
    ...demo.tasks[0],
    subtasks: Array.from({ length: MAX_SUBTASKS_PER_TASK }, (_, i) => ({
      id: `s_${i}`,
      title: `Sub ${i}`,
      note: '',
      completed: false,
      comments: [],
    })),
  };
  const limitRes = moveChecklistItem(
    [fullTarget, demo.tasks[1]],
    { kind: 'task', taskId: demo.tasks[1].id },
    { kind: 'task', taskId: fullTarget.id, position: 'into' }
  );
  assert.deepEqual(limitRes, { ok: false, reason: 'limit' });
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
