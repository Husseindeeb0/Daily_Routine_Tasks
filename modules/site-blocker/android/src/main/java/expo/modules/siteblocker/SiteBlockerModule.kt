package expo.modules.siteblocker

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.VpnService
import android.provider.Settings
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val VPN_PERMISSION_CODE = 7217

class SiteBlockerModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private var pendingPermission: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("SiteBlocker")

    /** Asks Android for VPN permission if it hasn't been given yet. Resolves true when allowed. */
    AsyncFunction("prepare") { promise: Promise ->
      val intent = VpnService.prepare(context)
      if (intent == null) {
        promise.resolve(true)
        return@AsyncFunction
      }
      if (pendingPermission != null) {
        promise.reject("ERR_IN_PROGRESS", "Already asking for permission", null)
        return@AsyncFunction
      }
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.resolve(false)
        return@AsyncFunction
      }
      pendingPermission = promise
      activity.startActivityForResult(intent, VPN_PERMISSION_CODE)
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != VPN_PERMISSION_CODE) return@OnActivityResult
      val promise = pendingPermission ?: return@OnActivityResult
      pendingPermission = null
      promise.resolve(payload.resultCode == Activity.RESULT_OK)
    }

    AsyncFunction("start") {
      BlockerStore.load(context)
      BlockerStore.setWanted(context, true)
      BlockerVpnService.start(context)
    }

    AsyncFunction("stop") {
      BlockerStore.setWanted(context, false)
      BlockerVpnService.stop(context)
    }

    Function("hasPermission") {
      VpnService.prepare(context) == null
    }

    Function("isRunning") {
      BlockerVpnService.running
    }

    Function("setConfig") { json: String ->
      BlockerStore.saveConfig(context, json)
    }

    Function("takeStats") {
      BlockerStore.takeStats(context)
    }

    Function("openVpnSettings") {
      val intent = Intent(Settings.ACTION_VPN_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }
  }
}
