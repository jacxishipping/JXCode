/** v0.7 form builder + modal styles. Part of BASE_CSS (canvas + export). */
export const V07_CSS = `
/* ---------- Forms (v0.7) ---------- */
.l-form { display: flex; flex-direction: column; position: relative; }
.l-form__step { display: contents; }
.l-form__step[hidden] { display: none !important; }
.l-form__actions { display: flex; gap: 10px; align-items: center; justify-content: flex-start; flex-wrap: wrap; margin-top: 4px; }
.l-form__actions .btn--primary:disabled { opacity: .6; cursor: progress; }
.l-form__trap { position: absolute !important; left: -9999px !important; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.l-form__fail { margin: 0; color: #D70015; font-weight: 700; font-size: var(--font-sm); }
.l-form--done { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 22px; border-radius: var(--radius-lg); background: color-mix(in srgb, var(--color-primary) 9%, var(--color-surface)); }
.l-form__ok { margin: 0; font-weight: 750; font-size: var(--font-lg); color: var(--color-text); }
.l-form__again { border: 0; background: none; color: var(--color-primary); font: inherit; font-weight: 750; cursor: pointer; padding: 0; }
.l-form__progress { position: relative; height: 8px; border-radius: 999px; background: color-mix(in srgb, var(--color-text) 10%, transparent); margin-bottom: 14px; }
.l-form__progress span { position: absolute; inset: 0 auto 0 0; border-radius: inherit; background: var(--color-primary); transition: width .35s cubic-bezier(.2,.8,.2,1); }
.l-form__progress em { position: absolute; right: 0; top: 14px; font-style: normal; font-size: var(--font-xs); font-weight: 700; color: var(--color-muted); }
.l-form__dots { display: flex; gap: 8px; list-style: none; margin: 0 0 6px; padding: 0; }
.l-form__dots button { width: 30px; height: 30px; border-radius: 999px; border: 2px solid var(--color-border); background: var(--color-surface); color: var(--color-muted); font: inherit; font-weight: 800; font-size: 13px; cursor: pointer; }
.l-form__dots .is-on button { border-color: var(--color-primary); color: var(--color-primary); }
.l-form__dots .is-done button { background: var(--color-primary); border-color: var(--color-primary); color: var(--color-onPrimary); }
.field__label { display: inline-flex; gap: 3px; }
.field__req { color: #D70015; font-style: normal; }
.field__help { font-weight: 500; font-size: var(--font-xs); color: var(--color-muted); }
.field__error { font-weight: 650; font-size: var(--font-xs); color: #D70015; }
.field--error input, .field--error textarea, .field--error select, .field--error .field__drop, .field--error .field__sign canvas { border-color: #D70015 !important; }
.field input[type=checkbox], .field input[type=radio] { width: 20px; height: 20px; padding: 0; margin: 0; accent-color: var(--color-primary); flex: none; }
.field__select { position: relative; display: flex; }
.field__select select { appearance: none; -webkit-appearance: none; width: 100%; font: inherit; font-weight: 500; font-size: var(--font-md); padding: 12px 40px 12px 14px; border-radius: var(--radius-md); border: 1px solid var(--color-border); background: var(--color-surface); color: var(--color-text); cursor: pointer; }
.field__select::after { content: ""; position: absolute; right: 16px; top: 50%; width: 8px; height: 8px; border: solid var(--color-muted); border-width: 0 2px 2px 0; transform: translateY(-70%) rotate(45deg); pointer-events: none; }
.field--check { gap: 4px; }
.field__row { display: flex; align-items: center; gap: 10px; font-weight: 600; font-size: var(--font-md); cursor: pointer; }
.field__choices { display: flex; flex-direction: column; gap: 8px; }
.field__choices--row { flex-direction: row; flex-wrap: wrap; }
.field__choice { display: flex; align-items: center; gap: 10px; padding: 11px 14px; border-radius: var(--radius-md); border: 1px solid var(--color-border); background: var(--color-surface); font-weight: 600; font-size: var(--font-md); cursor: pointer; }
.field__choice.is-on { border-color: var(--color-primary); box-shadow: 0 0 0 1px var(--color-primary) inset; }
.field__switch { position: relative; width: 50px; height: 30px; flex: none; border-radius: 999px; border: 0; background: color-mix(in srgb, var(--color-text) 18%, transparent); cursor: pointer; transition: background .2s ease; padding: 0; }
.field__switch span { position: absolute; left: 3px; top: 3px; width: 24px; height: 24px; border-radius: 999px; background: #fff; box-shadow: 0 2px 6px rgba(0,0,0,.2); transition: transform .22s cubic-bezier(.2,.8,.2,1); }
.field__switch.is-on { background: #34C759; }
.field__switch.is-on span { transform: translateX(20px); }
.field__slider { display: flex; align-items: center; gap: 12px; }
.field__slider input { flex: 1; accent-color: var(--color-primary); padding: 0; border: 0; background: none; }
.field__slider output { min-width: 3.2em; text-align: right; font-weight: 800; font-variant-numeric: tabular-nums; }
.field__stars { display: flex; gap: 4px; }
.field__star { border: 0; background: none; padding: 2px; cursor: pointer; color: color-mix(in srgb, var(--color-text) 22%, transparent); }
.field__star svg { fill: currentColor; display: block; transition: transform .12s ease; }
.field__star.is-on { color: #FFB800; }
.field__star:hover svg { transform: scale(1.12); }
.field__drop { position: relative; display: flex; align-items: center; justify-content: center; min-height: 92px; padding: 16px; border-radius: var(--radius-md); border: 1.5px dashed var(--color-border); background: var(--color-surface); color: var(--color-muted); font-weight: 600; text-align: center; }
.field__drop.has-files { border-style: solid; color: var(--color-text); }
.field__drop input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.field__sign { position: relative; display: block; }
.field__sign canvas { display: block; width: 100%; border-radius: var(--radius-md); border: 1px solid var(--color-border); background: var(--color-surface); color: var(--color-text); touch-action: none; cursor: crosshair; }
.field__sign-clear { position: absolute; right: 8px; top: 8px; border: 0; border-radius: 999px; padding: 4px 10px; background: color-mix(in srgb, var(--color-text) 8%, transparent); color: var(--color-text); font: inherit; font-size: var(--font-xs); font-weight: 700; cursor: pointer; }
/* ---------- Modal ---------- */
.l-modal__backdrop { position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; padding: 20px; background: rgba(0,0,0,.42); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); animation: l-modal-fade .2s ease; }
.l-modal { position: relative; width: 100%; display: flex; flex-direction: column; max-height: calc(100vh - 40px); overflow: auto; box-shadow: 0 30px 80px -20px rgba(0,0,0,.45); animation: l-modal-pop .28s cubic-bezier(.2,.8,.2,1); }
.l-modal--inline { box-shadow: none; animation: none; margin: 0 auto; outline: 1.5px dashed rgba(94,92,230,.6); outline-offset: 4px; }
.l-modal--inline::before { content: "Modal · " attr(data-label); position: absolute; top: -26px; left: 0; font: 700 11px -apple-system, system-ui, sans-serif; color: #5E5CE6; }
.l-modal__x { position: absolute; right: 12px; top: 10px; width: 32px; height: 32px; border: 0; border-radius: 999px; background: color-mix(in srgb, var(--color-text) 8%, transparent); color: var(--color-text); font-size: 20px; line-height: 1; cursor: pointer; }
@keyframes l-modal-fade { from { opacity: 0; } }
@keyframes l-modal-pop { from { opacity: 0; transform: translateY(14px) scale(.97); } }
`;
