// What a shared 年度回顧 says: the same rows as a LINE flex card and as plain
// text. For everyone's eyes, so no amounts at all.

/** [emoji, label, value] rows, only the ones worth showing. */
export function yearReviewRows(review) {
  const pal = review.pals[0];
  return [
    ['🃏', '打了', `${review.games} 場`],
    review.champion > 0 && ['🏆', '錦標賽冠軍', `${review.champion} 次`],
    review.itm > 0 && ['💰', '進錢圈', `${review.itm} 次`],
    review.knockouts > 0 && ['🎯', '淘汰對手', `${review.knockouts} 人`],
    review.winStreak >= 3 && ['🔥', '最長連贏', `${review.winStreak} 場`],
    review.crownCount > 0 && ['👑', '坐上王座', `${review.crownCount} 次`],
    review.titles.count > 0 && ['🎖️', '拿到稱號', `${review.titles.count} 個`],
    pal?.name && ['🤝', '最佳牌友', pal.name],
  ].filter(Boolean);
}

const titleOf = (review, name) => `${name || '我'}的 ${review.year}`;

export function yearReviewText(review, { name = '', url = '' } = {}) {
  return [
    `✨ ${titleOf(review, name)} 牌桌回顧`,
    '———',
    ...yearReviewRows(review).map(([emoji, label, value]) => `${emoji} ${label} ${value}`),
    ...(url ? ['———', `看你自己的：${url}`] : []),
  ].join('\n');
}

export function buildYearReviewBubble(review, { name = '', uri = '' } = {}) {
  const action = uri ? { action: { type: 'uri', label: '看我的回顧', uri } } : {};
  return {
    type: 'bubble',
    header: {
      type: 'box', layout: 'vertical', backgroundColor: '#312E81',
      contents: [
        { type: 'text', text: '✨ 年度牌桌回顧', color: '#C7D2FE', size: 'sm' },
        { type: 'text', text: titleOf(review, name), color: '#FFFFFF', weight: 'bold', size: 'xl', wrap: true, margin: 'sm' },
      ],
      ...action,
    },
    body: {
      type: 'box', layout: 'vertical', spacing: 'md',
      contents: yearReviewRows(review).map(([emoji, label, value]) => ({
        type: 'box', layout: 'horizontal', contents: [
          { type: 'text', text: `${emoji} ${label}`, size: 'sm', color: '#555555', flex: 3 },
          { type: 'text', text: value, size: 'sm', weight: 'bold', color: '#312E81', align: 'end', flex: 4, wrap: true },
        ],
      })),
      ...action,
    },
    ...(uri ? {
      footer: {
        type: 'box', layout: 'vertical', contents: [
          { type: 'button', style: 'primary', color: '#4338CA', height: 'sm', action: { type: 'uri', label: '看我的回顧', uri } },
        ],
      },
    } : {}),
  };
}
