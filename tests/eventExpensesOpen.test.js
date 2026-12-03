/**
 * A 代墊 push opens the event page at ?expense=<id>: EventExpenses opens that
 * expense once it is in the list, and only once.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { mount, enableAutoUnmount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createI18n } from 'vue-i18n';
import zhTW from '../src/i18n/locales/zh-TW.json';
import EventExpenses from '../src/components/session/EventExpenses.vue';

const ExpenseEditorStub = { name: 'ExpenseEditor', props: ['modelValue', 'expense'], template: '<div />' };

function mountList(props) {
  setActivePinia(createPinia());
  const i18n = createI18n({ legacy: false, locale: 'zh-TW', messages: { 'zh-TW': zhTW } });
  return mount(EventExpenses, {
    props: { sessionId: 's1', people: [], ...props },
    global: { plugins: [i18n], stubs: { ExpenseEditor: ExpenseEditorStub } },
  });
}

const expense = (id) => ({ id, title: id, payerUid: 'amy', names: { amy: 'Amy' }, lines: [] });
const editor = (w) => w.findComponent(ExpenseEditorStub);

describe('EventExpenses ?expense=', () => {
  enableAutoUnmount(afterEach);

  it('opens the named expense once the list has it', async () => {
    const w = mountList({ expenses: [], openId: 'e2' });
    expect(editor(w).props('modelValue')).toBe(false);
    await w.setProps({ expenses: [expense('e1'), expense('e2')] });
    expect(editor(w).props('modelValue')).toBe(true);
    expect(editor(w).props('expense').id).toBe('e2');
  });

  it('closing it does not bring it back as the list updates', async () => {
    const w = mountList({ expenses: [expense('e2')], openId: 'e2' });
    expect(editor(w).props('modelValue')).toBe(true);
    editor(w).vm.$emit('update:modelValue', false);
    await w.setProps({ expenses: [expense('e2'), expense('e3')] });
    expect(editor(w).props('modelValue')).toBe(false);
  });

  it('closing it asks to clear ?expense=, and the same push tapped again reopens it', async () => {
    const w = mountList({ expenses: [expense('e2')], openId: 'e2' });
    editor(w).vm.$emit('update:modelValue', false);
    await w.vm.$nextTick();
    expect(w.emitted('update:openId')).toEqual([['']]);
    // the parent drops the query, then a later tap sets it again
    await w.setProps({ openId: '' });
    await w.setProps({ openId: 'e2' });
    expect(editor(w).props('modelValue')).toBe(true);
  });
});

describe('SessionView ?expense=', () => {
  it('drops ?expense= when EventExpenses asks, keeping the rest of the query', async () => {
    const { readFileSync } = await import('fs');
    const { resolve } = await import('path');
    const src = readFileSync(resolve(__dirname, '../src/views/SessionView.vue'), 'utf8');
    expect(src).toContain('@update:open-id="clearExpenseQuery"');
    expect(src).toMatch(/const \{ expense, \.\.\.query \} = route\.query[\s\S]*router\.replace\(\{ path: route\.path, query \}\)/);
  });
});
