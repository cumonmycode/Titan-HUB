package ru.titan.tv.update

import android.app.admin.DeviceAdminReceiver
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.util.Log

/** Итог установки обновления (AppUpdater). */
class UpdateReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION) return
        val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
        when (status) {
            // Приложение не владелец устройства — система просит подтвердить установку с пульта.
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                @Suppress("DEPRECATION")
                val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT) ?: return
                runCatching { context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                    .onFailure { Log.w(TAG, "Не открылось окно установки", it) }
            }
            PackageInstaller.STATUS_SUCCESS -> Log.i(TAG, "Обновление поставлено")
            else -> Log.w(TAG, "Обновление не поставлено: $status ${intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)}")
        }
    }

    companion object {
        private const val TAG = "Titan"
        const val ACTION = "ru.titan.tv.UPDATE_RESULT"
    }
}

/**
 * Владелец устройства — только ради тихой установки обновлений. Назначается один раз по adb:
 * `dpm set-device-owner ru.titan.tv/.update.UpdateAdmin` (на приставке не должно быть аккаунтов).
 */
class UpdateAdmin : DeviceAdminReceiver()
