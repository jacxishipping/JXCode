// Test-only expo-constants: window.__easProject is the EAS project id (unset = no Expo push token).
const w = window as any;
const Constants = { get expoConfig() { return { name: "App", extra: w.__easProject ? { eas: { projectId: w.__easProject } } : {} }; }, easConfig: undefined as undefined | { projectId?: string } };
export default Constants;
