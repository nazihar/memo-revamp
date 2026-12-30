package com.memo.app.connect

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.compose.CameraXViewfinder
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.SurfaceRequest
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.lifecycle.awaitInstance
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.net.toUri
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.MultiFormatReader
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.ReaderException
import com.google.zxing.common.HybridBinarizer
import com.memo.app.R
import com.memo.app.look.BigButton
import com.memo.app.look.ButtonKind
import com.memo.app.look.Look
import com.memo.app.look.Saying
import kotlinx.coroutines.awaitCancellation
import java.util.concurrent.Executors

/** Scanning the address from My security. Pictures are looked at on the phone and never kept. */
@Composable
fun ScanScreen(
    onScanned: (String) -> Unit,
    onType: () -> Unit,
) {
    val context = LocalContext.current
    var allowed by remember { mutableStateOf(mayUseCamera(context)) }
    var refused by remember { mutableStateOf(false) }
    val ask =
        rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
            allowed = it
            refused = !it
        }
    LaunchedEffect(Unit) { if (!allowed) ask.launch(Manifest.permission.CAMERA) }
    // The person may allow it in the phone's settings and come back.
    LifecycleResumeEffect(Unit) {
        allowed = mayUseCamera(context)
        onPauseOrDispose {}
    }
    when {
        allowed -> Camera(onScanned, onType)
        refused -> CameraOffScreen(onSettings = { openAppSettings(context) }, onType = onType)
    }
}

@Composable
fun CameraOffScreen(
    onSettings: () -> Unit,
    onType: () -> Unit,
) = Saying(R.drawable.ic_camera_off, stringResource(R.string.camera_off_title), stringResource(R.string.camera_off_text)) {
    BigButton(stringResource(R.string.open_settings), onSettings, Modifier.fillMaxWidth(), ButtonKind.PRIMARY)
    BigButton(stringResource(R.string.scan_type_instead), onType, Modifier.fillMaxWidth())
}

@Composable
private fun Camera(
    onScanned: (String) -> Unit,
    onType: () -> Unit,
) {
    val context = LocalContext.current
    val owner = LocalLifecycleOwner.current
    val found by rememberUpdatedState(onScanned)
    var picture by remember { mutableStateOf<SurfaceRequest?>(null) }
    LaunchedEffect(owner) { watch(context, owner, { picture = it }) { found(it) } }
    Box(Modifier.fillMaxSize().background(ScanGround)) {
        picture?.let { CameraXViewfinder(it, Modifier.fillMaxSize()) }
        ScanFrame(onType)
    }
}

@Composable
fun ScanFrame(onType: () -> Unit) =
    Column(
        Modifier.fillMaxSize().safeDrawingPadding().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(
            Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(30.dp, Alignment.CenterVertically),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Box(Modifier.size(250.dp).border(4.dp, Color.White, RoundedCornerShape(28.dp)))
            Text(
                stringResource(R.string.scan_hint),
                Modifier.background(ScanGround.copy(alpha = 0.7f), RoundedCornerShape(10.dp)).padding(10.dp),
                style = Look.text,
                color = Color.White,
                textAlign = TextAlign.Center,
            )
        }
        TextButton(onType, Modifier.background(ScanGround.copy(alpha = 0.7f), RoundedCornerShape(50))) {
            Text(stringResource(R.string.scan_type_instead), style = Look.button, color = Color.White)
        }
    }

private suspend fun watch(
    context: Context,
    owner: LifecycleOwner,
    show: (SurfaceRequest) -> Unit,
    found: (String) -> Unit,
) {
    val camera = ProcessCameraProvider.awaitInstance(context)
    val worker = Executors.newSingleThreadExecutor()
    val main = ContextCompat.getMainExecutor(context)
    val preview = Preview.Builder().build().apply { setSurfaceProvider { show(it) } }
    val reader = CodeReader()
    val pictures =
        ImageAnalysis
            .Builder()
            .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
            .build()
            .apply {
                setAnalyzer(worker) { image -> image.use { reader.read(it) }?.let { text -> main.execute { found(text) } } }
            }
    try {
        camera.unbindAll()
        camera.bindToLifecycle(owner, CameraSelector.DEFAULT_BACK_CAMERA, preview, pictures)
        awaitCancellation()
    } finally {
        camera.unbindAll()
        worker.shutdown()
    }
}

/** Finds a QR code in the camera's brightness picture. */
internal class CodeReader {
    private val reader =
        MultiFormatReader().apply { setHints(mapOf(DecodeHintType.POSSIBLE_FORMATS to listOf(BarcodeFormat.QR_CODE))) }

    fun read(image: ImageProxy): String? {
        val brightness = image.planes[0]
        val bytes = ByteArray(brightness.buffer.remaining()).also { brightness.buffer.get(it) }
        return read(bytes, brightness.rowStride, image.width, image.height)
    }

    fun read(
        bytes: ByteArray,
        rowStride: Int,
        width: Int,
        height: Int,
    ): String? {
        val source = PlanarYUVLuminanceSource(bytes, rowStride, height, 0, 0, width, height, false)
        return try {
            reader.decodeWithState(BinaryBitmap(HybridBinarizer(source))).text
        } catch (_: ReaderException) {
            null
        } finally {
            reader.reset()
        }
    }
}

private fun mayUseCamera(context: Context) =
    ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED

private fun openAppSettings(context: Context) =
    context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, "package:${context.packageName}".toUri()))
