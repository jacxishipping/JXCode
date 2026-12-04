import { deviceUse, type Project } from "../../core/src/index.ts";

/**
 * v1.1k device features on Android: wren/Device.kt with only what the actions use, plus the manifest permissions,
 * the photo FileProvider and the notification receiver they need.
 */
export function kotlinDevice(p: Project, pkg: string): { source: string; permissions: string[]; application: string; files: Record<string, string> } | null {
  const u = deviceUse(p);
  const photo = u.camera || u.library;
  if (!photo && !u.location && !u.haptics && !u.biometric && !u.notifications && !u.share) return null;
  const imports = new Set(["android.app.Activity", "android.content.Context", "android.os.Build", "androidx.activity.ComponentActivity", "androidx.activity.result.ActivityResultLauncher", "androidx.activity.result.contract.ActivityResultContract", "androidx.activity.result.contract.ActivityResultContracts"]);
  const permissions: string[] = [], members: string[] = [], extra: string[] = [], files: Record<string, string> = {};
  let application = "";
  if (photo) {
    ["android.graphics.Bitmap", "android.graphics.BitmapFactory", "android.net.Uri", "androidx.activity.result.PickVisualMediaRequest", "androidx.core.content.FileProvider", "java.io.File"].forEach((i) => imports.add(i));
    application += `
        <!-- Photos taken with the camera are written here first (Take photo step). -->
        <provider
            android:name="androidx.core.content.FileProvider"
            android:authorities="${pkg}.photos"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data android:name="android.support.FILE_PROVIDER_PATHS" android:resource="@xml/wren_photos" />
        </provider>`;
    files["app/src/main/res/xml/wren_photos.xml"] = `<?xml version="1.0" encoding="utf-8"?>\n<paths><cache-path name="photos" path="photos/" /></paths>\n`;
    members.push(`  override fun camera(activity: Activity, source: String, done: (String, String) -> Unit) {
    val dir = File(activity.cacheDir, "photos").apply { mkdirs() }
    if (source == "camera") {
      val shot = File(dir, "shot-\${System.currentTimeMillis()}.jpg")
      val uri = FileProvider.getUriForFile(activity, "\${activity.packageName}.photos", shot)
      launch(activity, ActivityResultContracts.TakePicture(), uri) { ok -> done("", if (ok) save(activity, uri, dir) else "") }
    } else {
      launch(activity, ActivityResultContracts.PickVisualMedia(), PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) { uri -> done("", if (uri != null) save(activity, uri, dir) else "") }
    }
  }
  /** A photo saved small (longest side 1600) as JPEG in the app's cache; returns its file:// address. */
  private fun save(context: Context, uri: Uri, dir: File): String = try {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= 1600) sample *= 2
    val img = context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample }) }
    if (img == null) "" else {
      val k = minOf(1f, 1600f / maxOf(img.width, img.height))
      val small = if (k < 1f) Bitmap.createScaledBitmap(img, (img.width * k).toInt(), (img.height * k).toInt(), true) else img
      val out = File(dir, "photo-\${System.currentTimeMillis()}.jpg")
      out.outputStream().use { small.compress(Bitmap.CompressFormat.JPEG, 82, it) }
      "file://\${out.absolutePath}"
    }
  } catch (e: Exception) { "" }`);
  }
  if (u.location) {
    ["android.content.pm.PackageManager", "android.location.Location", "android.location.LocationListener", "android.location.LocationManager", "android.os.Looper", "androidx.core.content.ContextCompat"].forEach((i) => imports.add(i));
    permissions.push("android.permission.ACCESS_COARSE_LOCATION", "android.permission.ACCESS_FINE_LOCATION");
    members.push(`  override fun location(activity: Activity, done: (String, String) -> Unit) {
    val fine = android.Manifest.permission.ACCESS_FINE_LOCATION
    val coarse = android.Manifest.permission.ACCESS_COARSE_LOCATION
    fun fix() {
      val lm = activity.getSystemService(Context.LOCATION_SERVICE) as LocationManager
      val provider = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER).firstOrNull { lm.isProviderEnabled(it) }
      if (provider == null) { done("Location is turned off on this phone. Turn it on in Settings.", ""); return }
      val send = { l: Location? -> if (l == null) done("Couldn't find your location. Try again outside or with Wi-Fi on.", "") else done("", "{\\"lat\\":\${l.latitude},\\"lng\\":\${l.longitude},\\"accuracy\\":\${l.accuracy.toInt()}}") }
      try {
        if (Build.VERSION.SDK_INT >= 30) lm.getCurrentLocation(provider, null, activity.mainExecutor) { send(it) }
        else @Suppress("DEPRECATION") lm.requestSingleUpdate(provider, LocationListener { send(it) }, Looper.getMainLooper())
      } catch (e: SecurityException) { done("Location is off for this app. Turn it on in Settings.", "") }
    }
    if (ContextCompat.checkSelfPermission(activity, coarse) == PackageManager.PERMISSION_GRANTED) { fix(); return }
    launch(activity, ActivityResultContracts.RequestMultiplePermissions(), arrayOf(fine, coarse)) { res ->
      if (res.values.any { it }) fix() else done("Location is off for this app. Turn it on in Settings.", "")
    }
  }`);
  }
  if (u.haptics) {
    ["android.os.VibrationEffect", "android.os.Vibrator", "android.os.VibratorManager"].forEach((i) => imports.add(i));
    permissions.push("android.permission.VIBRATE");
    members.push(`  override fun haptic(context: Context, style: String) {
    val v = if (Build.VERSION.SDK_INT >= 31) (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
      else @Suppress("DEPRECATION") (context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator)
    if (!v.hasVibrator()) return
    if (Build.VERSION.SDK_INT >= 29) {
      val e = when (style) { "heavy", "error" -> VibrationEffect.EFFECT_HEAVY_CLICK; "selection" -> VibrationEffect.EFFECT_TICK; "success", "warning" -> VibrationEffect.EFFECT_DOUBLE_CLICK; else -> VibrationEffect.EFFECT_CLICK }
      v.vibrate(VibrationEffect.createPredefined(e))
    } else v.vibrate(VibrationEffect.createOneShot(if (style == "heavy" || style == "error") 30L else 12L, VibrationEffect.DEFAULT_AMPLITUDE))
  }`);
  }
  if (u.biometric) {
    ["android.hardware.biometrics.BiometricManager", "android.hardware.biometrics.BiometricPrompt", "android.os.CancellationSignal"].forEach((i) => imports.add(i));
    permissions.push("android.permission.USE_BIOMETRIC");
    members.push(`  override fun biometric(activity: Activity, reason: String, done: (Boolean) -> Unit) {
    // Fingerprint / face, or the screen lock (Android 9+).
    if (Build.VERSION.SDK_INT < 28) { done(false); return }
    var once = false
    val finish = { ok: Boolean -> if (!once) { once = true; done(ok) } }
    val b = BiometricPrompt.Builder(activity).setTitle(reason.ifEmpty { "Confirm it's you" })
    when {
      Build.VERSION.SDK_INT >= 30 -> b.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL)
      Build.VERSION.SDK_INT == 29 -> @Suppress("DEPRECATION") b.setDeviceCredentialAllowed(true)
      else -> b.setNegativeButton("Cancel", activity.mainExecutor) { _, _ -> finish(false) }
    }
    b.build().authenticate(CancellationSignal(), activity.mainExecutor, object : BiometricPrompt.AuthenticationCallback() {
      override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult?) { finish(true) }
      override fun onAuthenticationError(errorCode: Int, errString: CharSequence?) { finish(false) }
    })
  }`);
  }
  if (u.notifications) {
    ["android.app.AlarmManager", "android.app.NotificationChannel", "android.app.NotificationManager", "android.app.PendingIntent", "android.content.BroadcastReceiver", "android.content.Intent", "android.content.pm.PackageManager", "androidx.core.content.ContextCompat"].forEach((i) => imports.add(i));
    permissions.push("android.permission.POST_NOTIFICATIONS");
    application += `
        <!-- Notifications scheduled by the Send notification step. -->
        <receiver android:name=".WrenNotifyReceiver" android:exported="false" />`;
    members.push(`  override fun notify(activity: Activity, title: String, body: String, delay: Double, done: (String) -> Unit) {
    fun schedule() {
      val ctx = activity.applicationContext
      val i = Intent(ctx, WrenNotifyReceiver::class.java).putExtra("title", title).putExtra("body", body)
      if (delay <= 0) { WrenNotifyReceiver.show(ctx, title, body); done(""); return }
      val pi = PendingIntent.getBroadcast(ctx, (System.currentTimeMillis() % Int.MAX_VALUE).toInt(), i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
      (ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager).set(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + (delay * 1000).toLong(), pi)
      done("")
    }
    if (Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(activity, android.Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) { schedule(); return }
    launch(activity, ActivityResultContracts.RequestPermission(), android.Manifest.permission.POST_NOTIFICATIONS) { ok -> if (ok) schedule() else done("Notifications are off for this app. Turn them on in Settings.") }
  }`);
    extra.push(`/** Shows a notification now, or when a scheduled one comes due. */
class WrenNotifyReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) { show(context, intent.getStringExtra("title").orEmpty(), intent.getStringExtra("body").orEmpty()) }
  companion object {
    fun show(context: Context, title: String, body: String) {
      val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      nm.createNotificationChannel(NotificationChannel("wren", "Notifications", NotificationManager.IMPORTANCE_DEFAULT))
      val open = context.packageManager.getLaunchIntentForPackage(context.packageName)?.let { PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE) }
      val n = android.app.Notification.Builder(context, "wren").setSmallIcon(context.applicationInfo.icon).setContentTitle(title).setContentText(body).setAutoCancel(true).apply { if (open != null) setContentIntent(open) }.build()
      try { nm.notify((System.currentTimeMillis() % Int.MAX_VALUE).toInt(), n) } catch (e: SecurityException) { /* notifications off */ }
    }
  }
}`);
  }
  if (u.share) {
    ["android.content.Intent", "org.json.JSONObject"].forEach((i) => imports.add(i));
    members.push(`  override fun share(activity: Activity, json: String, done: (String) -> Unit) {
    val o = try { JSONObject(json) } catch (e: Exception) { JSONObject() }
    val text = listOf(o.optString("text"), o.optString("url")).filter { it.isNotEmpty() }.joinToString(" ")
    if (text.isEmpty()) { done("cancelled"); return }
    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text).apply { o.optString("title").takeIf { it.isNotEmpty() }?.let { putExtra(Intent.EXTRA_SUBJECT, it) } }
    activity.startActivity(Intent.createChooser(send, o.optString("title").ifEmpty { null }))
    done("shared")
  }`);
  }
  const needsLaunch = photo || u.location || u.notifications;
  const source = `// Device features this app's actions use: ${[photo && "photos", u.location && "location", u.haptics && "haptics", u.biometric && "biometrics", u.notifications && "notifications", u.share && "share"].filter(Boolean).join(", ")}.
// Generated by Wren. Safe to edit after export.
package wren.runtime

${[...imports].sort().map((i) => `import ${i}`).join("\n")}

object WDevice : WDeviceHost {
  fun install() { WrenApp.device = this }
${needsLaunch ? `  private var seq = 0
  /** Permission prompts + pickers from wherever the step runs (no screen has to register them up front). */
  private fun <I, O> launch(activity: Activity, contract: ActivityResultContract<I, O>, input: I, done: (O) -> Unit) {
    val registry = (activity as ComponentActivity).activityResultRegistry
    var launcher: ActivityResultLauncher<I>? = null
    launcher = registry.register("wren-device-\${seq++}", contract) { out -> launcher?.unregister(); done(out) }
    launcher.launch(input)
  }
` : ""}${members.join("\n")}
}
${extra.length ? `\n${extra.join("\n\n")}\n` : ""}`;
  return { source, permissions, application, files };
}

