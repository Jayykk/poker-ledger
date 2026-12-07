import { describe, it, expect } from 'vitest';
import {
  LINE_KIND,
  normalizeReceipt,
  receiptTitle,
  normalizeName,
  matchPersonName,
  linesFromReceipt,
  blankLine,
  expenseProblems,
  expenseShares,
  expenseDebts,
  aggregateExpenses,
  combineEventTotals,
  chargedTotal,
  linesTotal,
  eventPeople,
  serializeExpense,
  SPLIT,
  itemTotals,
  matchItemLines
} from '../src/utils/eventExpenses.js';

const PEOPLE = [
  { uid: 'jay', name: 'Jay Kang' },
  { uid: 'amy', name: 'Amy' },
  { uid: 'bob', name: '小鮑' },
  { uid: 'ann', name: 'Annie' }
];

const line = (over) => ({ ...blankLine(over.kind), ...over });

describe('normalizeReceipt', () => {
  it('keeps valid items and fees, drops junk', () => {
    const r = normalizeReceipt({
      merchant: ' 八方雲集 ',
      items: [
        { name: '鍋貼', quantity: 2, amount: '$130', person: 'Amy' },
        { name: '', amount: 50 },
        { name: '酸辣湯', amount: 0 },
        { name: '豆漿', amount: 'abc' },
        null
      ],
      fees: [
        { name: '外送費', amount: 39 },
        { name: '優惠', amount: -50 },
        { name: '空', amount: 0 }
      ],
      total: 119
    });
    expect(r.merchant).toBe('八方雲集');
    expect(r.items).toEqual([{ name: '鍋貼', quantity: 2, amount: 130, person: 'Amy' }]);
    expect(r.fees).toEqual([{ name: '外送費', amount: 39, appliesTo: '' }, { name: '優惠', amount: -50, appliesTo: '' }]);
    expect(r.total).toBe(119);
  });

  it('tolerates a non-object answer', () => {
    expect(normalizeReceipt(null)).toEqual({ merchant: '', platform: '', items: [], fees: [], total: null });
    expect(normalizeReceipt([1, 2]).items).toEqual([]);
  });

  it('defaults a missing or bad quantity to 1', () => {
    const r = normalizeReceipt({ items: [{ name: 'a', amount: 1 }, { name: 'b', amount: 1, quantity: -3 }] });
    expect(r.items.map((i) => i.quantity)).toEqual([1, 1]);
  });
});

describe('receiptTitle', () => {
  it('names the expense after the app and the store', () => {
    expect(receiptTitle({ merchant: '八方雲集', platform: 'Uber Eats' })).toBe('Uber Eats · 八方雲集');
    expect(receiptTitle({ merchant: '', platform: 'foodpanda' })).toBe('foodpanda');
    expect(receiptTitle({ merchant: '八方雲集', platform: '' })).toBe('八方雲集');
    // Store name already says it
    expect(receiptTitle({ merchant: 'Uber Eats 優惠店', platform: 'Uber Eats' })).toBe('Uber Eats 優惠店');
    expect(receiptTitle(null)).toBe('');
  });
});

describe('matchPersonName', () => {
  it('matches exactly after normalising case, width and spaces', () => {
    expect(normalizeName(' Ａｍｙ！ ')).toBe('amy');
    expect(matchPersonName('amy', PEOPLE)).toBe('amy');
    expect(matchPersonName('JAYKANG', PEOPLE)).toBe('jay');
  });

  it('strips "’s items" and "的餐點" owner suffixes', () => {
    expect(matchPersonName("Amy's items", PEOPLE)).toBe('amy');
    expect(matchPersonName('小鮑 的餐點', PEOPLE)).toBe('bob');
  });

  it('matches a unique partial name of 2+ characters', () => {
    expect(matchPersonName('Jay K.', PEOPLE)).toBe('jay');
    expect(matchPersonName('Jay', PEOPLE)).toBe('jay');
  });

  it('gives up when the name is ambiguous or too short', () => {
    // "An" is inside both "Annie" and "Jay Kang"
    expect(matchPersonName('An', PEOPLE)).toBeNull();
    expect(matchPersonName('J', PEOPLE)).toBeNull();
    expect(matchPersonName('Zed', PEOPLE)).toBeNull();
    expect(matchPersonName('', PEOPLE)).toBeNull();
  });
});

