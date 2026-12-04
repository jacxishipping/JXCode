// Subset of the Firebase v11 modular SDK types for offline type-checks.
declare module "firebase/app" {
  export interface FirebaseOptions { apiKey?: string; authDomain?: string; projectId?: string; appId?: string; storageBucket?: string; messagingSenderId?: string; measurementId?: string }
  export interface FirebaseApp { readonly name: string; readonly options: FirebaseOptions }
  export function initializeApp(options: FirebaseOptions, name?: string): FirebaseApp;
}
declare module "firebase/auth" {
  import type { FirebaseApp } from "firebase/app";
  export interface UserInfo { readonly providerId: string; readonly uid: string; readonly displayName: string | null; readonly email: string | null; readonly phoneNumber: string | null; readonly photoURL: string | null }
  export interface ParsedToken { exp?: string; sub?: string; auth_time?: string; iat?: string; [key: string]: unknown }
  export interface IdTokenResult { token: string; claims: ParsedToken; signInProvider: string | null }
  export interface User extends UserInfo { readonly emailVerified: boolean; readonly providerData: UserInfo[]; getIdTokenResult(forceRefresh?: boolean): Promise<IdTokenResult> }
  export interface UserCredential { user: User; providerId: string | null; operationType: "link" | "reauthenticate" | "signIn" }
  export interface Auth { readonly currentUser: User | null; authStateReady(): Promise<void>; languageCode: string | null }
  export interface AuthProvider { readonly providerId: string }
  export type Unsubscribe = () => void;
  export interface ActionCodeSettings { url: string; handleCodeInApp?: boolean }
  export interface ApplicationVerifier { readonly type: string; verify(): Promise<string> }
  export interface ConfirmationResult { readonly verificationId: string; confirm(verificationCode: string): Promise<UserCredential> }
  export class GoogleAuthProvider implements AuthProvider { readonly providerId: string; constructor(); static credential(idToken?: string | null, accessToken?: string | null): OAuthCredential }
  export class GithubAuthProvider implements AuthProvider { readonly providerId: string; constructor() }
  export class FacebookAuthProvider implements AuthProvider { readonly providerId: string; constructor() }
  export class TwitterAuthProvider implements AuthProvider { readonly providerId: string; constructor() }
  export class OAuthProvider implements AuthProvider { readonly providerId: string; constructor(providerId: string) }
  export class RecaptchaVerifier implements ApplicationVerifier { readonly type: string; constructor(authExtern: Auth, containerOrId: HTMLElement | string, parameters?: { size?: "invisible" | "normal" | "compact"; [k: string]: unknown }); verify(): Promise<string> }
  export function getAuth(app?: FirebaseApp): Auth;
  export function onAuthStateChanged(auth: Auth, nextOrObserver: (user: User | null) => void): Unsubscribe;
  export function signInWithPopup(auth: Auth, provider: AuthProvider): Promise<UserCredential>;
  export function signInWithRedirect(auth: Auth, provider: AuthProvider): Promise<never>;
  export function signInWithEmailAndPassword(auth: Auth, email: string, password: string): Promise<UserCredential>;
  export function createUserWithEmailAndPassword(auth: Auth, email: string, password: string): Promise<UserCredential>;
  export function updateProfile(user: User, profile: { displayName?: string | null; photoURL?: string | null }): Promise<void>;
  export function sendSignInLinkToEmail(auth: Auth, email: string, actionCodeSettings: ActionCodeSettings): Promise<void>;
  export function isSignInWithEmailLink(auth: Auth, emailLink: string): boolean;
  export function signInWithEmailLink(auth: Auth, email: string, emailLink?: string): Promise<UserCredential>;
  export function sendPasswordResetEmail(auth: Auth, email: string, actionCodeSettings?: ActionCodeSettings): Promise<void>;
  export function confirmPasswordReset(auth: Auth, oobCode: string, newPassword: string): Promise<void>;
  export function updatePassword(user: User, newPassword: string): Promise<void>;
  export function deleteUser(user: User): Promise<void>;
  export function signOut(auth: Auth): Promise<void>;
  export function signInWithPhoneNumber(auth: Auth, phoneNumber: string, appVerifier?: ApplicationVerifier): Promise<ConfirmationResult>;
}
