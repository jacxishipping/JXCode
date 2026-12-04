/**
 * Offline checks for generated SwiftUI (no Swift toolchain here): delimiters balance outside strings/comments,
 * every capitalized call is a known SwiftUI / Foundation type or one of ours, the app's own view functions exist,
 * and calls to our runtime structs pass labels in declaration order with every required label (Swift's
 * memberwise initializers are strict about both).
 */
export interface LintIssue { file: string; line: number; message: string }

const KNOWN = new Set(("Map Marker MKCoordinateRegion MKCoordinateSpan CLLocationCoordinate2D MapCameraPosition WindowGroup CTFontManagerRegisterFontsForURL Int64 AsyncImage Hashable EnvironmentValues Codable Equatable Identifiable Layout ViewModifier EnvironmentKey UIViewRepresentable VStack HStack ZStack LazyVGrid LazyHGrid GridItem Text Button Image Rectangle Capsule Circle RoundedRectangle Spacer Group ForEach Array ScrollView NavigationStack " +
  "EdgeInsets Color Toggle TextField SecureField Font Binding String Int Double CGFloat CGSize CGPoint CGRect Set Bool Alignment HorizontalAlignment VerticalAlignment URL URLRequest " +
  "StrokeStyle EmptyView ProgressView DisclosureGroup TabView Picker Label Link Divider ViewThatFits GeometryReader AnyView Optional Substring JSONDecoder JSONEncoder Date Animation " +
  "SecRandomCopyBytes ASWebAuthenticationSession ASWebAuthenticationPresentationContextProviding ASPresentationAnchor Dictionary Stepper NSObject SHA256 Data UIWindowScene Task URLError ISO8601DateFormatter Menu Slider AVPlayer TimelineView MainActor Swift NSRange UIImage UIFont UIApplication UIPasteboard JSValue JSContext DispatchQueue Bundle Scanner NSNull NSString UserDefaults URLSession HTTPURLResponse JSONSerialization WKWebView ProposedViewSize " +
  "Row JSON Look Ratio WText WFont WButton WImage WGrid Flow WWeb WFallback WScreen Measured WrenApp WrenFonts Theme Router RootView NotFoundScreen ScreenSize Ticker Counter WCarousel WAccordion WTabs WList WSocial WProgress WNavbar WMenu WLink WItem WPlan WQuote WQA WHero WFeatures WFeaturesTitle WPricing WTestimonials WFaq WCta WContactForm WFooter WIcon WCounter WList WAccordion WTabs WCarousel WTicker WStars WTable Grid GridRow TimelineView LazyHStack Canvas Path PhotosPicker PhotosPickerItem UTType DragGesture ImageRenderer WFile WFileUpload WSignature Ink UUID Label RazorpayPay RazorpayCheckout NSObject RazorpayPaymentCompletionProtocolWithData ToolbarItem TabView GeometryReader WDeviceHost WPushHost UIApplicationDelegate UIApplication UNAuthorizationOptions UNNotificationResponse UNNotificationSettings UIGraphicsImageRenderer LAContext UNMutableNotificationContent UNTimeIntervalNotificationTrigger UNNotificationRequest UNUserNotificationCenter UNNotification UNNotificationPresentationOptions UNUserNotificationCenterDelegate CLLocationManager CLLocationManagerDelegate CLLocation UIImagePickerController UIImagePickerControllerDelegate UINavigationControllerDelegate PHPickerConfiguration PHPickerViewController PHPickerViewControllerDelegate PHPickerResult UIActivityViewController UINotificationFeedbackGenerator UISelectionFeedbackGenerator UIImpactFeedbackGenerator UIViewController UIWindowScene CGRect CGSize FileManager NSError JSONSerialization Data").split(/\s+/));

