package com.memo.app.look

import androidx.compose.runtime.Composable
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.platform.InterceptPlatformTextInput
import androidx.compose.ui.platform.PlatformTextInputInterceptor
import androidx.compose.ui.platform.PlatformTextInputMethodRequest
import androidx.core.view.inputmethod.EditorInfoCompat

/**
 * What is typed in memo, a reason or an opinion about a memo, does not teach the keyboard new words and is not offered in
 * other apps. It still corrects and suggests.
 */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun ForgetfulKeyboard(content: @Composable () -> Unit) = InterceptPlatformTextInput(NothingLearned, content)

@OptIn(ExperimentalComposeUiApi::class)
private val NothingLearned =
    PlatformTextInputInterceptor { request, nextHandler ->
        nextHandler.startInputMethod(
            PlatformTextInputMethodRequest { info ->
                request.createInputConnection(info).also {
                    info.imeOptions = info.imeOptions or EditorInfoCompat.IME_FLAG_NO_PERSONALIZED_LEARNING
                }
            },
        )
    }
