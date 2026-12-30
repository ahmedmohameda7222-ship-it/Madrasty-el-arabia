package de.madrasty.app.qa

import android.app.Instrumentation
import android.graphics.Bitmap
import android.os.SystemClock
import android.view.inspector.WindowInspector
import org.junit.Assert.assertTrue

/** Synthetic nativeQA evidence only. Never capture a foreign or transient window. */
internal fun captureStableAppOwnedRaster(instrumentation:Instrumentation, expectedPackage:String, stage:String):Bitmap{
    check(expectedPackage=="de.madrasty.app.nativeqa")
    check(stage.matches(Regex("[a-z0-9-]{1,48}")))
    fun windowOwner():Pair<Boolean,String>{
        var focused=false
        instrumentation.runOnMainSync{
            focused=WindowInspector.getGlobalWindowViews().any{it.hasWindowFocus()}
        }
        val root=instrumentation.uiAutomation.rootInActiveWindow
        val owner=try{root?.packageName?.toString()}finally{root?.recycle()}
        val category=when{
            owner==expectedPackage->"app"
            owner==null->"missing"
            owner.endsWith("documentsui")->"document-picker"
            owner=="com.android.systemui"->"system-ui"
            owner.contains("inputmethod",ignoreCase=true)->"ime"
            else->"other"
        }
        return (focused&&owner==expectedPackage) to category
    }
    val deadline=SystemClock.elapsedRealtime()+8_000
    var continuousSince=0L
    var stable=false
    var category="missing"
    do{
        val now=SystemClock.elapsedRealtime()
        val (owned,observed)=windowOwner()
        category=observed
        if(owned){
            if(continuousSince==0L)continuousSince=now
            if(now-continuousSince>=450){stable=true;break}
        }else continuousSince=0L
        SystemClock.sleep(100)
    }while(SystemClock.elapsedRealtime()<deadline)
    if(!stable){
        android.util.Log.e("MadrastyNativeQA","Native owned raster stage=$stage active=$category stable=false")
    }
    assertTrue("Actual app must stably own the raster",stable)
    assertTrue("Actual app must own the immediate pre-capture window",windowOwner().first)
    val pixels=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
    try{
        val (owned,observed)=windowOwner()
        if(!owned)android.util.Log.e("MadrastyNativeQA","Native owned raster stage=$stage active=$observed postCapture=false")
        assertTrue("No external window may obscure the actual app raster",owned)
        return pixels
    }catch(problem:Throwable){pixels.recycle();throw problem}
}
