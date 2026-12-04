// Subset of @supabase/supabase-js v2 types (mirrors the real unions) for offline type-checks.
declare module "@supabase/supabase-js" {
  export type Provider = "apple" | "azure" | "bitbucket" | "discord" | "facebook" | "figma" | "github" | "gitlab" | "google" | "kakao" | "keycloak" | "linkedin" | "linkedin_oidc" | "notion" | "slack" | "slack_oidc" | "spotify" | "twitch" | "twitter" | "workos" | "zoom" | "fly";
  export interface UserMetadata { [key: string]: any }
  export interface UserAppMetadata { provider?: string; [key: string]: any }
  export interface User { id: string; app_metadata: UserAppMetadata; user_metadata: UserMetadata; aud: string; email?: string; phone?: string; created_at: string }
  export interface Session { access_token: string; refresh_token: string; expires_in: number; token_type: string; user: User }
  export class AuthError extends Error { status: number | undefined; code: string | undefined }
  export type AuthChangeEvent = "INITIAL_SESSION" | "PASSWORD_RECOVERY" | "SIGNED_IN" | "SIGNED_OUT" | "TOKEN_REFRESHED" | "USER_UPDATED" | "MFA_CHALLENGE_VERIFIED";
  export type AuthResponse = { data: { user: User | null; session: Session | null }; error: null } | { data: { user: null; session: null }; error: AuthError };
  export type AuthTokenResponsePassword = { data: { user: User; session: Session }; error: null } | { data: { user: null; session: null }; error: AuthError };
  export type AuthOtpResponse = { data: { user: null; session: null; messageId?: string | null }; error: null } | { data: { user: null; session: null; messageId?: string | null }; error: AuthError };
  export type OAuthResponse = { data: { provider: Provider; url: string }; error: null } | { data: { provider: Provider; url: null }; error: AuthError };
  export type UserResponse = { data: { user: User }; error: null } | { data: { user: null }; error: AuthError };
  export interface Subscription { id: string; callback: (event: AuthChangeEvent, session: Session | null) => void; unsubscribe: () => void }
  export interface SupabaseAuthClient {
    getSession(): Promise<{ data: { session: Session }; error: null } | { data: { session: null }; error: AuthError } | { data: { session: null }; error: null }>;
    onAuthStateChange(callback: (event: AuthChangeEvent, session: Session | null) => void | Promise<void>): { data: { subscription: Subscription } };
    signInWithOAuth(credentials: { provider: Provider; options?: { redirectTo?: string; scopes?: string; queryParams?: Record<string, string>; skipBrowserRedirect?: boolean } }): Promise<OAuthResponse>;
    signInWithPassword(credentials: { email: string; password: string } | { phone: string; password: string }): Promise<AuthTokenResponsePassword>;
    signUp(credentials: { email: string; password: string; options?: { emailRedirectTo?: string; data?: object; captchaToken?: string } }): Promise<AuthResponse>;
    signInWithOtp(credentials: { email: string; options?: { emailRedirectTo?: string; shouldCreateUser?: boolean; data?: object } } | { phone: string; options?: { shouldCreateUser?: boolean; channel?: "sms" | "whatsapp" } }): Promise<AuthOtpResponse>;
    verifyOtp(params: { email: string; token: string; type: "signup" | "invite" | "magiclink" | "recovery" | "email_change" | "email" } | { phone: string; token: string; type: "sms" | "phone_change" } | { token_hash: string; type: "email" | "magiclink" | "recovery" | "signup" }): Promise<AuthResponse>;
    exchangeCodeForSession(authCode: string): Promise<AuthResponse>;
    setSession(s: { access_token: string; refresh_token: string }): Promise<AuthResponse>;
    signInWithIdToken(c: { provider: "google" | "apple" | "azure" | "facebook" | string; token: string; nonce?: string }): Promise<AuthResponse>;
    resetPasswordForEmail(email: string, options?: { redirectTo?: string; captchaToken?: string }): Promise<{ data: {}; error: null } | { data: null; error: AuthError }>;
    updateUser(attributes: { email?: string; phone?: string; password?: string; data?: object }): Promise<UserResponse>;
    signOut(options?: { scope?: "global" | "local" | "others" }): Promise<{ error: AuthError | null }>;
  }
  export interface PostgrestError { message: string; details: string; hint: string; code: string }
  export interface SupabaseClient {
    auth: SupabaseAuthClient;
    rpc(fn: string, args?: object): PromiseLike<{ data: unknown; error: PostgrestError | null }>;
  }
  export function createClient(url: string, key: string, options?: { auth?: { autoRefreshToken?: boolean; persistSession?: boolean; detectSessionInUrl?: boolean; flowType?: "implicit" | "pkce"; storageKey?: string; storage?: { getItem(k: string): Promise<string | null> | string | null; setItem(k: string, v: string): Promise<void> | void; removeItem(k: string): Promise<void> | void } } }): SupabaseClient;
}
