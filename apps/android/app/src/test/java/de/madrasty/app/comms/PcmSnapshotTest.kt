package de.madrasty.app.comms
import java.nio.ByteBuffer
import java.nio.ByteOrder
import org.junit.Assert.*
import org.junit.Test

class PcmSnapshotTest {
    @Test fun pausedSnapshotDoesNotMutateCaptureAndResumeAppendsExactlyOnce(){
        val sound=ByteBuffer.allocate(100).order(ByteOrder.LITTLE_ENDIAN)
        sound.position(44)
        assertNull(pcmSnapshot(sound))
        sound.putShort(100).putShort(-200)
        val first=pcmSnapshot(sound)!!
        assertEquals(48,sound.position())
        assertEquals(48,first.size)
        sound.putShort(300)
        val second=pcmSnapshot(sound)!!
        assertEquals(50,sound.position())
        assertEquals(50,second.size)
        val view=ByteBuffer.wrap(second).order(ByteOrder.LITTLE_ENDIAN)
        assertEquals(6,view.getInt(40))
        assertEquals(100,view.getShort(44).toInt())
        assertEquals(-200,view.getShort(46).toInt())
        assertEquals(300,view.getShort(48).toInt())
        assertEquals(48,first.size)
        assertTrue(voiceWaveform(second)!!.duration>voiceWaveform(first)!!.duration)
    }
}
