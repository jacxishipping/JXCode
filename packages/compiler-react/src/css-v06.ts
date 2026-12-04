/** Styles for the v0.6 library (elements, motion, interactive layouts). Shared by canvas + export. */
export const V06_CSS = `
/* Icons + lists */
.el-icon { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; line-height: 0; width: fit-content; }
.el-icon svg { display: block; }
.el-icon.tone-light { color: var(--color-onPrimary); }
.el-icon--badge { padding: 11px; border-radius: 14px; background: color-mix(in srgb, currentColor 13%, transparent); }
.el-list { margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; line-height: 1.5; }
.el-list--bullet, .el-list--number { padding-left: 1.3em; }
.el-list--check, .el-list--icon { list-style: none; }
.el-list--check li, .el-list--icon li { display: flex; gap: 10px; align-items: flex-start; }
.el-list__icon { color: var(--color-primary); margin-top: 2px; }
.el-list--ic-accent .el-list__icon { color: var(--color-accent); } .el-list--ic-inherit .el-list__icon { color: inherit; }
.el-social { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
.el-social a { color: inherit; display: inline-flex; align-items: center; justify-content: center; transition: transform .15s ease, background .15s ease, color .15s ease; }
.el-social--circle a { width: 44px; height: 44px; border-radius: 50%; background: var(--color-secondary); color: var(--color-text); }
.el-social a:hover { transform: translateY(-2px); color: var(--color-primary); }

/* Content */
.el-richtext { line-height: 1.7; max-width: 72ch; }
.el-richtext > :first-child { margin-top: 0; }
.el-richtext > :last-child { margin-bottom: 0; }
.el-richtext h1, .el-richtext h2, .el-richtext h3, .el-richtext h4 { line-height: 1.2; margin: 1.4em 0 .5em; font-weight: 850; }
.el-richtext h1 { font-size: var(--font-xxl); } .el-richtext h2 { font-size: var(--font-xl); } .el-richtext h3 { font-size: var(--font-lg); } .el-richtext h4 { font-size: var(--font-md); }
.el-richtext p, .el-richtext ul, .el-richtext ol, .el-richtext blockquote, .el-richtext pre { margin: 0 0 1em; }
.el-richtext a { color: var(--color-primary); font-weight: 600; }
.el-richtext blockquote { border-left: 3px solid var(--color-primary); padding: 4px 0 4px 16px; color: var(--color-muted); font-style: italic; }
.el-richtext code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: .9em; background: var(--color-secondary); padding: .1em .35em; border-radius: 6px; }
.el-richtext pre { background: #0F1117; color: #E6E8EF; padding: 16px; border-radius: var(--radius-md); overflow: auto; }
.el-richtext pre code { background: none; padding: 0; color: inherit; }
.el-richtext img { max-width: 100%; border-radius: var(--radius-md); }
.el-richtext hr { border: 0; border-top: 1px solid var(--color-border); margin: 2em 0; }
.el-quote { margin: 0; display: flex; flex-direction: column; gap: 14px; }
.el-quote blockquote { margin: 0; font-family: var(--font-heading); font-size: var(--font-xl); line-height: 1.35; font-weight: 700; letter-spacing: -0.01em; }
.el-quote blockquote::before { content: "“"; display: block; font-size: 2.4em; line-height: .7; color: var(--color-primary); }
.el-quote figcaption { display: flex; flex-direction: column; gap: 2px; }
.el-quote figcaption span { color: var(--color-muted); font-size: var(--font-sm); }
.el-avatar { display: inline-flex; align-items: center; gap: 12px; }
.el-avatar__img { border-radius: 50%; object-fit: cover; flex-shrink: 0; display: block; background: var(--color-secondary); }
.el-avatar__initials { display: inline-flex; align-items: center; justify-content: center; font-weight: 800; color: var(--color-primary); }
.el-avatar__meta { display: flex; flex-direction: column; line-height: 1.3; text-align: left; }
.el-avatar__meta span { color: var(--color-muted); font-size: var(--font-sm); }
.el-rating { display: inline-flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.el-rating__stars { position: relative; display: inline-block; font-size: 20px; letter-spacing: 2px; line-height: 1; }
.el-rating__base { color: var(--color-border); }
.el-rating__fill { position: absolute; left: 0; top: 0; overflow: hidden; white-space: nowrap; color: #F5B301; }
.el-rating__label { color: var(--color-muted); font-size: var(--font-sm); font-weight: 600; }
.el-progress { display: flex; flex-direction: column; gap: 8px; width: 100%; }
.el-progress__head { display: flex; justify-content: space-between; font-weight: 700; font-size: var(--font-sm); }
.el-progress__track { height: 10px; border-radius: 999px; background: var(--color-secondary); overflow: hidden; }
.el-progress__bar { height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--color-primary), var(--color-accent)); }
.el-table { width: 100%; overflow-x: auto; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); }
.el-table table { width: 100%; border-collapse: collapse; font-size: var(--font-sm); }
.el-table th, .el-table td { padding: 12px 16px; text-align: left; border-bottom: 1px solid var(--color-border); }
.el-table tr:last-child td { border-bottom: 0; }
.el-table th { font-weight: 800; }
.el-table--striped tbody tr:nth-child(even) { background: color-mix(in srgb, var(--color-secondary) 40%, transparent); }
.el-code { width: 100%; border-radius: var(--radius-md); overflow: hidden; background: #0F1117; color: #E6E8EF; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 14px; }
.el-code__bar { display: flex; justify-content: space-between; align-items: center; min-height: 34px; padding: 6px 14px; background: rgba(255,255,255,.06); font-size: 12px; text-transform: uppercase; letter-spacing: .06em; color: #9AA3B2; }
.el-code__bar button { font: inherit; text-transform: none; letter-spacing: 0; color: #E6E8EF; background: rgba(255,255,255,.1); border: 0; border-radius: 6px; padding: 4px 10px; cursor: pointer; }
.el-code pre { margin: 0; padding: 16px; overflow-x: auto; line-height: 1.6; }

/* Media */
.el-embed { position: relative; width: 100%; border-radius: var(--radius-md); overflow: hidden; background: #000; }
.el-embed iframe, .el-map iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
.el-embed--r169 { aspect-ratio: 16 / 9; } .el-embed--r43 { aspect-ratio: 4 / 3; } .el-embed--r11 { aspect-ratio: 1; }
.el-embed--r916 { aspect-ratio: 9 / 16; max-width: 420px; } .el-embed--r219 { aspect-ratio: 21 / 9; }
.el-embed--player { height: 152px; background: transparent; }
.el-map { position: relative; width: 100%; border-radius: var(--radius-md); overflow: hidden; background: var(--color-secondary); }
.el-map > .wren-map { position: absolute; inset: 0; }
.el-audio { margin: 0; display: flex; flex-direction: column; gap: 8px; width: 100%; }
.el-audio figcaption { font-weight: 700; }
.el-audio audio { width: 100%; }

/* Motion */
.el-counter { font-family: var(--font-heading); font-weight: 900; letter-spacing: -0.03em; line-height: 1; font-variant-numeric: tabular-nums; }
.el-counter--lg { font-size: var(--font-lg); } .el-counter--xl { font-size: var(--font-xl); } .el-counter--xxl { font-size: var(--font-xxl); } .el-counter--display { font-size: var(--font-display); }
.el-typewriter { margin: 0; }
.el-typewriter__word { color: var(--color-primary); }
.el-typewriter__caret { display: inline-block; width: .07em; min-width: 2px; height: .95em; margin-left: .05em; background: currentColor; vertical-align: -0.08em; animation: nb-caret 1s steps(1) infinite; }
@keyframes nb-caret { 50% { opacity: 0; } }
.el-countdown { display: flex; gap: 12px; flex-wrap: wrap; }
.el-countdown__unit { display: flex; flex-direction: column; align-items: center; gap: 6px; min-width: 78px; padding: 14px 10px; border-radius: var(--radius-md); background: var(--color-surface); border: 1px solid var(--color-border); }
.el-countdown__num { font-family: var(--font-heading); font-size: var(--font-xxl); font-weight: 900; line-height: 1; font-variant-numeric: tabular-nums; }
.el-countdown__label { font-size: var(--font-xs); text-transform: uppercase; letter-spacing: .08em; color: var(--color-muted); font-weight: 700; }
.el-countdown.is-done { font-size: var(--font-xl); font-weight: 800; }

/* Ticker */
.l-ticker { display: flex; overflow: hidden; width: 100%; --tk-gap: 56px; --tk-speed: 30s; }
.l-ticker--fade { -webkit-mask-image: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent); mask-image: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent); }
.l-ticker__track { display: flex; flex-shrink: 0; width: max-content; animation: nb-ticker var(--tk-speed) linear infinite; }
.l-ticker--right .l-ticker__track { animation-direction: reverse; }
.l-ticker--pause:hover .l-ticker__track { animation-play-state: paused; }
.l-ticker__group { display: flex; align-items: center; gap: var(--tk-gap); padding-right: var(--tk-gap); flex-shrink: 0; }
.l-ticker__group > * { flex-shrink: 0; }
@keyframes nb-ticker { from { transform: translateX(0); } to { transform: translateX(-50%); } }
@media (prefers-reduced-motion: reduce) { .l-ticker__track { animation: none; } }

/* Accordion */
.l-accordion { border-bottom: 1px solid var(--color-border); width: 100%; }
.l-accordion__title { list-style: none; cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 18px 0; font-weight: 800; font-size: var(--font-lg); }
.l-accordion__title::-webkit-details-marker { display: none; }
.l-accordion__icon { width: 14px; height: 14px; position: relative; flex-shrink: 0; }
.l-accordion__icon::before, .l-accordion__icon::after { content: ""; position: absolute; left: 0; top: 6px; width: 14px; height: 2px; border-radius: 2px; background: currentColor; transition: transform .25s cubic-bezier(.2,.8,.2,1); }
.l-accordion__icon::after { transform: rotate(90deg); }
.l-accordion[open] .l-accordion__icon::after { transform: rotate(0deg); }
.l-accordion__body { display: flex; flex-direction: column; gap: 12px; padding: 0 0 20px; color: var(--color-muted); line-height: 1.6; }

/* Tabs */
.l-tabs { display: flex; flex-direction: column; gap: 20px; width: 100%; }
.l-tabs__bar { display: flex; gap: 6px; flex-wrap: wrap; }
.l-tabs--pills .l-tabs__bar { background: var(--color-secondary); padding: 4px; border-radius: var(--radius-full); align-self: flex-start; }
.l-tabs__tab { font: inherit; font-weight: 700; border: 0; background: none; color: var(--color-muted); padding: 8px 16px; border-radius: var(--radius-full); cursor: pointer; transition: background .2s, color .2s, box-shadow .2s; }
.l-tabs--pills .l-tabs__tab.is-on { background: var(--color-surface); color: var(--color-text); box-shadow: var(--shadow-sm); }
.l-tabs--underline .l-tabs__bar { border-bottom: 1px solid var(--color-border); gap: 22px; }
.l-tabs--underline .l-tabs__tab { border-radius: 0; padding: 10px 2px; margin-bottom: -1px; border-bottom: 2px solid transparent; }
.l-tabs--underline .l-tabs__tab.is-on { color: var(--color-text); border-bottom-color: var(--color-primary); }
.l-tabs__pane { display: flex; flex-direction: column; gap: 16px; }

/* Carousel */
.l-carousel { position: relative; width: 100%; --per: 1; --gap: 16px; }
.l-carousel__track { position: relative; display: flex; gap: var(--gap); overflow-x: auto; scroll-snap-type: x mandatory; scroll-behavior: smooth; scrollbar-width: none; border-radius: var(--radius-lg); }
.l-carousel__track::-webkit-scrollbar { display: none; }
.l-carousel__slide { flex: 0 0 calc((100% - (var(--per) - 1) * var(--gap)) / var(--per)); scroll-snap-align: start; display: flex; flex-direction: column; min-width: 0; }
.l-carousel__slide > * { flex: 1 1 auto; }
.l-carousel__arrow { position: absolute; top: 50%; translate: 0 -50%; width: 42px; height: 42px; border-radius: 50%; border: 0; background: var(--color-surface); color: var(--color-text); box-shadow: var(--shadow-md); display: flex; align-items: center; justify-content: center; cursor: pointer; z-index: 2; }
.l-carousel__arrow--prev { left: 12px; } .l-carousel__arrow--next { right: 12px; }
.l-carousel__dots { display: flex; justify-content: center; gap: 8px; margin-top: 14px; }
.l-carousel__dots button { width: 8px; height: 8px; border-radius: 99px; border: 0; padding: 0; background: var(--color-border); cursor: pointer; transition: width .25s, background .25s; }
.l-carousel__dots button.is-on { width: 22px; background: var(--color-primary); }
@media (max-width: 599px) { .l-carousel { --per: 1 !important; } }
/* Collection list: search + paging (v0.6b) */
.l-collection__tools, .l-collection__pager { grid-column: 1 / -1; }
.l-collection__tools { display: flex; }
.l-collection__search { display: flex; align-items: center; gap: 8px; width: min(100%, 420px); padding: 10px 16px; border-radius: 999px; border: 1px solid var(--color-border); background: var(--color-surface); color: var(--color-muted); }
.l-collection__search input { border: 0; outline: 0; background: transparent; font: inherit; color: var(--color-text); flex: 1; min-width: 0; }
.l-collection__pager { display: flex; gap: 6px; justify-content: center; align-items: center; flex-wrap: wrap; margin-top: 4px; }
.l-pager__btn { min-width: 38px; height: 38px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--color-border); background: var(--color-surface); color: var(--color-text); font: 600 14px/1 inherit; font-family: inherit; cursor: pointer; }
.l-pager__btn.is-on { background: var(--color-primary); border-color: var(--color-primary); color: var(--color-onPrimary); }
.l-pager__btn:disabled { opacity: .4; cursor: default; }
`;
