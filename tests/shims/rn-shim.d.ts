// Minimal React Native + Expo typings: type-check generated phone apps offline (props are checked, styles stay loose).
declare const __DEV__: boolean;
declare function setTimeout(fn: () => void, ms?: number): number;
declare function clearTimeout(h: number | undefined): void;
declare function setInterval(fn: () => void, ms?: number): number;
declare function clearInterval(h: number | undefined): void;
declare function queueMicrotask(fn: () => void): void;
declare const console: { log(...a: unknown[]): void; info(...a: unknown[]): void; warn(...a: unknown[]): void; error(...a: unknown[]): void };
interface Response { ok: boolean; status: number; statusText: string; text(): Promise<string>; json(): Promise<unknown> }
declare const Response: { new (body?: string | null, init?: { status?: number }): Response };
declare function fetch(url: string, init?: { method?: string; headers?: Record<string, string>; body?: string | FormData }): Promise<Response>;
interface Blob { readonly size?: number }
declare class FormData { append(name: string, value: string | Blob): void }
declare const process: { env: Record<string, string | undefined> };

declare module "react-native" {
  import type { ReactNode } from "react";
  export type StyleValue = { [k: string]: any };
  export type ViewStyle = StyleValue; export type TextStyle = StyleValue; export type ImageStyle = StyleValue;
  export type StyleProp<T> = T | false | null | undefined | readonly StyleProp<T>[];
  export interface LayoutChangeEvent { nativeEvent: { layout: { x: number; y: number; width: number; height: number } } }
  interface A11y { accessibilityViewIsModal?: boolean; accessibilityLabel?: string; accessibilityRole?: string; accessibilityState?: Record<string, boolean | undefined>; accessible?: boolean; accessibilityElementsHidden?: boolean; importantForAccessibility?: "auto" | "yes" | "no" | "no-hide-descendants"; testID?: string }
  interface ViewProps extends A11y { style?: StyleProp<ViewStyle>; children?: ReactNode; pointerEvents?: "auto" | "none" | "box-none" | "box-only"; onLayout?: (e: LayoutChangeEvent) => void; ref?: any; hitSlop?: number }
  export class View { constructor(props: ViewProps); props: ViewProps; measureLayout(rel: View, ok: (x: number, y: number, w: number, h: number) => void, fail?: () => void): void }
  export class ScrollView { constructor(props: ViewProps & { scrollEventThrottle?: number; onScroll?: (e: { nativeEvent: { contentOffset: { x: number; y: number }; layoutMeasurement: { width: number; height: number } } }) => void; horizontal?: boolean; contentContainerStyle?: StyleProp<ViewStyle>; keyboardShouldPersistTaps?: "always" | "never" | "handled"; showsHorizontalScrollIndicator?: boolean; pagingEnabled?: boolean; snapToInterval?: number; decelerationRate?: "fast" | "normal" | number; contentOffset?: { x: number; y: number } }); props: unknown; scrollTo(o: { x?: number; y?: number; animated?: boolean }): void }
  export function Text(props: A11y & { style?: StyleProp<TextStyle>; children?: ReactNode; numberOfLines?: number; selectable?: boolean; onPress?: () => void }): any;
  export function Pressable(props: ViewProps & { onPress?: () => void; disabled?: boolean; style?: StyleProp<ViewStyle> | ((s: { pressed: boolean }) => StyleProp<ViewStyle>) }): any;
  export function TextInput(props: A11y & { value?: string; onChangeText?: (v: string) => void; placeholder?: string; placeholderTextColor?: string; multiline?: boolean; keyboardType?: "default" | "email-address" | "numeric" | "phone-pad" | "url" | "number-pad" | "decimal-pad"; secureTextEntry?: boolean; autoCapitalize?: "none" | "sentences" | "words" | "characters"; onFocus?: () => void; onBlur?: () => void; style?: StyleProp<TextStyle> }): any;
  export function Switch(props: A11y & { value?: boolean; onValueChange?: (v: boolean) => void; trackColor?: { true?: string; false?: string } }): any;
  export function ImageBackground(props: ViewProps & { source: number | { uri: string }; resizeMode?: "cover" | "contain" | "stretch" | "repeat" | "center" }): any;
  export interface GestureResponderEvent { nativeEvent: { locationX: number; locationY: number } }
  export const PanResponder: { create(cfg: { onStartShouldSetPanResponder?: () => boolean; onMoveShouldSetPanResponder?: () => boolean; onPanResponderGrant?: (e: GestureResponderEvent) => void; onPanResponderMove?: (e: GestureResponderEvent) => void; onPanResponderRelease?: () => void }): { panHandlers: {} } };
  export function Modal(props: { visible?: boolean; transparent?: boolean; animationType?: "none" | "slide" | "fade"; onRequestClose?: () => void; children?: ReactNode }): any;
  export const StyleSheet: { create<T extends Record<string, StyleValue>>(s: T): T; flatten(s: StyleProp<StyleValue>): StyleValue; hairlineWidth: number; absoluteFill: StyleValue };
  export function useWindowDimensions(): { width: number; height: number; scale: number; fontScale: number };
  export const Platform: { OS: "ios" | "android" | "web"; select<T>(o: { ios?: T; android?: T; default?: T }): T };
  export const Linking: { openURL(url: string): Promise<void>; getInitialURL(): Promise<string | null>; addEventListener(ev: "url", f: (e: { url: string }) => void): { remove(): void } };
  export const ActivityIndicator: (props: { style?: StyleProp<ViewStyle>; size?: "small" | "large"; color?: string }) => JSX.Element;
  export const Alert: { alert(title: string, msg?: string): void };
  export const AppState: { currentState: string; addEventListener(ev: "change", f: (s: string) => void): { remove(): void } };
  export const Share: { share(c: { message?: string; url?: string; title?: string }): Promise<{ action: string }>; sharedAction: string; dismissedAction: string };
  export const Easing: { linear: (t: number) => number; cubic: (t: number) => number; out(f: (t: number) => number): (t: number) => number };
  export const AccessibilityInfo: { isReduceMotionEnabled(): Promise<boolean> };
  export namespace Animated {
    class Value { constructor(v: number); setValue(v: number): void; interpolate(o: { inputRange: number[]; outputRange: number[] }): Value }
    function timing(v: Value, o: { toValue: number; duration: number; delay?: number; easing?: (t: number) => number; useNativeDriver: boolean }): { start(): void; stop(): void };
    function loop(a: { start(): void; stop(): void }): { start(): void; stop(): void };
    function View(props: ViewProps & { style?: any }): any;
  }
}
declare module "expo-image" {
  export function Image(props: { source: number | { uri: string }; contentFit?: "cover" | "contain" | "fill" | "none" | "scale-down"; accessibilityLabel?: string; accessible?: boolean; transition?: number; style?: any }): any;
}
declare module "expo-router" {
  import type { ReactNode } from "react";
  export const router: { push(href: string): void; back(): void; replace(href: string): void };
  export function Stack(props: { screenOptions?: Record<string, unknown>; children?: ReactNode }): any;
  export namespace Stack { function Screen(props: { name?: string; options?: Record<string, unknown> }): any }
  export function usePathname(): string;
  export function useLocalSearchParams<T extends Record<string, string>>(): Partial<T>;
  export function Link(props: { href: string; children?: ReactNode }): any;
}
declare module "react-native-safe-area-context" {
  import type { ReactNode } from "react";
  export function SafeAreaView(props: { edges?: ("top" | "bottom" | "left" | "right")[]; style?: any; children?: ReactNode }): any;
  export function useSafeAreaInsets(): { top: number; bottom: number; left: number; right: number };
}
declare module "react-native-svg" {
  export function SvgXml(props: { xml: string; width?: number | string; height?: number | string }): any;
  export default function Svg(props: { ref?: any; width?: number | string; height?: number | string; children?: any }): any;
  export function Path(props: { d: string; fill?: string; stroke?: string; strokeWidth?: number; strokeLinecap?: "round" | "butt" | "square"; strokeLinejoin?: "round" | "miter" | "bevel" }): any;
}
declare module "expo-document-picker" {
  export interface DocumentPickerAsset { uri: string; name: string; mimeType?: string; size?: number }
  export function getDocumentAsync(o?: { type?: string | string[]; multiple?: boolean; copyToCacheDirectory?: boolean }): Promise<{ canceled: true; assets: null } | { canceled: false; assets: DocumentPickerAsset[] }>;
}
declare module "expo-font" { export function useFonts(map: Record<string, number>): [boolean, Error | null] }
declare module "expo-status-bar" { export function StatusBar(props: { style?: "auto" | "light" | "dark" }): any }
declare module "expo-video" {
  export interface VideoPlayer { loop: boolean; muted: boolean; play(): void; pause(): void }
  export function useVideoPlayer(src: string | number, setup?: (p: VideoPlayer) => void): VideoPlayer;
  export function VideoView(props: { player: VideoPlayer; style?: any; nativeControls?: boolean; allowsFullscreen?: boolean; contentFit?: "contain" | "cover" | "fill" }): any;
}
declare module "expo-audio" {
  export interface AudioPlayer { play(): void; pause(): void }
  export function useAudioPlayer(src: string | number): AudioPlayer;
  export function useAudioPlayerStatus(p: AudioPlayer): { playing: boolean; currentTime: number; duration: number };
}
declare module "react-native-webview" { export function WebView(props: { source: { uri: string } | { html: string }; originWhitelist?: string[]; allowsInlineMediaPlayback?: boolean; mediaPlaybackRequiresUserAction?: boolean; scrollEnabled?: boolean; onMessage?: (e: { nativeEvent: { data: string } }) => void; style?: any }): any }
declare module "lottie-react-native" { export default function LottieView(props: { source: { uri: string } | number; loop?: boolean; autoPlay?: boolean; speed?: number; style?: any }): any }
declare module "expo-clipboard" { export function setStringAsync(s: string): Promise<boolean> }
declare module "@react-native-async-storage/async-storage" {
  const AsyncStorage: { getItem(k: string): Promise<string | null>; setItem(k: string, v: string): Promise<void>; multiGet(k: string[]): Promise<[string, string | null][]>; removeItem(k: string): Promise<void> };
  export default AsyncStorage;
}
declare module "@expo-google-fonts/*";
declare module "expo-web-browser" {
  export function openAuthSessionAsync(url: string, redirect?: string): Promise<{ type: "success"; url: string } | { type: "cancel" | "dismiss" | "locked" }>;
  export function openBrowserAsync(url: string): Promise<{ type: string }>;
}
declare module "expo-crypto" {
  export enum CryptoDigestAlgorithm { SHA256 = "SHA-256" }
  export function digestStringAsync(alg: CryptoDigestAlgorithm, data: string): Promise<string>;
  export function getRandomBytes(n: number): Uint8Array;
}