/** v1.1k-3 push on Android: Push.kt (FCM token, POST_NOTIFICATIONS, foreground notifications, tapped pushes open their page). */
export function kotlinPush(pkg: string): string {
  return `package ${pkg}

import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.ComponentActivity
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/** Push notifications (FCM). The engine sends the token to the website's api/push, which sends through Firebase. */
object WPush : WPushHost {
  const val CHANNEL = "wren_push"
  private const val OFF = "Notifications are off for this app. Turn them on in Settings."
  private var seq = 0
  fun install() { WrenApp.push = this }

  override fun token(activity: Activity?, ask: Boolean, done: (String, String) -> Unit) {
    val ctx = activity ?: run { done("", ""); return }
    channel(ctx)
    val granted = Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(ctx, android.Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
    when {
      granted -> fetch(ctx, done)
      !ask -> done("", "")
      else -> {
        val registry = (ctx as ComponentActivity).activityResultRegistry
        var launcher: ActivityResultLauncher<String>? = null
        launcher = registry.register("wren-push-\${seq++}", ActivityResultContracts.RequestPermission()) { ok -> launcher?.unregister(); if (ok) fetch(ctx, done) else done(OFF, "") }
        launcher.launch(android.Manifest.permission.POST_NOTIFICATIONS)
      }
    }
  }

  private fun fetch(ctx: Context, done: (String, String) -> Unit) {
    if (FirebaseApp.getApps(ctx).isEmpty() && FirebaseApp.initializeApp(ctx) == null) { done("Push needs app/google-services.json: connect Firebase in Wren, then export again", ""); return }
    FirebaseMessaging.getInstance().token.addOnCompleteListener { t ->
      val token = if (t.isSuccessful) t.result else null
      if (token.isNullOrEmpty()) done("Couldn't sign up for notifications", "") else done("", Json.obj("kind" to "fcm", "token" to token).raw)
    }
  }

  fun channel(ctx: Context) {
    if (Build.VERSION.SDK_INT >= 26) ctx.getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel(CHANNEL, "Notifications", NotificationManager.IMPORTANCE_HIGH))
  }
}

/** FCM delivers here while the app is open (and when the token changes). Closed apps: Android shows it itself. */
class WrenPushService : FirebaseMessagingService() {
  override fun onNewToken(token: String) { WrenApp.get(applicationContext).pushRefresh() }
  override fun onMessageReceived(message: RemoteMessage) {
    val n = message.notification
    val title = n?.title ?: message.data["title"] ?: return
    WPush.channel(this)
    val open = Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    message.data["url"]?.let { open.putExtra("url", it) }
    val tap = PendingIntent.getActivity(this, title.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val note = NotificationCompat.Builder(this, WPush.CHANNEL).setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle(title).setContentText(n?.body ?: message.data["body"] ?: "").setAutoCancel(true).setContentIntent(tap).setPriority(NotificationCompat.PRIORITY_HIGH).build()
    if (Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(this, android.Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) NotificationManagerCompat.from(this).notify(title.hashCode(), note)
  }
}
`;
}
