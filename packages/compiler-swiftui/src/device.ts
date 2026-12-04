import { deviceUse, permissionText, type Project } from "../../core/src/index.ts";

/**
 * v1.1k device features on iPhone + iPad: App/Wren/Device.swift with only what the actions use (so App Review never
 * sees an API without its purpose string) + the Info.plist purpose strings.
 */
export function swiftDevice(p: Project): { source: string; plist: Record<string, string> } | null {
  const u = deviceUse(p);
  const photo = u.camera || u.library;
  if (!photo && !u.location && !u.haptics && !u.biometric && !u.notifications && !u.share) return null;
  const imports = new Set(["Foundation", "UIKit"]);
  const plist: Record<string, string> = {};
  const members: string[] = [], extra: string[] = [];
  if (photo) {
    imports.add("PhotosUI");
    if (u.camera) plist.NSCameraUsageDescription = permissionText(p, "camera");
    plist.NSPhotoLibraryUsageDescription = permissionText(p, "photos");
    members.push(`  func camera(_ source: String, _ done: @escaping (String, String) -> Void) { PhotoTaker.shared.take(source, done) }`);
    extra.push(`/** Camera (UIImagePickerController) or the photo library (PHPicker); photos saved small as JPEG files. */
final class PhotoTaker: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate, PHPickerViewControllerDelegate {
  static let shared = PhotoTaker()
  private var done: ((String, String) -> Void)?
  func take(_ source: String, _ done: @escaping (String, String) -> Void) {
    guard let top = WDevice.top() else { done("Couldn't open the camera", ""); return }
    self.done = done
    if source == "camera" && UIImagePickerController.isSourceTypeAvailable(.camera) {
      let picker = UIImagePickerController()
      picker.sourceType = .camera
      picker.delegate = self
      top.present(picker, animated: true)
    } else {
      var config = PHPickerConfiguration()
      config.filter = .images
      config.selectionLimit = 1
      let picker = PHPickerViewController(configuration: config)
      picker.delegate = self
      top.present(picker, animated: true)
    }
  }
  func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
    picker.dismiss(animated: true)
    finish((info[.originalImage] as? UIImage).map(WDevice.save) ?? "")
  }
  func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { picker.dismiss(animated: true); finish("") }
  func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    picker.dismiss(animated: true)
    guard let item = results.first?.itemProvider, item.canLoadObject(ofClass: UIImage.self) else { finish(""); return }
    item.loadObject(ofClass: UIImage.self) { obj, _ in DispatchQueue.main.async { self.finish((obj as? UIImage).map(WDevice.save) ?? "") } }
  }
  private func finish(_ url: String) { let d = done; done = nil; d?("", url) }
}`);
  }
  if (u.location) {
    imports.add("CoreLocation");
    plist.NSLocationWhenInUseUsageDescription = permissionText(p, "location");
    members.push(`  func location(_ done: @escaping (String, String) -> Void) { LocationFix.shared.get(done) }`);
    extra.push(`/** One location fix while the app is in use. */
final class LocationFix: NSObject, CLLocationManagerDelegate {
  static let shared = LocationFix()
  private let manager = CLLocationManager()
  private var waiting: [(String, String) -> Void] = []
  override init() {
    super.init()
    manager.delegate = self
    manager.desiredAccuracy = kCLLocationAccuracyBest
  }
  func get(_ done: @escaping (String, String) -> Void) {
    waiting.append(done)
    switch manager.authorizationStatus {
    case .notDetermined: manager.requestWhenInUseAuthorization()
    case .denied, .restricted: finish("Location is off for this app. Turn it on in Settings.", "")
    default: manager.requestLocation()
    }
  }
  func locationManagerDidChangeAuthorization(_ m: CLLocationManager) {
    guard !waiting.isEmpty else { return }
    switch m.authorizationStatus {
    case .authorizedWhenInUse, .authorizedAlways: m.requestLocation()
    case .denied, .restricted: finish("Location is off for this app. Turn it on in Settings.", "")
    default: break
    }
  }
  func locationManager(_ m: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    guard let c = locations.last else { return }
    finish("", "{\\"lat\\":\\(c.coordinate.latitude),\\"lng\\":\\(c.coordinate.longitude),\\"accuracy\\":\\(Int(c.horizontalAccuracy))}")
  }
  func locationManager(_ m: CLLocationManager, didFailWithError error: Error) { finish("Couldn't find your location. Try again outside or with Wi-Fi on.", "") }
  private func finish(_ e: String, _ j: String) { let w = waiting; waiting = []; w.forEach { $0(e, j) } }
}`);
  }
  if (u.haptics) members.push(`  func haptic(_ style: String) {
    switch style {
    case "success": UINotificationFeedbackGenerator().notificationOccurred(.success)
    case "warning": UINotificationFeedbackGenerator().notificationOccurred(.warning)
    case "error": UINotificationFeedbackGenerator().notificationOccurred(.error)
    case "selection": UISelectionFeedbackGenerator().selectionChanged()
    default: UIImpactFeedbackGenerator(style: style == "heavy" ? .heavy : style == "medium" ? .medium : .light).impactOccurred()
    }
  }`);
  if (u.biometric) {
    imports.add("LocalAuthentication");
    plist.NSFaceIDUsageDescription = permissionText(p, "faceId");
    members.push(`  func biometric(_ reason: String, _ done: @escaping (Bool) -> Void) {
    // Face ID / Touch ID, falling back to the passcode.
    let ctx = LAContext()
    var err: NSError?
    guard ctx.canEvaluatePolicy(.deviceOwnerAuthentication, error: &err) else { done(false); return }
    ctx.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) { ok, _ in DispatchQueue.main.async { done(ok) } }
  }`);
  }
  if (u.notifications) {
    imports.add("UserNotifications");
    members.push(`  func notify(_ title: String, _ body: String, _ delay: Double, _ done: @escaping (String) -> Void) {
    let center = UNUserNotificationCenter.current()
    if center.delegate == nil { center.delegate = ShowWhileOpen.shared }
    center.requestAuthorization(options: [.alert, .sound]) { ok, _ in
      guard ok else { DispatchQueue.main.async { done("Notifications are off for this app. Turn them on in Settings.") }; return }
      let content = UNMutableNotificationContent()
      content.title = title
      content.body = body
      content.sound = .default
      let trigger = delay > 0 ? UNTimeIntervalNotificationTrigger(timeInterval: max(1, delay), repeats: false) : nil
      center.add(UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: trigger)) { e in DispatchQueue.main.async { done(e == nil ? "" : "Couldn't schedule that notification") } }
    }
  }`);
    extra.push(`/** Notifications show as banners even while the app is open. */
final class ShowWhileOpen: NSObject, UNUserNotificationCenterDelegate {
  static let shared = ShowWhileOpen()
  func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
    completionHandler([.banner, .sound])
  }
}`);
  }
  if (u.share) members.push(`  func share(_ json: String, _ done: @escaping (String) -> Void) {
    let o = ((try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? [String: String]) ?? [:]
    var items: [Any] = []
    if let t = o["text"], !t.isEmpty { items.append(t) }
    if let s = o["url"], let url = URL(string: s) { items.append(url) }
    guard let top = WDevice.top(), !items.isEmpty else { done("cancelled"); return }
    let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
    // iPad shows it as a popover from the middle of the screen.
    sheet.popoverPresentationController?.sourceView = top.view
    sheet.popoverPresentationController?.sourceRect = CGRect(x: top.view.bounds.midX, y: top.view.bounds.midY, width: 0, height: 0)
    sheet.completionWithItemsHandler = { _, ok, _, _ in done(ok ? "shared" : "cancelled") }
    top.present(sheet, animated: true)
  }`);
  const source = `// Device features this app's actions use: ${[photo && "photos", u.location && "location", u.haptics && "haptics", u.biometric && "Face ID", u.notifications && "notifications", u.share && "share"].filter(Boolean).join(", ")}.
// Generated by Wren. Safe to edit after export.
${[...imports].sort().map((i) => `import ${i}`).join("\n")}

struct WDevice: WDeviceHost {
  static func install() { WrenApp.device = WDevice() }
  /** The screen on top, to show pickers + sheets from. */
  static func top() -> UIViewController? {
    let windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap { $0.windows }
    var vc = (windows.first { $0.isKeyWindow } ?? windows.first)?.rootViewController
    while let next = vc?.presentedViewController { vc = next }
    return vc
  }
  /** A photo saved as a JPEG (longest side 1600) in the app's caches; returns its file:// address. */
  static func save(_ img: UIImage) -> String {
    let k = min(1, 1600 / max(img.size.width, img.size.height))
    let size = CGSize(width: img.size.width * k, height: img.size.height * k)
    let small = UIGraphicsImageRenderer(size: size).image { _ in img.draw(in: CGRect(origin: .zero, size: size)) }
    let url = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("photo-\\(UUID().uuidString).jpg")
    guard let data = small.jpegData(compressionQuality: 0.82), (try? data.write(to: url)) != nil else { return "" }
    return url.absoluteString
  }
${members.join("\n")}
}
${extra.length ? `\n${extra.join("\n\n")}\n` : ""}`;
  return { source, plist };
}