describe('linesFromReceipt', () => {
  it('ticks and pre-assigns items; fees start ticked and split by what everyone ordered', () => {
    const lines = linesFromReceipt({
      items: [
        { name: '鍋貼', quantity: 1, amount: 65, person: 'Amy' },
        { name: '酸辣湯', quantity: 1, amount: 40, person: 'Someone' },
        { name: '豆漿', quantity: 1, amount: 25, person: '' }
      ],
      fees: [{ name: '外送費', amount: 39 }]
    }, PEOPLE);
    expect(lines.map((l) => [l.kind, l.charged, l.assignees])).toEqual([
      [LINE_KIND.ITEM, true, ['amy']],
      [LINE_KIND.ITEM, true, []],
      [LINE_KIND.ITEM, true, []],
      [LINE_KIND.FEE, true, []]
    ]);
    expect(lines[3]).toMatchObject({ split: SPLIT.RATIO, itemIds: [] });
    expect(lines[1].person).toBe('Someone');
    expect(new Set(lines.map((l) => l.id)).size).toBe(4);
  });
});

describe('expenseProblems', () => {
  it('flags charged lines without assignees or amount, ignores unticked ones', () => {
    const p = expenseProblems({
      lines: [
        line({ id: 'a', amount: 100, charged: true, assignees: ['amy'] }),
        line({ id: 'b', amount: 100, charged: true, assignees: [] }),
        line({ id: 'c', name: '湯', amount: null, charged: true, assignees: ['amy'] }),
        line({ id: 'd', amount: null, charged: false, assignees: [] }),
        line({ id: 'e', kind: LINE_KIND.FEE, split: SPLIT.PEOPLE, amount: -50, charged: true, assignees: ['amy'] }),
        line({ id: 'f', kind: LINE_KIND.ITEM, amount: -50, charged: true, assignees: ['amy'] })
      ]
    });
    expect(p.unassigned).toEqual(['b']);
    expect(p.badAmount).toEqual(['c', 'f']);
    expect(p.ok).toBe(false);
  });

  it('ignores blank lines, but an expense needs at least one line', () => {
    const blank = line({ id: 'z', name: '', amount: null, charged: true, assignees: [] });
    expect(expenseProblems({ lines: [blank] })).toMatchObject({ unassigned: [], badAmount: [], empty: true, ok: false });
    const p = expenseProblems({ lines: [blank, line({ id: 'a', name: 'x', amount: 10, charged: true, assignees: ['amy'] })] });
    expect(p).toMatchObject({ empty: false, ok: true });
  });
});

describe('expense maths', () => {
  const order = {
    payerUid: 'jay',
    payerName: 'Jay Kang',
    names: { jay: 'Jay Kang', amy: 'Amy', bob: '小鮑' },
    lines: [
      line({ amount: 120, charged: true, assignees: ['amy'] }),
      line({ amount: 100, charged: true, assignees: ['bob', 'amy', 'jay'] }), // 33.33 each
      line({ amount: 150, charged: true, assignees: ['jay'] }), // payer's own, still ticked
      line({ amount: 200, charged: false, assignees: ['bob'] }), // a treat
      line({ kind: LINE_KIND.FEE, amount: 39, charged: false }), // payer absorbs
      line({ kind: LINE_KIND.FEE, split: SPLIT.PEOPLE, amount: 30, charged: true, assignees: ['amy', 'bob'] })
    ]
  };

  it('splits charged lines evenly and rounds each person to whole dollars', () => {
    // amy 120 + 33.33 + 15 = 168.33, bob 33.33 + 15 = 48.33, jay 33.33 + 150 = 183.33
    expect(expenseShares(order)).toEqual({ amy: 168, bob: 48, jay: 183 });
    // 3 × 66.67: everyone rounds up, the payer just gets the extra dollar back
    expect(expenseShares({ lines: [line({ amount: 200, charged: true, assignees: ['a', 'b', 'c'] })] }))
      .toEqual({ a: 67, b: 67, c: 67 });
  });

  it('lists only what the others owe the payer', () => {
    expect(expenseDebts(order)).toEqual([{ uid: 'amy', amount: 168 }, { uid: 'bob', amount: 48 }]);
  });

  it('totals the receipt and the charged part', () => {
    expect(linesTotal(order.lines)).toBe(639);
    expect(chargedTotal(order.lines)).toBe(400);
  });

  it('nets everything across expenses', () => {
    const drinks = {
      payerUid: 'amy',
      names: { amy: 'Amy', jay: 'Jay Kang' },
      lines: [line({ amount: 60, charged: true, assignees: ['jay'] })]
    };
    expect(aggregateExpenses([order, drinks])).toEqual([
      { uid: 'jay', name: 'Jay Kang', net: 156, receive: 216, pay: 60 },
      { uid: 'bob', name: '小鮑', net: -48, receive: 0, pay: 48 },
      { uid: 'amy', name: 'Amy', net: -108, receive: 60, pay: 168 }
    ]);
  });

  it('a shared discount lowers what someone owes', () => {
    const e = {
      payerUid: 'jay',
      lines: [
        line({ amount: 100, charged: true, assignees: ['amy'] }),
        line({ kind: LINE_KIND.FEE, split: SPLIT.PEOPLE, amount: -30, charged: true, assignees: ['amy'] })
      ]
    };
    expect(expenseDebts(e)).toEqual([{ uid: 'amy', amount: 70 }]);
  });

  it('a fee saved before there was a choice is still split between its people', () => {
    const old = {
      payerUid: 'jay',
      lines: [
        { id: 'i1', kind: 'item', amount: 100, charged: true, assignees: ['amy'] },
        { id: 'i2', kind: 'item', amount: 300, charged: true, assignees: ['bob'] },
        { id: 'f1', kind: 'fee', amount: -40, charged: true, assignees: ['amy', 'bob'] }
      ]
    };
    expect(expenseShares(old)).toEqual({ amy: 80, bob: 280 });
  });
});

