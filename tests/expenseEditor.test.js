/**
 * ExpenseEditor's close (X) button and the layer it sits on: unchanged → closes
 * at once; changed → asks first, and only closes on yes. The confirm dialog
 * must sit above the editor, which must sit above the bottom nav (main.css).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises, enableAutoUnmount } from '@vue/test-utils';
import { ref } from 'vue';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { createPinia, setActivePinia } from 'pinia';
import { createI18n } from 'vue-i18n';
import zhTW from '../src/i18n/locales/zh-TW.json';

const confirm = vi.fn();
vi.mock('../src/composables/useConfirm.js', () => ({ useConfirm: () => ({ confirm }) }));
vi.mock('../src/composables/useEventExpenses.js', () => ({
  useEventExpenses: () => ({
    recognizing: ref(false),
    recognizeReceipt: vi.fn(),
    saveExpense: vi.fn(),
    deleteExpense: vi.fn(),
  }),
  prewarmReceiptRecognition: vi.fn(),
}));

const { default: ExpenseEditor } = await import('../src/components/session/ExpenseEditor.vue');
const { useAuthStore } = await import('../src/store/modules/auth.js');

const people = [{ uid: 'jay', name: 'Jay' }, { uid: 'amy', name: 'Amy' }];

function mountEditor(props = {}) {
  setActivePinia(createPinia());
  useAuthStore().user = { uid: 'jay', displayName: 'Jay' };
  const i18n = createI18n({ legacy: false, locale: 'zh-TW', messages: { 'zh-TW': zhTW } });
  return mount(ExpenseEditor, {
    props: { modelValue: true, sessionId: 's1', people, ...props },
    global: { plugins: [i18n], stubs: { Teleport: true } },
  });
}

const closeButton = (w) => w.find('.fa-times').element.closest('button');
const closed = (w) => (w.emitted('update:modelValue') || []).some(([v]) => v === false);

describe('ExpenseEditor close button', () => {
  enableAutoUnmount(afterEach);
  beforeEach(() => confirm.mockReset());

  it('closes a new, untouched expense without asking', async () => {
    const w = mountEditor();
    closeButton(w).click();
    await flushPromises();
    expect(confirm).not.toHaveBeenCalled();
    expect(closed(w)).toBe(true);
  });

  it('asks before throwing away changes, and stays open on no', async () => {
    confirm.mockResolvedValue(false);
    const w = mountEditor();
    await w.find('input[maxlength="100"]').setValue('UE 晚餐');
    closeButton(w).click();
    await flushPromises();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(closed(w)).toBe(false);

    confirm.mockResolvedValue(true);
    closeButton(w).click();
    await flushPromises();
    expect(closed(w)).toBe(true);
  });

  it('a read-only view closes without asking', async () => {
    const w = mountEditor({
      expense: { id: 'e1', title: 'x', payerUid: 'amy', createdBy: 'amy', names: { amy: 'Amy' }, lines: [] },
    });
    closeButton(w).click();
    await flushPromises();
    expect(confirm).not.toHaveBeenCalled();
    expect(closed(w)).toBe(true);
  });
});

describe('ExpenseEditor payer', () => {
  const payerSelect = (w) => w.findAll('select').find((s) => s.findAll('option').some((o) => o.text() === 'Amy'));

  it('a player who is not the host can name someone else as the payer', async () => {
    const w = mountEditor({ isHost: false });
    const select = payerSelect(w);
    expect(select.attributes('disabled')).toBeUndefined();
    await select.setValue('amy');
    expect(select.element.value).toBe('amy');
  });

  it('the payer (not its creator) can hand the bill to someone else and still save', async () => {
    const w = mountEditor({
      isHost: false,
      expense: { id: 'e1', title: 'x', payerUid: 'jay', createdBy: 'amy', names: { jay: 'Jay', amy: 'Amy' }, lines: [] },
    });
    const select = payerSelect(w);
    await select.setValue('amy');
    expect(select.attributes('disabled')).toBeUndefined();
    expect(w.text()).toContain(zhTW.expense.editor.editTitle);
  });

  it('an expense the viewer can only read keeps its payer locked', () => {
    const w = mountEditor({
      isHost: false,
      expense: { id: 'e1', title: 'x', payerUid: 'amy', createdBy: 'amy', names: { amy: 'Amy' }, lines: [] },
    });
    expect(payerSelect(w).attributes('disabled')).toBeDefined();
  });
});

describe('overlay layers', () => {
  const read = (p) => readFileSync(resolve(__dirname, '..', p), 'utf8');
  const zOf = (cls) => Number(cls.match(/z-\[(\d+)\]/)?.[1] ?? cls.match(/z-(\d+)/)?.[1]);

  it('confirm dialog and toasts > expense editor > bottom nav', () => {
    const nav = Number(read('src/styles/main.css').match(/\.fixed-bottom-nav \{[^}]*?z-index: (\d+)/s)?.[1]);
    const editor = zOf(read('src/components/session/ExpenseEditor.vue').match(/fixed inset-0 (z-\[\d+\])/)[1]);
    const confirmLayer = zOf(read('src/components/common/ConfirmDialog.vue').match(/layer="([^"]+)"/)[1]);
    const toast = zOf(read('src/components/common/ToastNotification.vue').match(/fixed top-4 right-4 (z-\[\d+\])/)[1]);
    expect(nav).toBe(9999);
    expect(editor).toBeGreaterThan(nav);
    expect(confirmLayer).toBeGreaterThan(editor);
    expect(toast).toBeGreaterThan(editor);
  });
});

describe('ExpenseEditor fees and discounts', () => {
  const people3 = [{ uid: 'jay', name: 'Jay' }, { uid: 'amy', name: 'Amy' }, { uid: 'bob', name: 'Bob' }];
  const order = (fees) => ({
    id: 'e1',
    title: 'UE',
    payerUid: 'jay',
    createdBy: 'jay',
    names: { jay: 'Jay', amy: 'Amy', bob: 'Bob' },
    lines: [
      { id: 'a', kind: 'item', name: '雞湯', amount: 300, charged: true, assignees: ['amy'] },
      { id: 'b', kind: 'item', name: '滷肉飯', amount: 100, charged: true, assignees: ['bob'] },
      ...fees,
    ],
  });
  const debts = (w) => w.findAll('[data-test="debt"]').map((d) => d.text().replace(/\s+/g, ''));
  const mode = (w) => w.find('[data-test="fee-split"] [aria-checked="true"]').text();

  it('a discount split by order: each pays their part, shown against their items', async () => {
    const w = mountEditor({
      people: people3,
      expense: order([{ id: 'f', kind: 'fee', name: '優惠', amount: -40, charged: true, split: 'ratio', itemIds: [], assignees: [] }]),
    });
    await flushPromises();
    expect(mode(w)).toBe('照比例');
    expect(w.find('[data-test="ratio-note"]').text()).toBe('照點的金額比例分給 2 人');
    expect(debts(w)).toEqual(['Amy$300→$270', 'Bob$100→$90']);
  });

  it('a fee saved before the choice stays between its people', async () => {
    const w = mountEditor({
      people: people3,
      expense: order([{ id: 'f', kind: 'fee', name: '優惠', amount: -40, charged: true, assignees: ['amy', 'bob'] }]),
    });
    await flushPromises();
    expect(mode(w)).toBe('指定人');
    expect(debts(w)).toEqual(['Amy$300→$280', 'Bob$100→$80']);
  });

  it('an old fee left to the payer splits by order once ticked', async () => {
    const w = mountEditor({
      people: people3,
      expense: order([{ id: 'f', kind: 'fee', name: '外送費', amount: 40, charged: false, assignees: [] }]),
    });
    await flushPromises();
    await w.find('[aria-expanded="false"]').trigger('click');
    await w.findAll('input[type="checkbox"]').at(-1).setValue(true);
    expect(mode(w)).toBe('照比例');
    expect(debts(w)).toEqual(['Amy$300→$330', 'Bob$100→$110']);
  });

  it('指定品項 asks which items, and the discount goes to whoever had them', async () => {
    const w = mountEditor({
      people: people3,
      expense: order([{ id: 'f', kind: 'fee', name: '買一送一', amount: -100, charged: true, split: 'ratio', itemIds: [], assignees: [] }]),
    });
    await flushPromises();
    await w.find('[data-test="split-items"]').trigger('click');
    const sheet = w.find('[data-test="item-sheet"]');
    expect(sheet.exists()).toBe(true);
    const rows = sheet.findAll('li');
    expect(rows.map((r) => r.text().replace(/\s+/g, ''))).toEqual(['雞湯Amy$300', '滷肉飯Bob$100']);
    await rows[1].find('input').setValue(true);
    await w.findAll('[data-test="item-sheet"] button').find((b) => b.text() === '完成').trigger('click');
    expect(w.find('[data-test="item-sheet"]').exists()).toBe(false);
    expect(w.find('[data-test="pick-items"]').text()).toBe('滷肉飯');
    // Bob's 滷肉飯 was free: he owes nothing, Amy pays for hers
    expect(debts(w)).toEqual(['Amy$300']);
  });

  it('新增折扣 turns a typed amount into money off', async () => {
    const w = mountEditor({ people: people3, expense: order([]) });
    await flushPromises();
    // no fee yet: the fees are folded
    await w.find('[aria-expanded="false"]').trigger('click');
    await w.find('[data-test="add-discount"]').trigger('click');
    const input = w.findAll('[data-test="line-amount"]').at(-1);
    await input.setValue('50');
    await input.trigger('change');
    // the stubbed Teleport re-renders its content: look the input up again
    expect(Number(w.findAll('[data-test="line-amount"]').at(-1).element.value)).toBe(-50);
    expect(debts(w)).toEqual(['Amy$300→$263', 'Bob$100→$88']);
  });
});
