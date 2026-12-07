package io.github.oxygengs.kimahub.ui.common

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Android 17 keeps an app from the home network until the person allows it. The app asks when, and only when, that is in the way. */
class LocalNetworkGateTest {
    private var granted = false
    private var asked = 0

    private fun gate(sdk: Int = 37) = LocalNetworkGate(sdk, { granted }).also {
        it.ask = {
            asked++
            granted = true
            true
        }
    }

    @Test
    fun `before Android 17 nothing is asked and everything is allowed`() = runBlocking {
        val gate = gate(sdk = 36)
        assertFalse(gate.applies)
        assertTrue(gate.allowed)
        gate.open("192.168.1.20", byRequest = true)
        assertEquals(0, asked)
    }

    @Test
    fun `a server on the home network is asked for before the app goes there`() = runBlocking {
        val gate = gate()
        assertTrue(gate.keptFrom("192.168.1.20"))
        gate.open("192.168.1.20", byRequest = true)
        assertEquals(1, asked)
        assertFalse(gate.keptFrom("192.168.1.20"))
        gate.open("192.168.1.20", byRequest = true)
        assertEquals("What is allowed is not asked again", 1, asked)
    }

    @Test
    fun `a server on the internet, or on the phone itself, needs nothing`() = runBlocking {
        val gate = gate()
        listOf("8.8.8.8", "127.0.0.1", "localhost", "::1", "2001:db8::1").forEach { host ->
            gate.open(host, byRequest = true)
            assertEquals(host, 0, asked)
        }
    }

    @Test
    fun `private, link-local and unique local addresses are the home network`() = runBlocking {
        listOf("10.0.0.5", "172.16.4.1", "192.168.178.2", "169.254.10.10", "fd12:3456:789a::1", "fe80::1").forEach { host ->
            assertTrue(host, LocalNetworkGate.isAtHome(host))
        }
        listOf("172.32.0.1", "193.168.1.1", "1.1.1.1").forEach { host -> assertFalse(host, LocalNetworkGate.isAtHome(host)) }
    }

    @Test
    fun `a look the app takes by itself asks once per run, a request by the person every time`() = runBlocking {
        val gate = LocalNetworkGate(37, { false })
        gate.ask = {
            asked++
            false
        }
        gate.open("192.168.1.20", byRequest = false)
        gate.open("192.168.1.20", byRequest = false)
        assertEquals(1, asked)
        gate.open("192.168.1.20", byRequest = true)
        assertEquals(2, asked)
    }

    @Test
    fun `without a screen to ask on, the attempt simply goes ahead`() = runBlocking {
        val gate = LocalNetworkGate(37, { false })
        gate.open("192.168.1.20", byRequest = true)
        assertTrue(gate.keptFrom("192.168.1.20"))
    }
}
