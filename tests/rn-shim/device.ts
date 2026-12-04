// Test-only fakes for expo-image-picker, expo-location, expo-haptics, expo-local-authentication, expo-notifications.
// window.__deny = true makes every permission prompt say no; every call lands in window.__device.
const w = window as any;
const log = (x: string) => { (w.__device ??= []).push(x); };
const perm = async (what: string) => { log(`ask:${what}`); return { granted: !w.__deny }; };
export const requestCameraPermissionsAsync = () => perm("camera");
export const requestMediaLibraryPermissionsAsync = () => perm("photos");
export const launchCameraAsync = async () => { log("camera"); return { canceled: false, assets: [{ uri: "file:///shim/photo-1.jpg", width: 10, height: 10 }] }; };
export const launchImageLibraryAsync = async () => { log("library"); return { canceled: true, assets: null }; };
export enum Accuracy { Lowest = 1, Low = 2, Balanced = 3, High = 4, Highest = 5, BestForNavigation = 6 }
export const requestForegroundPermissionsAsync = () => perm("location");
export const getCurrentPositionAsync = async () => { log("location"); return { coords: { latitude: 23.0225, longitude: 72.5714, accuracy: 8.4 } }; };
export enum ImpactFeedbackStyle { Light = "light", Medium = "medium", Heavy = "heavy", Rigid = "rigid", Soft = "soft" }
export enum NotificationFeedbackType { Success = "success", Warning = "warning", Error = "error" }
export const impactAsync = async (s: string) => log(`impact:${s}`);
export const notificationAsync = async (t: string) => log(`haptic:${t}`);
export const selectionAsync = async () => log("selection");
export const hasHardwareAsync = async () => true;
export const authenticateAsync = async (o: { promptMessage?: string }) => { log(`auth:${o.promptMessage}`); return { success: !w.__deny }; };
export enum SchedulableTriggerInputTypes { TIME_INTERVAL = "timeInterval", DATE = "date" }
export const setNotificationHandler = () => {};
export const requestPermissionsAsync = async () => { const r = await perm("notifications"); if (r.granted) localStorage.setItem("__shim_notif", "1"); return r; };
export const scheduleNotificationAsync = async (r: { content: { title: string; body?: string }; trigger: { seconds: number } | null }) => { log(`notify:${r.content.title}|${r.content.body}|${r.trigger?.seconds ?? 0}`); return "n1"; };
// v1.1k-3 push: window.__easProject decides Expo vs raw tokens; window.__tapPush(data) taps a notification.
export enum AndroidImportance { MIN = 1, LOW = 2, DEFAULT = 3, HIGH = 4, MAX = 5 }
export const setNotificationChannelAsync = async (id: string) => { log(`channel:${id}`); return null; };
export const getPermissionsAsync = async () => ({ granted: localStorage.getItem("__shim_notif") === "1" });
export const getExpoPushTokenAsync = async (o: { projectId: string }) => { log(`expoToken:${o.projectId}`); return { type: "expo", data: "ExponentPushToken[shim-1]" }; };
export const getDevicePushTokenAsync = async () => { log("deviceToken"); return { type: "ios", data: "abcdef0123456789abcdef0123456789" }; };
export const getLastNotificationResponseAsync = async () => (w.__lastTap ? { notification: { request: { content: { data: w.__lastTap } } } } : null);
export const addNotificationResponseReceivedListener = (cb: (r: unknown) => void) => { w.__tapPush = (data: unknown) => cb({ notification: { request: { content: { data } } } }); return { remove() {} }; };
