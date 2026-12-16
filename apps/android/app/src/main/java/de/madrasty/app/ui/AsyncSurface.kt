package de.madrasty.app.ui

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.foundation.focusable
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import kotlinx.coroutines.delay

sealed interface AsyncState<out T> {
    sealed interface WithContent<out T> : AsyncState<T> { val content: T }
    data class InitialLoading(val shape: SkeletonShape = SkeletonShape.Generic) : AsyncState<Nothing>
    data class Refreshing<T>(override val content: T, val confirmedAt: String? = null) : WithContent<T>
    data class Ready<T>(override val content: T) : WithContent<T>
    data class Empty(val filtered: Boolean = false, val clear: (() -> Unit)? = null) : AsyncState<Nothing>
    data class Error(val retry: () -> Unit, val message: String? = null) : AsyncState<Nothing>
    data class Offline(val retry: () -> Unit) : AsyncState<Nothing>
    data class Stale<T>(override val content: T, val confirmedAt: String, val retry: () -> Unit) : WithContent<T>
    data class OfflineDraft<T>(override val content: T, val confirmedAt: String? = null) : WithContent<T>
    data class Conflict<T>(override val content: T) : WithContent<T>
    data class ReadOnly<T>(override val content: T, val reason: String? = null) : WithContent<T>
    data class Forbidden(val returnToAllowed: (() -> Unit)? = null) : AsyncState<Nothing>
}

enum class SkeletonShape(val rows: Int, val rowHeight: Int) {
    Generic(3, 54), List(5, 56), Card(2, 60), Detail(5, 66),
    Home(3, 64), Queue(5, 56), Directory(5, 68), Homework(5, 64), Finance(3, 64),
    Records(5, 64), Roster(5, 64), Calendar(4, 56), Timeline(5, 54), Inbox(5, 80),
    Media(3, 90), Settings(5, 56), Profile(4, 76),
    OfflineRecords(5, 88), OfflineRoster(5, 88), OfflineExcuse(1, 112), Excuse(1, 112), Notifications(5, 88)
}

private val LocalSkeletonShape = compositionLocalOf { SkeletonShape.Generic }

@Composable
internal fun SkeletonRegion(shape: SkeletonShape, content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalSkeletonShape provides shape, content=content)
}

@Composable
fun <T> AsyncSurface(state: AsyncState<T>, shape: SkeletonShape? = null, standaloneRecovery: Boolean = false, content: @Composable (T) -> Unit) {
    when (state) {
        is AsyncState.InitialLoading -> ColdLoad(shape ?: state.shape.takeUnless { it == SkeletonShape.Generic } ?: LocalSkeletonShape.current)
        is AsyncState.Ready -> Unit
        is AsyncState.Refreshing -> DelayedRefresh(state.confirmedAt)
        is AsyncState.Empty -> Notice(
            stringResource(if (state.filtered) R.string.filtered_empty else R.string.empty),
            if (state.clear != null) stringResource(R.string.clear_filter) else null, state.clear,
        )
        is AsyncState.Error -> Notice(
            state.message ?: stringResource(R.string.generic_error), stringResource(R.string.retry), state.retry,
            standaloneRecovery = standaloneRecovery,
        )
        is AsyncState.Offline -> Notice(stringResource(R.string.offline), stringResource(R.string.retry), state.retry)
        is AsyncState.Stale -> {
            Notice(stringResource(R.string.generic_error), stringResource(R.string.retry), state.retry)
            ConfirmedAt(state.confirmedAt)
        }
        is AsyncState.OfflineDraft -> {
            Notice(stringResource(R.string.offline_draft))
            state.confirmedAt?.let { ConfirmedAt(it) }
        }
        is AsyncState.Conflict -> {
            Notice(stringResource(R.string.conflict))
        }
        is AsyncState.ReadOnly -> {
            Notice(state.reason ?: stringResource(R.string.read_only))
        }
        is AsyncState.Forbidden -> {
            val focus = remember { FocusRequester() }
            Notice(stringResource(R.string.forbidden), stringResource(R.string.back),
                state.returnToAllowed, Modifier.focusRequester(focus).focusable(), standaloneRecovery = standaloneRecovery)
            LaunchedEffect(focus) { focus.requestFocus() }
        }
    }
    // One composition position for ready/stale/refreshing content preserves local UI state.
    if (state is AsyncState.WithContent) content(state.content)
}

private const val skeletonDelay = 180L
private const val slowDelay = 2500L

