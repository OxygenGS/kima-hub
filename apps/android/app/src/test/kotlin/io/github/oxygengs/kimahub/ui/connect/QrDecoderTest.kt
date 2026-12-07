package io.github.oxygengs.kimahub.ui.connect

import com.google.zxing.BarcodeFormat
import com.google.zxing.qrcode.QRCodeWriter
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The scanner's reading of a camera frame, fed with frames made here. */
class QrDecoderTest {
    private val decoder = QrDecoder()

    /** A grey picture of a QR code as a camera hands it over: rows of [stride] bytes, of which [width] are picture. */
    private fun frame(text: String, width: Int = 320, height: Int = 240, stride: Int = width + 16): ByteArray {
        val size = minOf(width, height) - 40
        val code = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, size, size)
        val left = (width - size) / 2
        val top = (height - size) / 2
        return ByteArray(stride * height) { index ->
            val x = index % stride - left
            val y = index / stride - top
            val dark = x in 0 until size && y in 0 until size && code[x, y]
            if (dark) 20 else 230.toByte()
        }
    }

    @Test
    fun `the link on the web app's page is read from a frame`() {
        val link = "kimahub://link?server=https%3A%2F%2Fmusic.example.org&code=K7M2X9"
        assertEquals(link, decoder.decode(frame(link), rowStride = 336, width = 320, height = 240))
    }

    @Test
    fun `frame after frame is read with the same decoder`() {
        assertNull(decoder.decode(ByteArray(336 * 240) { 128.toByte() }, rowStride = 336, width = 320, height = 240))
        assertEquals("first", decoder.decode(frame("first"), 336, 320, 240))
        assertEquals("second", decoder.decode(frame("second"), 336, 320, 240))
    }

    @Test
    fun `a frame that is not what it says it is, is passed over`() {
        assertNull(decoder.decode(ByteArray(10), rowStride = 336, width = 320, height = 240))
        assertNull(decoder.decode(frame("text"), rowStride = 100, width = 320, height = 240))
        assertNull(decoder.decode(ByteArray(0), rowStride = 0, width = 0, height = 0))
    }
}
