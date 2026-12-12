package de.madrasty.app.ui

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.changedToUp
import androidx.compose.ui.input.pointer.pointerInput

/** Gate the existing refresh callback; Material still owns the indicator and threshold. */
internal class NativePullRelease {
    private var eligible=false

    fun claim():Boolean=eligible.also{eligible=false}

    // Compose sends ACTION_CANCEL to the Initial pass as a consumed, synthetic
    // up. Observe only, never consuming movement or taking scroll ownership.
    fun observe(modifier:Modifier):Modifier=modifier.pointerInput(this){
        awaitEachGesture{
            val first=awaitFirstDown(requireUnconsumed=false,pass=PointerEventPass.Initial)
            eligible=false
            var single=true
            while(true){
                val event=awaitPointerEvent(PointerEventPass.Initial)
                if(event.changes.any{it.pressed&&it.id!=first.id})single=false
                if(event.changes.none{it.pressed}){
                    eligible=single&&event.changes.any{it.id==first.id&&it.changedToUp()}
                    break
                }
            }
        }
    }
}