@Composable
private fun ColdLoad(shape: SkeletonShape) {
    var visible by remember { mutableStateOf(false) }
    var slow by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { delay(skeletonDelay); visible = true }
    LaunchedEffect(Unit) { delay(slowDelay); slow = true }
    if (visible) SkeletonLayout(shape)
    val message = stringResource(if (slow) R.string.still_loading else R.string.loading)
    if (slow) Text(message, Modifier.semantics { liveRegion = LiveRegionMode.Polite })
    else Box(Modifier.semantics { liveRegion = LiveRegionMode.Polite; contentDescription = message })
}

@Composable
private fun SkeletonLayout(shape: SkeletonShape) {
    val tone = MaterialTheme.colorScheme.schoolSkeletonBase
    if (shape == SkeletonShape.Excuse) {
        Column(Modifier.fillMaxWidth().clearAndSetSemantics {},verticalArrangement=Arrangement.spacedBy(24.dp)) {
            PolishGroup {
                Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(4.dp)) {
                    SkeletonBar(.55f,22)
                    SkeletonBar(.4f,14)
                }
            }
            PolishGroup {
                Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(16.dp)) {
                    Box(Modifier.fillMaxWidth().height(112.dp).background(tone,MaterialTheme.shapes.small))
                    Box(Modifier.fillMaxWidth().height(48.dp).background(tone,CircleShape))
                }
            }
        }
        return
    }
    if (shape in setOf(SkeletonShape.OfflineRecords, SkeletonShape.OfflineRoster, SkeletonShape.OfflineExcuse)) {
        OfflineAttendanceSkeleton(shape)
        return
    }
    if (shape == SkeletonShape.Profile) {
        ProfileSkeleton(shape)
        return
    }
    val avatar = shape in setOf(SkeletonShape.Directory, SkeletonShape.Inbox, SkeletonShape.Roster, SkeletonShape.Notifications)
    val value = shape in setOf(SkeletonShape.Inbox, SkeletonShape.Records, SkeletonShape.Queue, SkeletonShape.Roster, SkeletonShape.Homework)
    Column(
        Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface, RoundedCornerShape(16.dp))
            .padding(horizontal = 16.dp, vertical = 6.dp).clearAndSetSemantics {},
    ) {
        if (shape in setOf(SkeletonShape.Home, SkeletonShape.Finance, SkeletonShape.Detail)) {
            Column(Modifier.fillMaxWidth().height(64.dp), verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterVertically)) {
                SkeletonBar(.55f, 16)
                SkeletonBar(.35f, 24)
            }
        }
        if (shape == SkeletonShape.Finance || shape == SkeletonShape.Calendar) {
            Row(Modifier.fillMaxWidth().height(54.dp), horizontalArrangement = Arrangement.spacedBy(4.dp),
                verticalAlignment = Alignment.Bottom) {
                repeat(if (shape == SkeletonShape.Calendar) 7 else 6) { index ->
                    Box(Modifier.weight(1f).height(if (shape == SkeletonShape.Calendar) 44.dp else (28+index*4).dp)
                        .background(tone,RoundedCornerShape(8.dp)))
                }
            }
        }
        repeat(shape.rows) { index ->
            when (shape) {
                SkeletonShape.Media -> Row(Modifier.fillMaxWidth().padding(vertical=4.dp), horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                    repeat(2) { Box(Modifier.weight(1f).height(90.dp).background(tone,RoundedCornerShape(12.dp))) }
                }
                SkeletonShape.Timeline -> Row(Modifier.fillMaxWidth().height(54.dp),
                    horizontalArrangement=if(index%3==0)Arrangement.End else Arrangement.Start,
                    verticalAlignment=Alignment.CenterVertically) {
                    Box(Modifier.fillMaxWidth(if (index % 3 == 0) .52f else .66f).height(40.dp).background(tone,RoundedCornerShape(16.dp)))
                }
                else -> Row(Modifier.fillMaxWidth().height(shape.rowHeight.dp),
                    verticalAlignment=Alignment.CenterVertically, horizontalArrangement=Arrangement.spacedBy(if(shape==SkeletonShape.Notifications)12.dp else 10.dp)) {
                    if (avatar) Box(Modifier.size(when(shape){SkeletonShape.Inbox -> 48.dp; SkeletonShape.Notifications -> 24.dp; else -> 40.dp}).background(tone, CircleShape))
                    Column(Modifier.weight(1f), verticalArrangement=Arrangement.spacedBy(8.dp)) {
                        SkeletonBar(.55f,13)
                        SkeletonBar(.34f,10)
                    }
                    if (value) Box(Modifier.size(48.dp, 16.dp).background(tone, RoundedCornerShape(8.dp)))
                }
            }
        }
    }
}

