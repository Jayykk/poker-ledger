import { defineStore } from 'pinia';
import { ref, computed, triggerRef } from 'vue';
import { 
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword, 
  signInAnonymously, 
  signInWithCustomToken,
  signOut, 
  updateProfile,
  onAuthStateChanged,
  EmailAuthProvider,
  linkWithCredential
} from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { auth, db, functions } from '../../firebase-init.js';
import { disablePush } from '../../utils/webPush.js';

export const useAuthStore = defineStore('auth', () => {
  const user = ref(null);
  const loading = ref(false);
  const error = ref('');

  const isAuthenticated = computed(() => !!user.value);
  const isGuest = computed(() => user.value?.isAnonymous || false);
  const displayName = computed(() => user.value?.displayName || 'Guest');

  // App start settles who is signed in in steps (the saved session, then a
  // LINE sign-in from LIFF). A page that reads data on mount — a table link —
  // waits for that, or it reads as nobody (permission-denied) and is bounced.
  let resolveSettled;
  const settled = new Promise((resolve) => { resolveSettled = resolve; });
  const markAuthSettled = () => resolveSettled();
  /** Resolves once app start has signed in (or given up), at most after `maxMs`. */
  const whenAuthSettled = (maxMs = 20000) => Promise.race([
    settled,
    new Promise((resolve) => setTimeout(resolve, maxMs)),
  ]);

  /**
   * Initialize auth state listener
   */
  const initAuth = () => {
    return new Promise((resolve) => {
      onAuthStateChanged(auth, (authUser) => {
        user.value = authUser;
        resolve(authUser);
      });
    });
  };

  /**
   * Register new user
   */
  const register = async (email, password, name) => {
    loading.value = true;
    error.value = '';
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName: name });
      await setDoc(doc(db, 'users', cred.user.uid), {
        name,
        email,
        createdAt: Date.now()
      });
      return true;
    } catch (err) {
      console.error('Register error:', err);
      error.value = err.message;
      return false;
    } finally {
      loading.value = false;
    }
  };

  /**
   * Login with email/password
   */
  const login = async (email, password) => {
    loading.value = true;
    error.value = '';
    try {
      await signInWithEmailAndPassword(auth, email, password);
      return true;
    } catch (err) {
      console.error('Login error:', err);
      error.value = err.message;
      return false;
    } finally {
      loading.value = false;
    }
  };

  /**
   * Guest login
   */
  const guestLogin = async () => {
    loading.value = true;
    error.value = '';
    try {
      await signInAnonymously(auth);
      return true;
    } catch (err) {
      console.error('Guest login error:', err);
      error.value = 'Guest login failed: ' + err.message;
      return false;
    } finally {
      loading.value = false;
    }
  };

  /**
   * Logout
   */
  const logout = async () => {
    try {
      // This device stops getting this account's pushes (before signing out:
      // only the owner may delete the device doc)
      await disablePush(user.value?.uid).catch(() => {});
      await signOut(auth);
      user.value = null;
      return true;
    } catch (err) {
      console.error('Logout error:', err);
      return false;
    }
  };

  /**
   * Update guest display name
   */
  const updateGuestDisplayName = async (name) => {
    if (!user.value) return false;
    try {
      await updateProfile(user.value, { displayName: name });
      // Refresh user to update state
      user.value = auth.currentUser;
      return true;
    } catch (err) {
      console.error('Update guest name error:', err);
      return false;
    }
  };

  /**
   * Link email to guest account (upgrade to permanent account)
   */
  const linkEmailToGuest = async (email, password, name) => {
    if (!user.value || !user.value.isAnonymous) return false;
    loading.value = true;
    error.value = '';
    try {
      const credential = EmailAuthProvider.credential(email, password);
      await linkWithCredential(user.value, credential);
      await updateProfile(auth.currentUser, { displayName: name });
      
      // Create Firestore user document
      await setDoc(doc(db, 'users', user.value.uid), {
        name,
        email,
        createdAt: Date.now()
      });
      
      user.value = auth.currentUser;
      return true;
    } catch (err) {
      console.error('Link email error:', err);
      error.value = err.message;
      return false;
    } finally {
      loading.value = false;
    }
  };

  /**
   * Login with LINE (LIFF access token → Cloud Function → Firebase Custom Token)
   */
  const loginWithLine = async (accessToken) => {
    loading.value = true;
    error.value = '';
    try {
      const lineLoginFn = httpsCallable(functions, 'lineLogin');
      const { data } = await lineLoginFn({ accessToken });

      await signInWithCustomToken(auth, data.customToken);
      user.value = auth.currentUser;
      return true;
    } catch (err) {
      console.error('LINE login error:', err);
      error.value = 'LINE login failed: ' + err.message;
      return false;
    } finally {
      loading.value = false;
    }
  };

  /**
   * Already signed in with LINE: copy LINE's current photo and name onto the
   * account (lineLogin updates Firebase Auth and users/{uid}, whose trigger
   * updates userTitles), then reload the user so the app shows them. No new
   * sign-in, so nothing listening on the user restarts.
   */
  const refreshLineProfile = async (accessToken) => {
    try {
      const lineLoginFn = httpsCallable(functions, 'lineLogin');
      await lineLoginFn({ accessToken });
      if (!auth.currentUser) return false;
      await auth.currentUser.reload();
      // reload() changes the same user object in place
      triggerRef(user);
      return true;
    } catch (err) {
      console.warn('LINE profile refresh failed:', err);
      return false;
    }
  };

  /**
   * Home-screen app LINE login: claim the hand-off started by the app and, once
   * the backend returns a custom token, sign in with it. Polled while waiting,
   * so it leaves `loading` alone. Resolves to the backend status
   * ('pending' | 'ok' | 'cancelled' | 'expired') or 'failed'.
   */
  const claimLineHandoff = async ({ state, codeVerifier }) => {
    try {
      const claimFn = httpsCallable(functions, 'claimLineLoginHandoff');
      const { data } = await claimFn({ state, codeVerifier });
      if (data.status !== 'ok') return data.status;

      error.value = '';
      await signInWithCustomToken(auth, data.customToken);
      user.value = auth.currentUser;
      return 'ok';
    } catch (err) {
      console.error('LINE hand-off claim error:', err);
      error.value = 'LINE login failed: ' + err.message;
      return 'failed';
    }
  };

  return {
    user,
    loading,
    error,
    isAuthenticated,
    isGuest,
    displayName,
    initAuth,
    markAuthSettled,
    whenAuthSettled,
    register,
    login,
    guestLogin,
    loginWithLine,
    refreshLineProfile,
    claimLineHandoff,
    logout,
    updateGuestDisplayName,
    linkEmailToGuest
  };
});
