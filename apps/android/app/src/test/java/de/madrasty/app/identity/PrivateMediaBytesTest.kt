package de.madrasty.app.identity

import java.io.IOException
import okio.Buffer
import org.junit.Assert.*
import org.junit.Test

class PrivateMediaBytesTest {
    private val raw=byteArrayOf(82,73,70,70,1,2,3)
    private fun read(length:String?="7",transport:Long=-1,type:String?="audio/wav",bytes:ByteArray=raw,limit:Int=16)=
        readPrivateMediaBytes(Buffer().write(bytes),type,"audio/wav",length,transport,limit)

    @Test fun authorizedLengthAcceptsChunkedAndFixedResponses(){
        assertArrayEquals(raw,read())
        assertArrayEquals(raw,read(transport=7))
    }
    @Test fun rejectsMissingMalformedExcessiveOrDisagreeingLength(){
        for(length in listOf(null,"0","-7","7.0"," 7","7,7","99999999999","17")){
            assertThrows(IOException::class.java){read(length=length)}
        }
        assertThrows(IOException::class.java){read(transport=8)}
        assertThrows(IOException::class.java){read(type="application/json")}
    }
    @Test fun rejectsTruncatedAndTrailingBytes(){
        assertThrows(IOException::class.java){read(bytes=raw.copyOf(6))}
        assertThrows(IOException::class.java){read(bytes=raw.copyOf(8))}
    }
}
