/**
 * Privacy Policy + Terms of Service for a Wren Connect server (/privacy and /terms).
 * Google's OAuth verification needs both on the app's own domain, linked from the home page, and the privacy
 * policy must say how Google user data is used, stored, shared and deleted (including the Limited Use rules).
 * Every statement here matches what the server actually does; operators fill in who they are with LEGAL_* env vars.
 */
import { WREN_FAVICON, WREN_MARK_SVG } from "./brand-mark.ts";
import { BRAND } from "../../../packages/core/src/brand.ts";

export interface LegalInfo {
  /** Who runs this service (person or company). */
  name: string;
  /** Contact for privacy questions + deletion requests. */
  email: string;
  /** Laws + courts that apply. */
  country: string;
  /** Public address of the service, e.g. https://wren.osian.tech */
  site: string;
  /** "8 November 2026" */
  effective: string;
}

export function legalFromEnv(env: Record<string, string | undefined>, site: string): LegalInfo {
  return {
    name: env.LEGAL_NAME?.trim() || "the JXCode operator",
    email: env.LEGAL_EMAIL?.trim() || "",
    country: env.LEGAL_COUNTRY?.trim() || "India",
    site,
    effective: env.LEGAL_EFFECTIVE?.trim() || "19 November 2026",
  };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Brand the static policy copy, preserving interpolated operator details. */
function productCopy(parts: TemplateStringsArray, ...values: string[]): string {
  return parts.map((part, i) => part.replace(/\bWren\b/g, BRAND.name) + (values[i] ?? "")).join("");
}

function shell(title: string, info: LegalInfo, body: string): string {
  const contact = info.email ? `<a href="mailto:${esc(info.email)}">${esc(info.email)}</a>` : "the contact address on our Google sign-in screen";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · ${BRAND.name}</title><link rel="icon" type="image/svg+xml" href="${WREN_FAVICON}"><meta name="description" content="${esc(title)} for ${BRAND.name}, the visual website and app builder.">
<style>
:root{color-scheme:light dark}
body{margin:0;background:#F5F6F8;color:#202630;font:400 16px/1.7 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
@media (prefers-color-scheme:dark){body{background:#15181D;color:#EDF0F5}a{color:#8CB4FF}.muted,nav a{color:#B2BBC8}}
header,main,footer{max-width:760px;margin:0 auto;padding:0 24px}
header{display:flex;align-items:center;justify-content:space-between;padding-top:28px;padding-bottom:12px}
.brand{font-weight:600;font-size:19px;text-decoration:none;color:inherit;display:flex;gap:12px;align-items:center}
.brand svg{width:30px;height:30px;display:block;flex:none}
nav a{margin-left:18px;color:#5D5A54;text-decoration:none;font-weight:600;font-size:15px}
h1{font-size:40px;line-height:1.1;letter-spacing:-.02em;margin:36px 0 6px}
h2{font-size:22px;margin:40px 0 8px;letter-spacing:-.01em}
h3{font-size:17px;margin:22px 0 4px}
.muted{color:#6B675F;font-size:15px}
a{color:#1D4ED8}
li{margin:4px 0}
.box{border:1px solid color-mix(in srgb,currentColor 18%,transparent);border-radius:14px;padding:4px 20px;margin:18px 0}
footer{padding-top:40px;padding-bottom:48px;font-size:14px}
code{font-size:14px}
</style></head><body>
<header><a class="brand" href="/">${WREN_MARK_SVG}${BRAND.name}</a><nav><a href="/about">About</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/">Open ${BRAND.name}</a></nav></header>
<main><h1>${esc(title)}</h1><p class="muted">Effective ${esc(info.effective)} · ${esc(info.site.replace(/^https?:\/\//, ""))}</p>
${body.replaceAll("{{contact}}", contact)}
</main>
<footer class="muted"><p>Contact ${contact}.</p><p><a href="https://github.com/dhyanamgit/wren">${BRAND.credit}</a><br>${BRAND.modified} · <a href="/source.tar.gz">Source code</a></p></footer></body></html>`;
}

/** Public home page for Google's OAuth review: what Wren is, what it does with Google data, links to the policies. */
export function aboutHtml(info: LegalInfo): string {
  const who = esc(info.name);
  return shell(`About ${BRAND.name}`, info, productCopy`
<p><b>Wren</b> is a free, no-code builder for websites and mobile apps, run by ${who}. You design pages visually, connect the services you already use, and export real code (React by default) whenever you like. There are no plans or paywalls.</p>
<p><a href="/" style="display:inline-block;background:#2563EB;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:500">Open Wren</a></p>

<h2>What you can build</h2>
<ul>
<li>Websites and web apps: pages, layouts, animations, forms, a CMS, an online store, members-only pages.</li>
<li>Native mobile apps (React Native) from the same project.</li>
<li>Apps that work with the tools you use: Google Sheets, Calendar, Gmail, Drive, Analytics, Firebase, Supabase, Stripe, Razorpay, PayPal and more, each connected in one click.</li>
</ul>

<h2>How Wren uses Google data</h2>
<p>Wren asks for a Google permission only when you turn on a feature that needs it, and uses it only for that feature:</p>
<ul>
<li><b>Sign in with Google</b>: your name, email and picture identify your Wren account, so your projects sync between devices.</li>
<li><b>Google Sheets</b>: show rows in your app's lists and add rows from your app's forms.</li>
<li><b>Google Calendar</b>: show upcoming events and add bookings your visitors make.</li>
<li><b>Gmail</b>: send your app's notification emails from your address (send only; Wren can't read your inbox).</li>
<li><b>Google Drive</b>: save and open files your Wren app created or that you picked (not the rest of your Drive).</li>
<li><b>Google Analytics</b>: pick a GA4 property for your app and see its numbers (read only).</li>
<li><b>Firebase</b> and <b>Google Cloud</b>: pick or create the Firebase project your app signs people in with.</li>
</ul>
<p>Wren's use of information received from Google APIs adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the Limited Use requirements. We don't sell data, show ads, or train AI models on it. Disconnect any service in Wren at any time and its tokens are deleted from our server.</p>
<p>Read the <a href="/privacy">Privacy Policy</a> and <a href="/terms">Terms of Service</a>.</p>
`);
}

export function privacyHtml(info: LegalInfo): string {
  const who = esc(info.name);
  const site = esc(info.site);
  return shell("Privacy Policy", info, productCopy`
<p>Wren is a no-code builder for websites and apps. This policy explains what information the Wren service at <a href="${site}">${site}</a> (the Wren studio and the Wren Connect server behind it) handles, why, and the choices you have. Wren is run by ${who} ("we", "us").</p>

<div class="box">
<h3>The short version</h3>
<ul>
<li>Signed out, your projects stay on your device. Signed in, they are also kept in Wren Cloud on our server so they sync to your other devices and the people you invite.</li>
<li>When you connect a Google account (or another service), we keep only what's needed to make that connection work, encrypted.</li>
<li>We never sell your data, never use it for ads, and never use Google user data to train AI models.</li>
<li>You can disconnect and have your data deleted at any time.</li>
</ul>
</div>

<h2>1. Information we handle</h2>
<h3>Projects you build</h3>
<p>The pages, styles, content and logic you create are saved in your browser's storage (or in the desktop app) on your device first. If you're signed out, they stay on your device and are not uploaded to our server. If you turn on agent sharing (Agents → Connect server), the project is relayed between your open studio tab and the AI agents you authorize. Relayed edits are held in memory only while that link is in use and are forgotten after 24 hours without activity.</p>
<h3>Your Wren account + Wren Cloud</h3>
<p>Signing in to Wren is optional and uses Sign in with Google. When you sign in, Google tells us your account ID, email address, name and profile picture; we store them in Wren's own database on our server to identify your account. The first time you sign in, Wren asks a few questions for your profile: your name, a username, what describes you, what you want to build, your experience, and optionally your country, a short bio and a profile photo. We store those answers (the photo as an image inside the database) to show your profile and to make Wren more useful for what you build; they are never sold or used for ads. Edit them any time on your profile page. While you're signed in, Wren copies your projects and the images and files you upload into them to Wren Cloud (our database and file storage on the same server), so you can open them on your other devices. We also keep a hashed sign-in session for each device (with its browser name) and the time it was last used. We don't keep your Google access token after sign-in.</p>
<h3>Features that keep data on our server</h3>
<p>Some features only work if our server keeps data for you. Each one stores only what it needs, and only once you turn it on:</p>
<ul>
<li><b>Sharing + live editing.</b> When you invite someone to a project, we store their email address and role. While several people edit together, we pass everyone's edits and cursor positions between them; edits are saved into the project, cursor positions are not kept.</li>
<li><b>Wren Hosting.</b> When you publish a site, we store its built files, the settings you choose (address, custom domains, password) and the server-side settings your site needs (sealed with AES-256-GCM). If the operator puts a content delivery network such as Cloudflare in front, it caches the site's public files to serve them faster.</li>
<li><b>Wren Database.</b> If your app keeps records in Wren Database, we store those records and your access rules. You decide what your app collects from its visitors; for that data you are the controller and we process it on your behalf.</li>
<li><b>Wren Store.</b> Payments are taken by the payment service you connect (Stripe, Razorpay, PayPal, Square and others); card details go straight to them and never reach us. We may keep order details your app records (items, totals, the buyer's email) so it can send receipts and download links.</li>
<li><b>Agents (MCP).</b> When an AI agent signs in to a project you share, we keep a record of the agent's name and when you allowed it, plus hashed sign-in tokens, until you revoke it or stop sharing.</li>
<li><b>Push notifications, Wren Analytics, plugins.</b> Push keys for the devices you register; your app's analytics as described in section 7; plugins you publish to the plugin directory are public.</li>
<li><b>AI features.</b> Wren AI talks to the AI service you choose (or a model on your own computer) directly from your device with your own key, which stays on your device. If the operator runs Wren AI on our server, the code you ask it to convert is sent to that model only to answer you, and is not kept or used for training.</li>
</ul>
<h3>Accounts you connect</h3>
<p>When you click a one-click integration (for example Google Sheets) or a sign-in button, you sign in with that provider on its own page. The provider then gives our server an access token and, usually, a refresh token. We store:</p>
<ul>
<li>the refresh token (and a short-lived access token), encrypted with AES-256-GCM on our server, so the connection keeps working without you signing in again;</li>
<li>the email address of the connected account, so you can see which account a connection uses;</li>
<li>which services you connected and when, so they can be listed and revoked.</li>
</ul>
<p>We don't receive or store your provider password.</p>
<h3>Content from connected services</h3>
<p>When the apps you build read or write data in a connected service (rows in a sheet, calendar events, an email you send, files, analytics numbers), our server passes those requests to the provider and the answers back to your app. That content is not stored on our server and is not used for anything else.</p>
<h3>Technical information</h3>
<p>Like any web server, ours briefly processes your IP address and browser details to deliver pages and to rate-limit abuse. Request logging is off by default; when an operator turns it on for troubleshooting, logs hold request times, paths and status codes, not the contents of your data, and are kept no longer than 30 days. We use no advertising or analytics cookies.</p>

<h2>2. Google user data</h2>
<p>Wren asks for Google access only when you choose a Google integration or Sign in with Google, and only for the scopes that feature needs:</p>
<ul>
<li><b>Basic profile + email</b> (<code>openid</code>, <code>email</code>, <code>profile</code>): to sign you in to your Wren account, and to show which Google account a connection uses.</li>
<li><b>Google Sheets</b> (<code>spreadsheets</code>): to read rows into your app's lists and add or update rows from your app's forms and actions.</li>
<li><b>Google Calendar</b> (<code>calendar.events</code>): to show upcoming events and add bookings your app's visitors make.</li>
<li><b>Gmail</b> (<code>gmail.send</code>): to send emails your app's actions send from your own address (form notifications, receipts, replies). Wren can send only; it can't read your inbox.</li>
<li><b>Google Drive</b> (<code>drive.file</code>): to work with files your Wren app created or that you pick. Wren can't see the rest of your Drive.</li>
<li><b>Google Analytics</b> (<code>analytics.readonly</code>): to list your GA4 properties so you can pick one, and to show your app's own numbers.</li>
<li><b>Google Cloud</b> (<code>cloud-platform</code>): only when you choose "Use my own Google login" for an app you build, to create a Google Cloud project for that app, add Firebase to it, and delete it again if you ask. Wren doesn't read or change your other projects.</li>
<li><b>Firebase</b> (<code>firebase</code>): to list your Firebase projects so you can pick one, create its web app if it has none, read that web app's public settings, and switch on email sign-in.</li>
</ul>
<p><b>Limited Use.</b> Wren's use and transfer to any other app of information received from Google APIs will adhere to the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the Limited Use requirements. In particular:</p>
<ul>
<li>we use Google user data only to provide and improve the features you see and turn on in Wren;</li>
<li>we don't transfer it to others, except as needed to provide those features, to comply with the law, or as part of a merger or sale with notice to you;</li>
<li>we don't use it for advertising, including retargeting or personalized ads;</li>
<li>we don't use it to train or improve generalized or non-personalized AI or machine-learning models;</li>
<li>no person at Wren reads it unless you ask us to (for example for support), it's needed for security or to investigate abuse, or the law requires it, and then only with the minimum access needed.</li>
</ul>

<h2>3. How we use information</h2>
<ul>
<li>To run the features you use: the studio, agent sharing, sign-in and the integrations you connect.</li>
<li>To keep the service secure: rate limits, abuse prevention, fixing errors.</li>
<li>To answer you when you contact us.</li>
</ul>
<p>We don't sell personal information, and we don't share it with advertisers or data brokers.</p>

<h2>4. Sharing</h2>
<p>We share information only:</p>
<ul>
<li>with the service you connect (for example Google), to carry out the requests your app makes;</li>
<li>with the hosting provider that runs our server, which stores encrypted data on our behalf and may not use it for anything else;</li>
<li>with the AI service you choose for Wren AI, only for the requests you make;</li>
<li>with a content delivery network (such as Cloudflare) if the operator puts one in front of published sites, to serve their public files;</li>
<li>when the law requires it, or to protect people's safety or the security of the service.</li>
</ul>

<h2>5. Retention + deletion</h2>
<ul>
<li>Connection tokens are kept until you disconnect the integration in Wren (Integrations → your connection → Disconnect). Disconnecting deletes the stored tokens from our server straight away.</li>
<li>You can also remove Wren's access at any time at <a href="https://myaccount.google.com/permissions">myaccount.google.com/permissions</a>. The stored tokens then stop working and are deleted the next time Wren tries to use them.</li>
<li>Connections nobody has used for 180 days are deleted automatically.</li>
<li>Projects live on your device. Delete a project from the Wren home screen, or clear your browser's site data, to remove it. If you're signed in, deleting a project also deletes its Wren Cloud copy.</li>
<li>Everything in your Wren account is kept while the account exists. <b>Delete my Wren account</b> (account menu on the Wren home screen) erases all of it straight away: your profile and sessions, every project (in Wren Cloud and on the device you delete from, with its versions, branches and files), your published sites, Wren Database data, analytics, push keys and plugins, your places in other people's shared projects, and every connected service (its tokens are revoked and deleted). Signing up again later starts empty.</li>
<li>Sign-in sessions end after 60 days without use, or when you sign out (Sign out on every device ends all of them).</li>
<li>You can also email {{contact}} and we'll delete everything for you within 30 days.</li>
</ul>

<h2>6. Security</h2>
<p>Traffic to our server uses HTTPS. Sign-in sessions are stored only as hashes, and each account can reach only its own projects and files. Stored tokens are encrypted with AES-256-GCM, with a key kept separately from the data and files readable only by the service. Secrets you add for your own API connections are encrypted on your device and never sent to us. No system is perfectly secure, but we work to protect your information and will tell affected users about a breach as the law requires.</p>

<h2>7. Apps you build with Wren</h2>
<p>If you publish an app made with Wren, you're responsible for your own visitors' data and for giving them your own privacy policy. This policy covers only the Wren service itself.</p>

<p><strong>Wren Analytics.</strong> If a builder switches on Wren Analytics for their app, the app sends page views, the events the builder chose to count and A/B test variants to Wren's server. It sets no cookies and keeps no IP address: the visitor's browser holds a random id, which we store only as a one-way hash salted per site; referrers keep only their host and the device becomes "phone", "tablet" or "desktop". Browsers that send Global Privacy Control or Do Not Track aren't counted. Only the builder's Wren account can see the numbers. Events are deleted after 400 days, or straight away with the builder's account.</p>
<h2>8. Children</h2>
<p>Wren isn't meant for children under 13 (or under 16 where local law requires a higher age), and we don't knowingly collect their information. If you think a child has given us information, contact us and we'll delete it.</p>

<h2>9. Your rights</h2>
<p>Depending on where you live, you may have the right to access, correct, export or delete your information, to object to or restrict how we use it, and to complain to your data protection authority. Email {{contact}} and we'll help, usually within 30 days.</p>

<h2>10. Changes</h2>
<p>If we change this policy, we'll update the date at the top and, for important changes, tell you in the studio before they take effect. We'll ask for your permission again before using Google user data in a new way.</p>

<h2>11. Contact</h2>
<p>${who} · {{contact}}</p>`);
}

export function termsHtml(info: LegalInfo): string {
  const who = esc(info.name);
  const site = esc(info.site);
  return shell("Terms of Service", info, productCopy`
<p>These terms cover your use of Wren at <a href="${site}">${site}</a>: the studio, the Wren Connect server and the integrations it offers (the "Service"), run by ${who} ("we", "us"). By using the Service you agree to them. If you use it for an organisation, you agree on its behalf.</p>

<h2>1. The Service</h2>
<p>Wren lets you design websites and apps visually, connect them to other services, and export real code. Some features run entirely on your device; others (agent sharing, one-click sign-in and integrations) go through our server.</p>

<h2>2. Your account + connections</h2>
<ul>
<li>Your Wren account (Sign in with Google) is optional and keeps your projects in Wren Cloud. Wren is free: no fees, tiers or paywalls. Deleting your account (account menu) permanently erases everything in it, including published sites and connected services, and can't be undone.</li>
<li>You sign in to connected services with their own accounts. Keep those accounts secure, and only connect accounts you're allowed to use.</li>
<li>You're responsible for what happens through your connections and agent links. Revoke a link or disconnect a service if you think it's been misused.</li>
<li>Your use of a connected service (Google, Microsoft, Notion and others) is also governed by that service's own terms and policies.</li>
</ul>

<h2>3. Your content</h2>
<p>You own the projects you create and the code you export. You give us only the permission needed to run the Service for you, for example relaying a project to the agents you authorize or passing your app's requests to a service you connected. We don't claim ownership of your content and don't use it for anything else. Our privacy practices are in the <a href="/privacy">Privacy Policy</a>.</p>

<h2>4. Acceptable use</h2>
<p>Don't use the Service to:</p>
<ul>
<li>break the law, or infringe anyone's rights, including intellectual property and privacy;</li>
<li>send spam or unsolicited email, phish, or impersonate others;</li>
<li>spread malware, or attack, overload or probe the Service or anyone else's systems;</li>
<li>get around rate limits, security measures or the limits of a connected service's API;</li>
<li>access data you aren't authorized to access, or collect other people's data without a legal basis;</li>
<li>build apps that mislead people about who is collecting their data, or that misuse Google or other provider data against those providers' policies.</li>
</ul>

<h2>5. Apps you publish</h2>
<p>You're responsible for the apps you build and publish with Wren: their content, how they treat their visitors' data, and giving those visitors your own terms and privacy policy where required.</p>

<h2>5a. Publishing, stores and plugins</h2>
<ul>
<li><b>Wren Hosting.</b> Sites you publish must follow section 4. We may take down a published site that breaks the law or these terms, or that puts visitors or the Service at risk, and will tell you where we reasonably can.</li>
<li><b>Selling.</b> If your app sells things, you are the seller: payments run through the payment service you connect under its own terms, and you handle your buyers' taxes, refunds and support.</li>
<li><b>Plugins.</b> Plugins in the directory are made by their publishers, who are responsible for them. Publishing one makes it public.</li>
<li><b>AI.</b> Wren AI and agents can make mistakes. Check what they create before you publish it.</li>
</ul>
<h2>6. Third-party services</h2>
<p>Integrations depend on other companies' services. They may change, limit or stop their APIs, and we're not responsible for their availability or their actions. Connecting a service is your choice and can be undone at any time.</p>

<h2>7. Changes + availability</h2>
<p>We're improving Wren all the time and may add, change or remove features. We try to keep the Service available but don't promise it will be uninterrupted or error-free. You can export your projects as code whenever you like.</p>

<h2>8. Ending use</h2>
<p>You can stop using Wren at any time; disconnect your integrations to delete their stored tokens. We may suspend or end access for anyone who breaks these terms or puts the Service or others at risk, and will tell you where we reasonably can.</p>

<h2>9. Disclaimers</h2>
<p>The Service is provided "as is" and "as available", without warranties of any kind, to the fullest extent the law allows, including warranties of merchantability, fitness for a particular purpose and non-infringement. Check exported code and published apps before relying on them.</p>

<h2>10. Limitation of liability</h2>
<p>To the fullest extent the law allows, we're not liable for indirect, incidental, special, consequential or punitive damages, or for lost profits, data or goodwill. Our total liability for any claim about the Service is limited to the greater of the amount you paid us for the Service in the 12 months before the claim, or USD 100. Nothing in these terms limits liability that can't be limited by law.</p>

<h2>11. Indemnity</h2>
<p>If someone makes a claim against us because of content you created, an app you published or your breach of these terms, you agree to cover our reasonable costs of that claim, where the law allows.</p>

<h2>12. Governing law</h2>
<p>These terms are governed by the laws of ${esc(info.country)}, and its courts have jurisdiction, unless the law where you live gives you the right to bring claims at home.</p>

<h2>13. Changes to these terms</h2>
<p>We may update these terms. We'll change the date at the top and, for important changes, tell you in the studio before they apply. Keeping on using the Service after that means you accept the new terms.</p>

<h2>14. Contact</h2>
<p>${who} · {{contact}}</p>`);
}
