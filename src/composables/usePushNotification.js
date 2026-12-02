// 我的 › 推播通知: real pushes to this device (utils/webPush.js). On = this
// device is registered for the signed-in account with permission granted.
import { ref } from 'vue';
import { disablePush, enablePush, isPushOn } from '../utils/webPush.js';

// One state for every page using it
const notificationsEnabled = ref(false);

/**
 * @return {{notificationsEnabled: import('vue').Ref<boolean>,
 *   syncNotifications: function(?string): void,
 *   toggleNotifications: function(?string): Promise<{success: boolean, error?: string}>}}
 */
export function usePushNotification() {
  /** Read this device's state for an account (the page's user). */
  const syncNotifications = (uid) => {
    notificationsEnabled.value = isPushOn(uid);
  };

  /**
   * Flip it. Turning on asks for permission (call from the tap). error:
   * 'needs-home-screen' | 'unsupported' | 'blocked' | 'unconfigured' |
   * 'needs-update' | 'dismissed' | 'failed'.
   */
  const toggleNotifications = async (uid) => {
    if (notificationsEnabled.value) {
      notificationsEnabled.value = false;
      await disablePush(uid);
      return { success: true };
    }
    const result = await enablePush(uid);
    notificationsEnabled.value = result.ok;
    return result.ok ? { success: true } : { success: false, error: result.reason };
  };

  return { notificationsEnabled, syncNotifications, toggleNotifications };
}
