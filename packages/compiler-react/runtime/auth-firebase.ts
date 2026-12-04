import { initializeApp } from "firebase/app";
import {
  FacebookAuthProvider, GithubAuthProvider, GoogleAuthProvider, OAuthProvider, RecaptchaVerifier, TwitterAuthProvider,
  confirmPasswordReset, createUserWithEmailAndPassword, deleteUser, getAuth, isSignInWithEmailLink, onAuthStateChanged,
  sendPasswordResetEmail, sendSignInLinkToEmail, signInWithEmailAndPassword, signInWithEmailLink, signInWithPhoneNumber,
  signInWithCredential, signInWithPopup, signInWithRedirect, signOut, updatePassword, updateProfile,
  type AuthProvider, type ConfirmationResult, type User,
} from "firebase/auth";
import { brokerSignIn, type AuthAdapter, type AuthUser, type BrokerOptions, type ProviderId } from "./auth-core";

/** Firebase backend: OAuth (built-in + custom OIDC "oidc.<id>"), email links, SMS codes, passwords. Roles come from the "role" custom claim. */

const EMAIL_KEY = "nb.auth.emailForSignIn";

function providerFor(p: ProviderId): AuthProvider {
  switch (p) {
    case "google": return new GoogleAuthProvider();
    case "github": return new GithubAuthProvider();
    case "facebook": return new FacebookAuthProvider();
    case "x": return new TwitterAuthProvider();
    case "apple": return new OAuthProvider("apple.com");
    case "microsoft": return new OAuthProvider("microsoft.com");
    // Not built into Firebase: add a custom OIDC provider with this id (Identity Platform).
    default: return new OAuthProvider(`oidc.${p}`);
  }
}

export function firebaseAdapter(o: { apiKey: string; authDomain: string; projectId: string; appId: string; defaultRole: string; broker?: BrokerOptions }): AuthAdapter {
  const app = initializeApp({ apiKey: o.apiKey, authDomain: o.authDomain, projectId: o.projectId, appId: o.appId });
  const auth = getAuth(app);
  let phoneStep: ConfirmationResult | null = null;
  const params = () => new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
  const toUser = async (u: User | null): Promise<AuthUser | null> => {
    if (!u) return null;
    let role = o.defaultRole;
    try { const claim = (await u.getIdTokenResult()).claims.role; if (typeof claim === "string" && claim) role = claim; } catch { /* offline */ }
    const email = u.email ?? "";
    const via = u.providerData[0]?.providerId;
    return {
      id: u.uid,
      email,
      name: u.displayName || email.split("@")[0] || u.phoneNumber || "Member",
      role,
      ...(u.photoURL ? { avatar: u.photoURL } : {}),
      ...(u.phoneNumber ? { phone: u.phoneNumber } : {}),
      ...(via ? { provider: via.replace(/\.com$/, "").replace(/^oidc\./, "").replace("twitter", "x") } : {}),
    };
  };
  const must = async (u: User | null) => { const x = await toUser(u); if (!x) throw new Error("Couldn't sign in"); return x; };
  const me = () => { if (!auth.currentUser) throw new Error("Not signed in"); return auth.currentUser; };

  return {
    kind: "firebase",
    can: { password: true, magicLink: true, emailCode: false, phone: true },
    async current() {
      await auth.authStateReady();
      // Opened from an email sign-in link: finish signing in.
      if (typeof window !== "undefined" && isSignInWithEmailLink(auth, window.location.href)) {
        const email = localStorage.getItem(EMAIL_KEY) ?? window.prompt("Confirm your email to finish signing in") ?? "";
        if (email) { const r = await signInWithEmailLink(auth, email, window.location.href); localStorage.removeItem(EMAIL_KEY); return toUser(r.user); }
      }
      return toUser(auth.currentUser);
    },
    async token() { return auth.currentUser ? await auth.currentUser.getIdToken() : null; },
    onChange(cb) { return onAuthStateChanged(auth, (u) => { void toUser(u).then(cb); }); },
    async signInWithProvider(p) {
      if (o.broker?.routes[p] && p === "google") {
        // Wren Sign-in: Google's ID token for Wren's app, accepted by this Firebase project.
        const r = await brokerSignIn(o.broker.connectUrl, p);
        if (!r.id_token) throw new Error("Google didn't send a sign-in token");
        await signInWithCredential(auth, GoogleAuthProvider.credential(r.id_token));
        return;
      }
      const provider = providerFor(p);
      try { await signInWithPopup(auth, provider); } catch (e) {
        if (String((e as { code?: string }).code).includes("popup-blocked")) await signInWithRedirect(auth, provider); else throw e;
      }
    },
    async signInWithPassword(email, password) { return must((await signInWithEmailAndPassword(auth, email, password)).user); },
    async signUp(email, password, name) {
      const r = await createUserWithEmailAndPassword(auth, email, password);
      if (name.trim()) await updateProfile(r.user, { displayName: name.trim() });
      return must(r.user);
    },
    async sendMagicLink(email, redirectTo) { await sendSignInLinkToEmail(auth, email, { url: redirectTo, handleCodeInApp: true }); localStorage.setItem(EMAIL_KEY, email); },
    async sendEmailCode() { throw new Error("Firebase can't send email codes. Use a magic link instead."); },
    async verifyEmailCode() { throw new Error("Firebase can't send email codes. Use a magic link instead."); },
    async sendPhoneCode(phone) { phoneStep = await signInWithPhoneNumber(auth, phone, new RecaptchaVerifier(auth, "nb-recaptcha", { size: "invisible" })); },
    async verifyPhoneCode(_phone, code) { if (!phoneStep) throw new Error("Send a code first"); const r = await phoneStep.confirm(code.trim()); phoneStep = null; return must(r.user); },
    async sendPasswordReset(email, redirectTo) { await sendPasswordResetEmail(auth, email, { url: redirectTo }); },
    isRecovery: () => params().get("mode") === "resetPassword" && !!params().get("oobCode"),
    async completePasswordReset(password) { await confirmPasswordReset(auth, params().get("oobCode") ?? "", password); },
    async updateProfile(patch) { const u = me(); if (patch.name !== undefined) await updateProfile(u, { displayName: patch.name.trim() }); return must(u); },
    async updatePassword(password) { await updatePassword(me(), password); },
    async deleteAccount() { await deleteUser(me()); },
    async signOut() { await signOut(auth); },
  };
}