// The offline list has three real lines and no avatar; the two detail modes
// have different fields. These placeholders share ColdLoad's real timing.
@Composable
private fun OfflineAttendanceSkeleton(shape: SkeletonShape) {
    val tone=MaterialTheme.colorScheme.schoolSkeletonBase
    Column(Modifier.fillMaxWidth().clearAndSetSemantics {},verticalArrangement=Arrangement.spacedBy(12.dp)) {
        if(shape!=SkeletonShape.OfflineRecords){
            PolishGroup {
                Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(4.dp)) {
                    SkeletonBar(.55f,16)
                    SkeletonBar(.72f,12)
                }
            }
            SkeletonBar(.7f,22)
            SkeletonBar(.4f,14)
            SkeletonBar(.52f,14)
        }
        if(shape==SkeletonShape.OfflineExcuse){
            Box(Modifier.fillMaxWidth().height(shape.rowHeight.dp).background(tone,RoundedCornerShape(12.dp)))
        }else PolishGroup {
            repeat(shape.rows){
                if(shape==SkeletonShape.OfflineRecords){
                    Row(Modifier.fillMaxWidth().height(shape.rowHeight.dp).padding(horizontal=16.dp,vertical=12.dp),
                        horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){
                        Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)){
                            SkeletonBar(.7f,16)
                            SkeletonBar(.42f,12)
                            SkeletonBar(.65f,12)
                        }
                        Box(Modifier.size(16.dp).background(tone,RoundedCornerShape(4.dp)))
                    }
                }else{
                    Column(Modifier.fillMaxWidth().height(shape.rowHeight.dp).padding(horizontal=16.dp,vertical=12.dp),
                        verticalArrangement=Arrangement.spacedBy(4.dp)){
                        SkeletonBar(.7f,16)
                        SkeletonBar(.42f,12)
                        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp)){
                            repeat(3){
                                Box(Modifier.weight(1f).height(28.dp).background(tone,RoundedCornerShape(8.dp)))
                            }
                        }
                    }
                }
            }
        }
    }
}

// Match the existing Profile identity row and personal facts group, without
// pretending the pending response contains a name, role or field value.
@Composable
private fun ProfileSkeleton(shape: SkeletonShape) {
    val tone = MaterialTheme.colorScheme.schoolSkeletonBase
    Column(
        Modifier.fillMaxWidth().clearAndSetSemantics {},
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.size(80.dp).background(tone, CircleShape))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                SkeletonBar(.85f, 20)
                SkeletonBar(.55f, 20)
            }
        }
        SkeletonBar(.45f, 20)
        SkeletonBar(.35f, 24)
        PolishGroup {
            repeat(shape.rows) {
                Column(
                    Modifier.fillMaxWidth().height(shape.rowHeight.dp).padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
                ) {
                    SkeletonBar(.35f, 16)
                    SkeletonBar(.72f, 24)
                }
            }
        }
    }
}

@Composable
private fun SkeletonBar(width: Float, height: Int) {
    Box(Modifier.fillMaxWidth(width).height(height.dp)
        .background(MaterialTheme.colorScheme.schoolSkeletonBase, RoundedCornerShape(8.dp)))
}

@Composable
private fun DelayedRefresh(confirmedAt: String?) {
    var visible by remember { mutableStateOf(false) }
    var slow by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { delay(skeletonDelay); visible = true }
    LaunchedEffect(Unit) { delay(slowDelay); slow = true }
    if (visible) {
        val message = stringResource(if (slow) R.string.still_loading else R.string.refreshing)
        Box(Modifier.fillMaxWidth().height(0.dp).semantics {
            liveRegion = LiveRegionMode.Polite
            contentDescription = listOfNotNull(message, confirmedAt).joinToString(" · ")
        }, contentAlignment=Alignment.TopEnd) {
            Text(message, Modifier.wrapContentHeight(Alignment.Top, unbounded = true).clearAndSetSemantics {},
                style = MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
internal fun Notice(message: String, actionLabel: String? = null, action: (() -> Unit)? = null, modifier: Modifier = Modifier, standaloneRecovery: Boolean = false) {
    Surface(modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp),
        color = if (standaloneRecovery) MaterialTheme.colorScheme.surface else MaterialTheme.colorScheme.surfaceVariant) {
        Column(Modifier.padding(16.dp), verticalArrangement = if (standaloneRecovery) Arrangement.spacedBy(12.dp) else Arrangement.Top) {
            if (standaloneRecovery) {
                Text(message, Modifier.semantics { heading(); liveRegion = LiveRegionMode.Polite },
                    color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.headlineMedium)
                if (actionLabel != null && action != null) SchoolButton(actionLabel, action,
                    modifier = Modifier.fillMaxWidth(), variant = SchoolButtonVariant.Primary)
            } else {
                Text(message, Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                if (actionLabel != null && action != null) TextButton(onClick = action) { Text(actionLabel) }
            }
        }
    }
}
