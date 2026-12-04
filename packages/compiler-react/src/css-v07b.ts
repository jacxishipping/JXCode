/** v0.7b sign-in, account, reset + user menu styles. Canvas always; exports only when sign-in is on. */
export const AUTH_CSS = `
/* ---------- Sign-in (v0.7b) ---------- */
.auth { display: flex; flex-direction: column; gap: 14px; width: 100%; max-width: 440px; margin: 0 auto; color: var(--color-text); }
.auth--card { padding: 32px 28px; border-radius: calc(var(--radius-lg) + 4px); background: var(--color-surface); border: 1px solid var(--color-border); box-shadow: 0 1px 2px rgba(0,0,0,.04), 0 18px 48px -18px rgba(0,0,0,.18); }
@media (max-width: 599px) { .auth--card { padding: 26px 18px; } }
.auth__title { margin: 0; font-size: var(--font-xl); font-weight: 850; letter-spacing: -0.02em; text-align: center; }
.auth__sub { margin: -6px 0 2px; color: var(--color-muted); text-align: center; font-size: var(--font-md); line-height: 1.45; }
.auth__providers { display: flex; flex-direction: column; gap: 10px; }
.auth-btn { display: flex; align-items: center; justify-content: center; gap: 10px; width: 100%; min-height: 48px; padding: 0 16px; border-radius: 999px; border: 1px solid var(--color-border); background: var(--color-surface); color: var(--color-text); font: inherit; font-weight: 700; font-size: var(--font-md); cursor: pointer; transition: transform .12s ease, background .15s ease, box-shadow .15s ease; }
.auth-btn:hover { background: color-mix(in srgb, var(--color-text) 4%, var(--color-surface)); box-shadow: 0 2px 10px -4px rgba(0,0,0,.18); }
.auth-btn:active { transform: scale(.98); }
.auth-btn svg { flex: none; }
.auth-btn--apple, .auth-btn--x { background: #000; border-color: #000; color: #fff; }
.auth-btn--apple:hover, .auth-btn--x:hover { background: #1c1c1e; }
.auth__or { display: flex; align-items: center; gap: 12px; color: var(--color-muted); font-size: var(--font-sm); font-weight: 600; }
.auth__or::before, .auth__or::after { content: ""; flex: 1; height: 1px; background: var(--color-border); }
.auth__form { display: flex; flex-direction: column; gap: 12px; }
.auth__methods { display: flex; padding: 3px; border-radius: 12px; background: color-mix(in srgb, var(--color-text) 7%, transparent); }
.auth__method { flex: 1; border: 0; background: none; padding: 8px 6px; border-radius: 9px; font: inherit; font-size: var(--font-sm); font-weight: 700; color: var(--color-muted); cursor: pointer; }
.auth__method.is-on { background: var(--color-surface); color: var(--color-text); box-shadow: 0 1px 3px rgba(0,0,0,.12); }
.auth__submit { width: 100%; justify-content: center; min-height: 48px; border-radius: 999px; }
.auth__forgot, .auth__alt, .auth__switch button, .auth-demo__cancel { border: 0; background: none; padding: 0; font: inherit; font-weight: 700; color: var(--color-primary); cursor: pointer; }
.auth__forgot { align-self: flex-end; margin-top: -4px; font-size: var(--font-sm); }
.auth__alt { align-self: center; font-size: var(--font-sm); }
.auth__switch { margin: 2px 0 0; text-align: center; color: var(--color-muted); font-size: var(--font-sm); }
.auth__terms { margin: 4px 0 0; text-align: center; color: var(--color-muted); font-size: var(--font-xs); line-height: 1.5; }
.auth__note { margin: 0; color: var(--color-muted); font-size: var(--font-sm); text-align: center; }
.auth__demo { margin: -2px 0 0; padding: 8px 12px; border-radius: 10px; background: color-mix(in srgb, var(--color-accent) 14%, var(--color-surface)); font-size: var(--font-sm); text-align: center; }
.auth__demo b { letter-spacing: .18em; font-size: var(--font-md); }
.auth__error { margin: 0; color: #D70015; font-weight: 650; font-size: var(--font-sm); text-align: center; }
.auth__ok { margin: 0; color: #248A3D; font-weight: 650; font-size: var(--font-sm); text-align: center; }
.auth__sent { display: flex; flex-direction: column; align-items: center; gap: 12px; text-align: center; }
.auth__sent p { margin: 0; line-height: 1.5; }
.auth__sent-icon { display: inline-flex; align-items: center; justify-content: center; align-self: center; width: 56px; height: 56px; border-radius: 999px; background: color-mix(in srgb, var(--color-primary) 12%, var(--color-surface)); color: var(--color-primary); }
.auth__sent-icon--ok { background: color-mix(in srgb, #34C759 16%, var(--color-surface)); color: #248A3D; }
.auth__me { display: flex; flex-direction: column; align-items: center; gap: 4px; text-align: center; }
.auth__me strong { font-size: var(--font-lg); margin-top: 6px; }
.auth__me span { color: var(--color-muted); font-size: var(--font-sm); }
.auth-avatar { display: inline-flex; align-items: center; justify-content: center; flex: none; border-radius: 999px; object-fit: cover; background: linear-gradient(135deg, var(--color-primary), var(--color-accent)); color: var(--color-onPrimary); font-weight: 800; letter-spacing: .02em; }
.auth-role { display: inline-block; margin-top: 6px; padding: 2px 10px; border-radius: 999px; background: color-mix(in srgb, var(--color-primary) 12%, var(--color-surface)); color: var(--color-primary); font-style: normal; font-weight: 750; font-size: var(--font-xs); text-transform: capitalize; }
.auth-account__who { display: flex; align-items: center; gap: 14px; padding: 4px 0 6px; }
.auth-account__who div { display: flex; flex-direction: column; min-width: 0; }
.auth-account__who strong { font-size: var(--font-lg); }
.auth-account__who span { color: var(--color-muted); font-size: var(--font-sm); overflow: hidden; text-overflow: ellipsis; }
.auth-account__row { display: flex; align-items: flex-end; gap: 10px; }
.auth-account__row .field { flex: 1; min-width: 0; }
.auth-account__row .btn { min-height: 46px; flex: none; }
.auth-account__actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-top: 6px; padding-top: 16px; border-top: 1px solid var(--color-border); }
.auth__danger { border: 0; background: none; padding: 0; font: inherit; font-weight: 700; font-size: var(--font-sm); color: #D70015; cursor: pointer; }
.auth__danger.is-sure { padding: 10px 16px; border-radius: 999px; background: #D70015; color: #fff; }
.auth-wait { display: flex; justify-content: center; padding: 80px 0; }
.auth-spin { width: 28px; height: 28px; border-radius: 999px; border: 3px solid color-mix(in srgb, var(--color-primary) 22%, transparent); border-top-color: var(--color-primary); animation: auth-spin .8s linear infinite; }
@keyframes auth-spin { to { transform: rotate(360deg); } }
.auth-noaccess { display: flex; justify-content: center; padding: 72px 20px; }
.auth-demo { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 20px; background: rgba(0,0,0,.42); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); animation: auth-fade .18s ease; }
@keyframes auth-fade { from { opacity: 0; } }
.auth-demo__card { width: 100%; max-width: 400px; display: flex; flex-direction: column; gap: 14px; padding: 22px; border-radius: 22px; background: var(--color-surface); color: var(--color-text); box-shadow: 0 30px 80px -20px rgba(0,0,0,.5); }
.auth-demo__head { display: flex; gap: 12px; align-items: flex-start; }
.auth-demo__head div { display: flex; flex-direction: column; gap: 2px; }
.auth-demo__head span { color: var(--color-muted); font-size: var(--font-sm); line-height: 1.4; }
.auth-demo__list { display: flex; flex-direction: column; gap: 6px; }
.auth-demo__user { display: flex; align-items: center; gap: 12px; padding: 10px; border-radius: 14px; border: 1px solid var(--color-border); background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.auth-demo__user:hover { background: color-mix(in srgb, var(--color-primary) 7%, transparent); border-color: color-mix(in srgb, var(--color-primary) 35%, var(--color-border)); }
.auth-demo__user span { display: flex; flex-direction: column; }
.auth-demo__user em { font-style: normal; color: var(--color-muted); font-size: var(--font-sm); }
.auth-demo__new { display: flex; gap: 8px; }
.auth-demo__new input { flex: 1; min-width: 0; font: inherit; padding: 10px 12px; border-radius: var(--radius-md); border: 1px solid var(--color-border); background: var(--color-background); color: var(--color-text); }
.auth-demo__cancel { align-self: center; font-size: var(--font-sm); }
.user-menu { position: relative; display: inline-flex; }
.user-menu__btn { display: inline-flex; align-items: center; gap: 8px; padding: 2px; border: 0; border-radius: 999px; background: none; color: inherit; font: inherit; font-weight: 700; cursor: pointer; }
.user-menu__btn:hover .auth-avatar { box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-primary) 25%, transparent); }
.user-menu__name { padding-right: 8px; }
.user-menu__pop { position: absolute; right: 0; top: calc(100% + 8px); z-index: 50; min-width: 220px; display: flex; flex-direction: column; padding: 6px; border-radius: 16px; background: var(--color-surface); border: 1px solid var(--color-border); box-shadow: 0 18px 48px -14px rgba(0,0,0,.28); animation: auth-fade .14s ease; }
.user-menu__who { display: flex; flex-direction: column; padding: 8px 10px 10px; border-bottom: 1px solid var(--color-border); margin-bottom: 4px; }
.user-menu__who span { color: var(--color-muted); font-size: var(--font-sm); }
.user-menu__pop button { border: 0; background: none; text-align: left; padding: 10px; border-radius: 10px; font: inherit; font-weight: 600; color: var(--color-text); cursor: pointer; }
.user-menu__pop button:hover { background: color-mix(in srgb, var(--color-text) 6%, transparent); }
.user-menu__signin { white-space: nowrap; }
.b-navbar__account { display: inline-flex; align-items: center; }
`;