/** v1.1k-3 push on iPhone + iPad: App/Wren/Push.swift (APNs token, foreground banners, tapped pushes open their page). */
export const SWIFT_PUSH = `import UIKit
import UserNotifications

/** Push notifications (APNs). The engine sends the token to the website's api/push, which sends with your Apple push key. */
final class WPush: NSObject, WPushHost, UNUserNotificationCenterDelegate {
  static let shared = WPush()
  static func install() { WrenApp.push = shared; UNUserNotificationCenter.current().delegate = shared }
  private var waiting: [(String, String) -> Void] = []
  private let off = "Notifications are off for this app. Turn them on in Settings."

  func token(ask: Bool, _ done: @escaping (String, String) -> Void) {
    let center = UNUserNotificationCenter.current()
    center.getNotificationSettings { s in
      DispatchQueue.main.async {
        switch s.authorizationStatus {
        case .authorized, .provisional, .ephemeral: self.register(done)
        case .denied: done(ask ? self.off : "", "")
        default:
          guard ask else { done("", ""); return }
          center.requestAuthorization(options: [.alert, .sound, .badge]) { ok, _ in DispatchQueue.main.async { if ok { self.register(done) } else { done(self.off, "") } } }
        }
      }
    }
  }
  private func register(_ done: @escaping (String, String) -> Void) {
    waiting.append(done)
    UIApplication.shared.registerForRemoteNotifications()
  }
  func got(_ token: Data) {
    let hex = token.map { String(format: "%02x", $0) }.joined()
    #if DEBUG
    let json = "{\\"kind\\":\\"apns\\",\\"token\\":\\"\\(hex)\\",\\"sandbox\\":true}"
    #else
    let json = "{\\"kind\\":\\"apns\\",\\"token\\":\\"\\(hex)\\"}"
    #endif
    let w = waiting; waiting = []
    w.forEach { $0("", json) }
  }
  func failed(_ e: Error) {
    let w = waiting; waiting = []
    w.forEach { $0("Couldn't sign up for notifications: \\(e.localizedDescription)", "") }
  }
  // Pushes show as banners even while the app is open.
  func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
    completionHandler([.banner, .list, .sound])
  }
  // Tapped: open the page it links to.
  func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler completionHandler: @escaping () -> Void) {
    if let url = response.notification.request.content.userInfo["url"] as? String { DispatchQueue.main.async { WrenApp.shared.pushOpened(url) } }
    completionHandler()
  }
}

/** APNs hands the token to the app delegate. */
final class WrenAppDelegate: NSObject, UIApplicationDelegate {
  func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool { WPush.install(); return true }
  func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) { WPush.shared.got(deviceToken) }
  func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) { WPush.shared.failed(error) }
}
`;
