package expo.modules.journalstatus

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioManager
import android.os.BatteryManager
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class JournalStatusModule : Module() {
  private var registeredContext: Context? = null
  private val receiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      sendEvent("onStatusChange", snapshot(context))
    }
  }

  override fun definition() = ModuleDefinition {
    Name("JournalStatus")
    Events("onStatusChange")

    Function("getStatus") {
      appContext.reactContext?.let { snapshot(it) }
    }

    OnStartObserving {
      val context = appContext.reactContext?.applicationContext ?: return@OnStartObserving
      val filter = IntentFilter(Intent.ACTION_BATTERY_CHANGED).apply {
        addAction(AudioManager.RINGER_MODE_CHANGED_ACTION)
      }
      ContextCompat.registerReceiver(context, receiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
      registeredContext = context
    }
    OnStopObserving { stopListening() }
    OnDestroy { stopListening() }
  }

  private fun stopListening() {
    registeredContext?.unregisterReceiver(receiver)
    registeredContext = null
  }

  private fun snapshot(context: Context): Map<String, Any?> {
    val audio = context.getSystemService(AudioManager::class.java)
    val battery = context.getSystemService(BatteryManager::class.java)
    val level = battery?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
    val mode = when (audio?.ringerMode) {
      AudioManager.RINGER_MODE_SILENT -> "mute"
      AudioManager.RINGER_MODE_VIBRATE -> "vibrate"
      AudioManager.RINGER_MODE_NORMAL -> "normal"
      else -> null
    }
    return mapOf("battery" to level?.takeIf { it in 0..100 }, "mode" to mode)
  }
}
