package ru.titan.tv.ui.sheets

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.text.font.FontWeight
import kotlinx.coroutines.delay
import ru.titan.tv.hub.CloudCode
import ru.titan.tv.ui.LocalStage
import ru.titan.tv.ui.theme.Type

private val Lilac = Color(0xFFC4B5FD)
private val TileTop = Color(0xFF3A2A55)
private val TileBottom = Color(0xFF1A1228)
private const val DIM_ALPHA = 0.35f
private const val TICK_MS = 1_000L

/**
 * «Привяжите экран к клубу» (board «Pairing»): the 4-digit code and its QR for MafHUB, a countdown,
 * and what is going on — waiting for the staff member, «Код истёк», no connection.
 */
@Composable
fun PairingCard(code: CloudCode?, modifier: Modifier = Modifier) {
    val s = LocalStage.current
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) {
        while (true) {
            delay(TICK_MS)
            now = System.currentTimeMillis()
        }
    }
    val expired = code?.state == CloudCode.State.EXPIRED
    val dim by animateFloatAsState(if (expired) DIM_ALPHA else 1f, tween(180), label = "dim")
    val shape = RoundedCornerShape(s.dp(28))
    Row(
        modifier
            .background(Brush.linearGradient(listOf(Color(0x9E3C266E), Color(0xE6100A1E))), shape)
            .border(s.dp(1), Color(0x1FFFFFFF), shape)
            .padding(horizontal = s.dp(36), vertical = s.dp(28)),
        horizontalArrangement = Arrangement.spacedBy(s.dp(40)),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            BasicText("MafHUB · новое устройство", style = Type.caption(s).copy(fontWeight = FontWeight.Bold))
            BasicText("Привяжите экран к клубу", style = Type.title(s), modifier = Modifier.padding(top = s.dp(8)))
            BasicText(
                "MafHUB → Управление → Экраны → «Ввести код с экрана». Наведите камеру на QR или введите код.",
                style = Type.caption(s).copy(fontSize = s.sp(20)),
                modifier = Modifier.padding(top = s.dp(8)),
            )
            Row(
                Modifier.padding(top = s.dp(20)).alpha(dim),
                horizontalArrangement = Arrangement.spacedBy(s.dp(14)),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                val digits = code?.code.orEmpty().padEnd(4, '·')
                digits.forEach { digit -> Digit(digit) }
                val left = ((code?.expiresAtMs ?: 0L) - now).coerceAtLeast(0L) / TICK_MS
                if (code != null && code.state != CloudCode.State.OFFLINE) {
                    BasicText(
                        "%d:%02d".format(left / 60, left % 60),
                        style = Type.caption(s).copy(color = Color.White, fontWeight = FontWeight.Bold, fontSize = s.sp(22)),
                        modifier = Modifier.padding(start = s.dp(10)),
                    )
                }
            }
            stateLine(code)?.let {
                BasicText(it, style = Type.caption(s).copy(color = Lilac, fontWeight = FontWeight.Bold, fontSize = s.sp(22)), modifier = Modifier.padding(top = s.dp(14)))
            }
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Box(
                Modifier.size(s.dp(220)).alpha(dim).background(Color.White, RoundedCornerShape(s.dp(20)))
                    .border(s.dp(4), Color(0xFFD8B4FE), RoundedCornerShape(s.dp(20))).padding(s.dp(12)),
                contentAlignment = Alignment.Center,
            ) {
                code?.qr?.let { Image(it.asImageBitmap(), contentDescription = "QR-код привязки", Modifier.size(s.dp(196))) }
            }
            BasicText("или камерой телефона", style = Type.caption(s), modifier = Modifier.padding(top = s.dp(10)))
        }
    }
}

@Composable
private fun Digit(digit: Char) {
    val s = LocalStage.current
    val shape = RoundedCornerShape(s.dp(18))
    Box(
        Modifier.size(width = s.dp(76), height = s.dp(90))
            .background(Brush.verticalGradient(listOf(TileTop, TileBottom)), shape)
            .border(s.dp(1), Color(0x40FFFFFF), shape),
        contentAlignment = Alignment.Center,
    ) {
        BasicText(digit.toString(), style = Type.title(s).copy(color = Color.White, fontSize = s.sp(52), fontWeight = FontWeight.Bold))
    }
}

private fun stateLine(code: CloudCode?): String? = when (code?.state) {
    null -> "Получаем код…"
    CloudCode.State.WAITING -> null
    CloudCode.State.CONFIRMING -> code.by?.let { "Подтверждает $it…" } ?: "Подтверждают в MafHUB…"
    CloudCode.State.EXPIRED -> "Код истёк — новый через 3 с"
    CloudCode.State.OFFLINE -> "Нет связи с mafhub.pro — пробуем снова…"
    CloudCode.State.DONE -> "Готово" + (code.by?.takeIf { it.isNotBlank() }?.let { " — $it" } ?: "")
}