declare module "react-native-url-polyfill/auto" {}
declare module "firebase/app" {
  export function getApps(): FirebaseApp[];
  export function getApp(name?: string): FirebaseApp;
}
declare module "firebase/auth" {
  export interface Persistence { readonly type: string }
  export function initializeAuth(app: import("firebase/app").FirebaseApp, deps?: { persistence?: Persistence }): Auth;
  export function getReactNativePersistence(storage: unknown): Persistence;
  export interface OAuthCredential { readonly providerId: string }
  export function signInWithCredential(auth: Auth, credential: OAuthCredential): Promise<UserCredential>;
}

declare module "react-native-razorpay" {
  const RazorpayCheckout: { open(options: Record<string, unknown>): Promise<Record<string, string>> };
  export default RazorpayCheckout;
}

declare module "expo-image-picker" {
  export type MediaType = "images" | "videos" | "livePhotos";
  export function requestCameraPermissionsAsync(): Promise<{ granted: boolean }>;
  export function requestMediaLibraryPermissionsAsync(): Promise<{ granted: boolean }>;
  type Opts = { mediaTypes?: MediaType[]; quality?: number; allowsEditing?: boolean };
  type Result = { canceled: true; assets: null } | { canceled: false; assets: { uri: string; width: number; height: number }[] };
  export function launchCameraAsync(o?: Opts): Promise<Result>;
  export function launchImageLibraryAsync(o?: Opts): Promise<Result>;
}
declare module "expo-location" {
  export enum Accuracy { Lowest = 1, Low = 2, Balanced = 3, High = 4, Highest = 5, BestForNavigation = 6 }
  export function requestForegroundPermissionsAsync(): Promise<{ granted: boolean }>;
  export function getCurrentPositionAsync(o?: { accuracy?: Accuracy }): Promise<{ coords: { latitude: number; longitude: number; accuracy: number | null } }>;
}
declare module "expo-haptics" {
  export enum ImpactFeedbackStyle { Light = "light", Medium = "medium", Heavy = "heavy", Rigid = "rigid", Soft = "soft" }
  export enum NotificationFeedbackType { Success = "success", Warning = "warning", Error = "error" }
  export function impactAsync(s?: ImpactFeedbackStyle): Promise<void>;
  export function notificationAsync(t?: NotificationFeedbackType): Promise<void>;
  export function selectionAsync(): Promise<void>;
}
declare module "expo-local-authentication" {
  export function hasHardwareAsync(): Promise<boolean>;
  export function authenticateAsync(o?: { promptMessage?: string; cancelLabel?: string }): Promise<{ success: boolean }>;
}
declare module "expo-notifications" {
  export enum AndroidImportance { MIN = 1, LOW = 2, DEFAULT = 3, HIGH = 4, MAX = 5 }
  export function setNotificationChannelAsync(id: string, o: { name: string; importance: AndroidImportance }): Promise<unknown>;
  export function getPermissionsAsync(): Promise<{ granted: boolean }>;
  export function getExpoPushTokenAsync(o: { projectId: string }): Promise<{ type: string; data: string }>;
  export function getDevicePushTokenAsync(): Promise<{ type: string; data: unknown }>;
  export interface NotificationResponse { notification: { request: { content: { data: Record<string, unknown> } } } }
  export function getLastNotificationResponseAsync(): Promise<NotificationResponse | null>;
  export function addNotificationResponseReceivedListener(cb: (r: NotificationResponse) => void): { remove(): void };
  export enum SchedulableTriggerInputTypes { TIME_INTERVAL = "timeInterval", DATE = "date" }
  export function setNotificationHandler(h: { handleNotification: () => Promise<{ shouldShowBanner: boolean; shouldShowList: boolean; shouldPlaySound: boolean; shouldSetBadge: boolean }> }): void;
  export function requestPermissionsAsync(): Promise<{ granted: boolean }>;
  export function scheduleNotificationAsync(r: { content: { title: string; body?: string }; trigger: { type: SchedulableTriggerInputTypes; seconds: number } | null }): Promise<string>;
}

declare module "expo-constants" {
  const Constants: { expoConfig: { name: string; extra?: Record<string, unknown> } | null; easConfig?: { projectId?: string } };
  export default Constants;
}