describe('fees and discounts: by order, onto items, or to people', () => {
  // The Uber Eats order in the screenshot: items $1,979, paid $1,813
  const item = (id, uid, amount) => line({ id, amount, charged: true, assignees: [uid] });
  const fee = (over) => line({ kind: LINE_KIND.FEE, charged: true, ...over });
  const items = [
    item('m', '明倫', 430),
    item('j1', '嘉杰', 378), item('j2', '嘉杰', 65),
    item('y', 'Yao', 190),
    item('c1', '千帆', 58), item('c2', '千帆', 160),
    item('d', 'dean', 378),
    item('e1', 'MELODY', 260), item('e2', 'MELODY', 20), item('e3', 'MELODY', 40)
  ];
  const fees = (over = {}) => [
    fee({ name: '外送費', amount: 20, split: SPLIT.RATIO }),
    fee({ name: '服務費', amount: 69, split: SPLIT.RATIO }),
    fee({ name: '優惠', amount: -200, split: SPLIT.RATIO, ...over.promo }),
    fee({ name: '外送費優惠', amount: -20, split: SPLIT.RATIO }),
    fee({ name: '會員獎勵', amount: -35, split: SPLIT.RATIO, ...over.points })
  ];
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);

  it('everything split by what each ordered adds up to what was paid', () => {
    const shares = expenseShares({ payerUid: 'MELODY', lines: [...items, ...fees()] });
    expect(shares).toEqual({ 明倫: 394, 嘉杰: 406, Yao: 174, 千帆: 200, dean: 346, MELODY: 293 });
    expect(sum(shares)).toBe(1813);
  });

  it('a buy-one-get-one goes on its items, a coupon on its owner, the payer\'s own points stay theirs', () => {
    const lines = [
      ...items,
      ...fees({
        // 蒜好好 for 嘉杰 and dean: each gets half of it
        promo: { split: SPLIT.ITEMS, itemIds: ['j1', 'd'] },
        // the payer's own points: unticked
        points: { charged: false }
      })
    ];
    expect(expenseShares({ payerUid: 'MELODY', lines })).toEqual({
      明倫: 445, 嘉杰: 358, Yao: 197, 千帆: 226, dean: 291, MELODY: 331
    });
    // Yao's own coupon instead
    const coupon = [...items, fee({ amount: -50, split: SPLIT.PEOPLE, assignees: ['Yao'] })];
    expect(expenseShares({ lines: coupon }).Yao).toBe(140);
  });

  it('a discount on several items is shared by what each had of them; split items share it evenly', () => {
    const lines = [
      line({ id: 'a', amount: 300, charged: true, assignees: ['amy'] }),
      line({ id: 'b', amount: 100, charged: true, assignees: ['bob', 'ann'] }),
      line({ id: 'c', amount: 500, charged: true, assignees: ['jay'] }),
      fee({ amount: -80, split: SPLIT.ITEMS, itemIds: ['a', 'b'] })
    ];
    // a 300 (amy) and b 100 (bob 50, ann 50): -60, -10, -10
    expect(expenseShares({ lines })).toEqual({ amy: 240, bob: 40, ann: 40, jay: 500 });
  });

  it('only charged items carry a fee: a treat or an unassigned item takes none', () => {
    const lines = [
      line({ id: 'a', amount: 100, charged: true, assignees: ['amy'] }),
      line({ id: 'b', amount: 100, charged: false, assignees: ['bob'] }),
      line({ id: 'c', amount: 100, charged: true, assignees: [] }),
      fee({ amount: 30, split: SPLIT.RATIO })
    ];
    expect(expenseShares({ lines })).toEqual({ amy: 130 });
    // a discount on the treat falls on nobody: the payer keeps it
    const onTreat = [...lines.slice(0, 3), fee({ id: 'x', amount: -50, split: SPLIT.ITEMS, itemIds: ['b'] })];
    expect(expenseShares({ lines: onTreat })).toEqual({ amy: 100 });
    expect(expenseProblems({ lines: onTreat }).unassigned).toEqual(['c', 'x']);
  });

  it('what each person\'s items came to, before fees', () => {
    expect(itemTotals({ lines: [...items, ...fees()] })).toMatchObject({ 嘉杰: 443, MELODY: 320 });
  });

  it('flags a fee that falls on nobody: no items to split by, or its items gone', () => {
    const ratioAlone = expenseProblems({ lines: [fee({ id: 'f', name: '外送費', amount: 20, split: SPLIT.RATIO })] });
    expect(ratioAlone.unassigned).toEqual(['f']);
    const gone = expenseProblems({
      lines: [item('a', 'amy', 100), fee({ id: 'f', name: '優惠', amount: -20, split: SPLIT.ITEMS, itemIds: ['deleted'] })]
    });
    expect(gone.unassigned).toEqual(['f']);
    const ok = expenseProblems({
      lines: [item('a', 'amy', 100), fee({ id: 'f', name: '優惠', amount: -20, split: SPLIT.ITEMS, itemIds: ['a'] })]
    });
    expect(ok.ok).toBe(true);
  });
});

