// 稱號圖鑑「幾人拿到」 site-wide: titleStats/global, one read per load() and
// shared by the pages that need it (the 圖鑑 counts, whether the 十階框 are
// shown yet in the 圖鑑 and in 我的 › 頭像框). Without it (rules not deployed,
// offline) the value stays null and the pages fall back to the docs at hand.
import { ref } from 'vue';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase-init.js';
import { TITLE_STATS_COLLECTION, TITLE_STATS_DOC } from '../../functions/src/utils/titleStatsMath.js';

const siteStats = ref(null);

/**
 * Read titleStats/global again (signed in: the rule needs it).
 *
 * @return {Promise<void>}
 */
function loadSiteStats() {
  return getDoc(doc(db, TITLE_STATS_COLLECTION, TITLE_STATS_DOC))
    .then((snap) => { siteStats.value = snap.exists() ? snap.data() : null; })
    .catch((error) => console.warn('[titles] title stats load failed', error?.code || error));
}

/**
 * @return {{siteStats: import('vue').Ref<?object>, loadSiteStats: function(): Promise<void>}}
 */
export function useSiteTitleStats() {
  return { siteStats, loadSiteStats };
}