export interface Sig { labels: string[]; required: Set<string>; trailing?: string }
/** Memberwise initializer signatures of the runtime's structs (var properties in order). */
export function signatures(runtime: Record<string, string>): Record<string, Sig> {
  const out: Record<string, Sig> = {};
  for (const src of Object.values(runtime)) {
    const re = /struct (\w+)(?:<[^>]*>)?\s*:\s*[^{\n]*\{\n([\s\S]*?)\n\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
      const body = m[2]!;
      const labels: string[] = [], required = new Set<string>();
      let trailing: string | undefined;
      for (const line of body.split("\n")) {
        if (/^\s{2}(func|var body|private|static|@Environment|@ObservationIgnored|init|\/\/|\/\*|enum|struct)/.test(line) || /^\s{3,}/.test(line)) continue;
        const vm = /^\s{2}(?:@ViewBuilder\s+)?var (\w+)(?:\s*:\s*([^=]+?))?(\s*=.*)?$/.exec(line);
        if (!vm) continue;
        if (line.includes("{ get") || /:\s*some View/.test(line)) continue;
        for (const part of line.replace(/^\s{2}(?:@ViewBuilder\s+)?var /, "").split(/,\s*(?=\w+\s*:)/)) {
          const pm = /^(\w+)\s*(?::\s*([^=]+?))?\s*(=.*)?$/.exec(part.trim());
          if (!pm) continue;
          labels.push(pm[1]!);
          const typ = (pm[2] ?? "").trim();
          if (!pm[3] && !typ.endsWith("?")) required.add(pm[1]!);
          if (/^\(\) -> /.test(typ) || /@ViewBuilder/.test(line)) trailing = pm[1];
        }
      }
      out[m[1]!] = { labels, required, ...(trailing ? { trailing } : {}) };
    }
    // one-line structs: struct WLink: Hashable { var label: String; var to: String }
    for (const m of src.matchAll(/struct (\w+)\s*:\s*[^{\n]*\{ (var [^}\n]*)\}/g)) {
      const labels: string[] = [], required = new Set<string>();
      for (const part of m[2]!.split(";")) { const pm = /var (\w+)\s*:\s*([^=]+?)\s*(=.*)?$/.exec(part.trim()); if (!pm || pm[1] === "body") continue; labels.push(pm[1]!); if (!pm[3] && !pm[2]!.trim().endsWith("?")) required.add(pm[1]!); }
      out[m[1]!] = { labels, required };
    }
  }
  return out;
}

export function lintSwift(files: Record<string, string>, sigs: Record<string, Sig>, viewFns = true): LintIssue[] {
  const issues: LintIssue[] = [];
  for (const [file, src] of Object.entries(files)) {
    if (!file.endsWith(".swift")) continue;
    // 1. strip strings + comments, keep line numbers
    let code = "", i = 0;
    while (i < src.length) {
      const c = src[i]!;
      if (c === "/" && src[i + 1] === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
      if (c === "/" && src[i + 1] === "*") { const e = src.indexOf("*/", i + 2); const chunk = src.slice(i, e < 0 ? src.length : e + 2); code += chunk.replace(/[^\n]/g, " "); i = e < 0 ? src.length : e + 2; continue; }
      if (c === '"') {
        if (src.startsWith('"""', i)) { const e = src.indexOf('"""', i + 3); code += '""'; i = e < 0 ? src.length : e + 3; continue; }
        let j = i + 1; let ok = false;
        while (j < src.length) { if (src[j] === "\\") { j += 2; continue; } if (src[j] === '"') { ok = true; break; } if (src[j] === "\n") break; j++; }
        if (!ok) issues.push({ file, line: src.slice(0, i).split("\n").length, message: "unterminated string" });
        const inner = src.slice(i + 1, j);
        if (/\\(?![\\"nrt0(u'])/.test(inner)) issues.push({ file, line: src.slice(0, i).split("\n").length, message: `bad escape in string: ${inner.slice(0, 40)}` });
        code += '""'; i = j + 1; continue;
      }
      code += c; i++;
    }
    // 2. delimiters
    const stack: { ch: string; line: number }[] = [];
    const pairs: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
    let line = 1;
    for (const ch of code) {
      if (ch === "\n") line++;
      else if (ch === "(" || ch === "[" || ch === "{") stack.push({ ch, line });
      else if (ch in pairs) { const top = stack.pop(); if (!top || top.ch !== pairs[ch]) { issues.push({ file, line, message: `unbalanced ${ch}` }); break; } }
    }
    if (stack.length) issues.push({ file, line: stack[stack.length - 1]!.line, message: `unclosed ${stack[stack.length - 1]!.ch}` });
    // 3. known capitalized calls / view functions defined
    const defined = new Set([...code.matchAll(/\b(?:struct|enum|class|func)\s+(\w+)/g)].map((m) => m[1]!));
    const allDefined = new Set([...Object.values(files).flatMap((s) => [...s.matchAll(/\b(?:struct|enum|class)\s+(\w+)/g)].map((m) => m[1]!)), ...defined]);
    for (const m of code.matchAll(/(?<![.\w@])(?<!:\s)(?<!some\s)(?<!struct\s)(?<!enum\s)(?<!class\s)(?<!->\s)([A-Z]\w*)\s*(?=[({])/g)) {
      const n = m[1]!;
      if (!KNOWN.has(n) && !allDefined.has(n) && !/Screen$|Body$|App$/.test(n)) issues.push({ file, line: code.slice(0, m.index).split("\n").length, message: `unknown type ${n}` });
    }
    if (viewFns) for (const m of code.matchAll(/\b(n\d+)\(/g)) if (!defined.has(m[1]!)) issues.push({ file, line: code.slice(0, m.index).split("\n").length, message: `missing view function ${m[1]}` });
    // 4. runtime struct calls: label order + required labels
    for (const m of src.matchAll(/(?<![.\w])(W\w+|Look|Flow|Row)\(/g)) {
      if (/^\s*(struct|enum)\b/.test(src.slice(src.lastIndexOf("\n", m.index) + 1, m.index))) continue;
      const sig = sigs[m[1]!];
      if (!sig) continue;
      const start = m.index! + m[0].length;
      let depth = 1, j = start, inStr = false;
      for (; j < src.length && depth; j++) {
        const ch = src[j]!;
        if (inStr) { if (ch === "\\") j++; else if (ch === '"') inStr = false; continue; }
        if (ch === '"') inStr = true; else if ("([{".includes(ch)) depth++; else if (")]}".includes(ch)) depth--;
      }
      const args = src.slice(start, j - 1);
      const labels: string[] = [];
      let d = 0, s = false, seg = "";
      const flush = () => { const lm = /^\s*(\w+)\s*:/.exec(seg); labels.push(lm ? lm[1]! : "_"); seg = ""; };
      for (let k = 0; k < args.length; k++) {
        const ch = args[k]!;
        if (s) { seg += ch; if (ch === "\\") { seg += args[++k] ?? ""; } else if (ch === '"') s = false; continue; }
        if (ch === '"') { s = true; seg += ch; continue; }
        if ("([{".includes(ch)) d++; if (")]}".includes(ch)) d--;
        if (ch === "," && d === 0) flush(); else seg += ch;
      }
      if (seg.trim()) flush();
      const ln = src.slice(0, m.index).split("\n").length;
      let last = -1;
      for (const l of labels) {
        if (l === "_") { issues.push({ file, line: ln, message: `${m[1]}: unlabeled argument` }); continue; }
        const at = sig.labels.indexOf(l);
        if (at < 0) issues.push({ file, line: ln, message: `${m[1]}: no parameter ${l}` });
        else if (at < last) issues.push({ file, line: ln, message: `${m[1]}: ${l} is out of order` });
        else last = at;
      }
      const after = src.slice(j, j + 3);
      for (const req of sig.required) if (!labels.includes(req) && !(req === sig.trailing && /^\s*\{/.test(after))) issues.push({ file, line: ln, message: `${m[1]}: missing ${req}` });
    }
  }
  return issues;
}
