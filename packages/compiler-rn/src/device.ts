import { deviceUse, permissionText, type Project } from "../../core/src/index.ts";

/**
 * v1.1k device features on phones (Expo): only the libraries an app's actions use, permission prompts in app.json.
 * Same functions the website's runtime/device has, so the shared actions code runs unchanged.
 */
export function rnDevice(p: Project): { source: string; deps: Record<string, string>; plugins: unknown[]; notes: string[] } | null {
  const u = deviceUse(p);
  const photo = u.camera || u.library;
  if (!photo && !u.location && !u.haptics && !u.biometric && !u.notifications && !u.share) return null;
  const deps: Record<string, string> = {}, plugins: unknown[] = [], notes: string[] = [];
  const imports: string[] = [], parts: string[] = [];
  if (photo) {
    deps["expo-image-picker"] = "~17.0.0";
    plugins.push(["expo-image-picker", { photosPermission: permissionText(p, "photos"), cameraPermission: permissionText(p, "camera") }]);
    imports.push(`import * as ImagePicker from "expo-image-picker";`);
    parts.push(`/** Take a photo (or pick one): resolves with the picture's address, "" if they cancel. */
export async function takePhoto(source: "camera" | "library" = "camera"): Promise<string> {
  const ask = source === "camera" ? ImagePicker.requestCameraPermissionsAsync : ImagePicker.requestMediaLibraryPermissionsAsync;
  const perm = await ask();
  if (!perm.granted) throw new Error(source === "camera" ? "Camera access is off. Turn it on in Settings." : "Photo access is off. Turn it on in Settings.");
  const opts = { mediaTypes: ["images"] as ImagePicker.MediaType[], quality: 0.82, allowsEditing: false };
  const r = source === "camera" ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  return r.canceled ? "" : r.assets[0]?.uri ?? "";
}`);
  }
  if (u.location) {
    deps["expo-location"] = "~19.0.0";
    plugins.push(["expo-location", { locationWhenInUsePermission: permissionText(p, "location") }]);
    imports.push(`import * as Location from "expo-location";`);
    parts.push(`export interface Place { lat: number; lng: number; accuracy: number }
/** Where the person is now (asked once, while using the app). */
export async function getLocation(): Promise<Place> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (!perm.granted) throw new Error("Location is off for this app. Turn it on in Settings.");
  const at = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  return { lat: at.coords.latitude, lng: at.coords.longitude, accuracy: Math.round(at.coords.accuracy ?? 0) };
}`);
  }
  if (u.haptics) {
    deps["expo-haptics"] = "~15.0.0";
    imports.push(`import * as Haptics from "expo-haptics";`);
    parts.push(`/** A tap people feel. */
export function haptic(style: string): void {
  const n = { success: Haptics.NotificationFeedbackType.Success, warning: Haptics.NotificationFeedbackType.Warning, error: Haptics.NotificationFeedbackType.Error }[style];
  if (n !== undefined) { void Haptics.notificationAsync(n); return; }
  if (style === "selection") { void Haptics.selectionAsync(); return; }
  void Haptics.impactAsync(style === "heavy" ? Haptics.ImpactFeedbackStyle.Heavy : style === "medium" ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
}`);
  }
  if (u.biometric) {
    deps["expo-local-authentication"] = "~17.0.0";
    plugins.push(["expo-local-authentication", { faceIDPermission: permissionText(p, "faceId") }]);
    imports.push(`import * as LocalAuthentication from "expo-local-authentication";`);
    parts.push(`/** Face ID / Touch ID / fingerprint, or the device passcode: true when it's really them. */
export async function biometric(reason: string): Promise<boolean> {
  if (!(await LocalAuthentication.hasHardwareAsync())) return false;
  const r = await LocalAuthentication.authenticateAsync({ promptMessage: reason || "Confirm it's you", cancelLabel: "Cancel" });
  return r.success;
}`);
  }
  if (u.notifications) {
    deps["expo-notifications"] = "~0.32.0";
    plugins.push("expo-notifications");
    imports.push(`import * as Notifications from "expo-notifications";`);
    parts.push(`// Show notifications even while the app is open.
Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) });
/** A notification on this device, now or after \`delay\` seconds (even if the app is closed by then). */
export async function sendNotification(title: string, body = "", delay = 0): Promise<void> {
  const perm = await Notifications.requestPermissionsAsync();
  if (!perm.granted) throw new Error("Notifications are off for this app. Turn them on in Settings.");
  await Notifications.scheduleNotificationAsync({ content: { title, body }, trigger: delay > 0 ? { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: Math.max(1, Math.round(delay)) } : null });
}`);
  }
  if (u.share) {
    imports.push(`import { Share } from "react-native";`);
    parts.push(`/** The share sheet. */
export async function share(o: { title?: string; text?: string; url?: string }): Promise<"shared" | "copied" | "cancelled"> {
  const message = [o.text, o.url].filter(Boolean).join(" ");
  const r = await Share.share({ message, ...(o.url ? { url: o.url } : {}), ...(o.title ? { title: o.title } : {}) });
  return r.action === Share.dismissedAction ? "cancelled" : "shared";
}`);
  }
  if (u.notifications) notes.push("Notifications: scheduled on the device (no push server needed)");
  if (u.biometric) notes.push("Face ID needs a development or store build to show your own prompt text (Expo Go uses its own)");
  return { source: `${imports.join("\n")}\n\n${parts.join("\n\n")}\n`, deps, plugins, notes };
}