describe('discounts read off a receipt', () => {
  it('keep the item a discount was for (never for a fee)', () => {
    const r = normalizeReceipt({
      items: [{ name: '雞腿飯', amount: 120 }],
      fees: [
        { name: '雞腿飯買一送一', amount: -120, appliesTo: ' 雞腿飯 ' },
        { name: '外送費', amount: 39, appliesTo: '雞腿飯' },
        { name: '優惠', amount: -50 }
      ]
    });
    expect(r.fees).toEqual([
      { name: '雞腿飯買一送一', amount: -120, appliesTo: '雞腿飯' },
      { name: '外送費', amount: 39, appliesTo: '' },
      { name: '優惠', amount: -50, appliesTo: '' }
    ]);
  });

  it('put a discount on every item of that name, else it is split by order', () => {
    const lines = linesFromReceipt({
      items: [
        { name: '【元氣防護】蒜好好雞湯超值套餐', amount: 378, person: 'Amy' },
        { name: '黃金玉米筍', amount: 65, person: 'Amy' },
        { name: '【元氣防護】蒜好好雞湯超值套餐', amount: 378, person: '小鮑' }
      ],
      fees: [
        { name: '優惠', amount: -200, appliesTo: '蒜好好雞湯超值套餐' },
        { name: '會員獎勵', amount: -35, appliesTo: '' },
        { name: '折扣', amount: -10, appliesTo: '不存在的品項' }
      ]
    }, PEOPLE);
    const [a, , c, promo, points, unknown] = lines;
    expect(promo).toMatchObject({ charged: true, split: SPLIT.ITEMS, itemIds: [a.id, c.id] });
    expect(points).toMatchObject({ charged: true, split: SPLIT.RATIO, itemIds: [] });
    expect(unknown).toMatchObject({ split: SPLIT.RATIO, itemIds: [] });
  });

  it('match item names exactly first, else by containing, never on one letter', () => {
    const items = [{ id: 'a', name: '珍珠奶茶' }, { id: 'b', name: '珍珠奶茶 大杯' }, { id: 'c', name: '紅茶' }];
    expect(matchItemLines('珍珠奶茶', items)).toEqual(['a']);
    expect(matchItemLines('奶茶大杯', items)).toEqual(['b']);
    expect(matchItemLines('大杯', items)).toEqual(['b']);
    expect(matchItemLines('茶', items)).toEqual([]);
  });
});

describe('combineEventTotals', () => {
  it('adds expense nets to poker results by uid, keeps guests by name', () => {
    const rows = combineEventTotals(
      [
        { odId: 'jay', name: 'Jay Kang', profitCash: -500 },
        { odId: 'amy', name: 'Amy', profitCash: 300 },
        { odId: null, name: 'Guest', profitCash: 200 }
      ],
      [
        { uid: 'jay', name: 'Jay Kang', net: 156 },
        { uid: 'amy', name: 'Amy', net: -108 },
        { uid: 'bob', name: '小鮑', net: -48 }
      ]
    );
    expect(rows).toEqual([
      { key: 'name:Guest', name: 'Guest', poker: 200, expense: 0, total: 200 },
      { key: 'amy', name: 'Amy', poker: 300, expense: -108, total: 192 },
      { key: 'bob', name: '小鮑', poker: 0, expense: -48, total: -48 },
      { key: 'jay', name: 'Jay Kang', poker: -500, expense: 156, total: -344 }
    ]);
  });
});

describe('eventPeople', () => {
  it('unions period rosters and adds the host', () => {
    const people = eventPeople({
      hostUid: 'host',
      hostName: 'Host',
      periods: [
        { roster: [{ uid: 'amy', name: 'Amy' }, { uid: 'bob', name: 'Bob' }] },
        { roster: [{ uid: 'amy', name: 'Amy 2' }, { uid: 'ann', name: 'Annie' }] }
      ]
    });
    expect(people).toEqual([
      { uid: 'amy', name: 'Amy' },
      { uid: 'bob', name: 'Bob' },
      { uid: 'ann', name: 'Annie' },
      { uid: 'host', name: 'Host' }
    ]);
  });
});

describe('serializeExpense', () => {
  it('drops empty lines, coerces numbers and snapshots names', () => {
    const out = serializeExpense({
      title: ' UE 晚餐 ',
      payerUid: 'jay',
      receiptTotal: '639',
      lines: [
        { id: 'a', kind: 'item', name: '鍋貼', amount: '120', quantity: '2', charged: true, assignees: ['amy', 'amy'] },
        { id: 'b', kind: 'item', name: '', amount: '', charged: true, assignees: [] },
        { id: 'c', kind: 'fee', name: '外送費', amount: 39, charged: false, assignees: [] },
        { id: 'd', kind: 'fee', name: '優惠', amount: -20, charged: true, split: 'items', itemIds: ['a', 'gone', 'c', 'a'], assignees: ['bob'] },
        { id: 'e', kind: 'fee', name: '服務費', amount: 10, charged: true, split: 'ratio', itemIds: ['a'], assignees: ['bob'] },
        { id: 'f', kind: 'fee', name: '券', amount: -5, charged: true, split: 'people', itemIds: ['a'], assignees: ['amy'], discount: true }
      ]
    }, PEOPLE);
    expect(out).toEqual({
      title: 'UE 晚餐',
      payerUid: 'jay',
      payerName: 'Jay Kang',
      receiptTotal: 639,
      names: { jay: 'Jay Kang', amy: 'Amy' },
      lines: [
        { id: 'a', kind: 'item', name: '鍋貼', quantity: 2, amount: 120, charged: true, assignees: ['amy'], person: '' },
        // saved before there was a choice: between its people
        { id: 'c', kind: 'fee', name: '外送費', quantity: 1, amount: 39, charged: false, assignees: [], person: '', split: 'people', itemIds: [] },
        // only items still on the expense; the people come from the items
        { id: 'd', kind: 'fee', name: '優惠', quantity: 1, amount: -20, charged: true, assignees: [], person: '', split: 'items', itemIds: ['a'] },
        { id: 'e', kind: 'fee', name: '服務費', quantity: 1, amount: 10, charged: true, assignees: [], person: '', split: 'ratio', itemIds: [] },
        { id: 'f', kind: 'fee', name: '券', quantity: 1, amount: -5, charged: true, assignees: ['amy'], person: '', split: 'people', itemIds: [] }
      ]
    });
  });
});
