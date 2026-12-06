package io.github.oxygengs.kimahub.core.net

import io.github.oxygengs.kimahub.core.contract.ClientInfoWire
import io.github.oxygengs.kimahub.core.contract.Fixtures
import io.github.oxygengs.kimahub.core.contract.KimaJson
import org.junit.Assert.assertEquals
import org.junit.Test

/** The table "How the app behaves" of docs/apps/ARCHITECTURE.md, row by row. */
class CompatTest {
    private fun server(apiLevel: Int, minClient: Int = 1, product: String = "kima-hub", version: String = "1.50.0") =
        ClientInfoWire(product = product, version = version, apiLevel = apiLevel, minClientApiLevel = minClient)

    @Test
    fun `the server of today works`() {
        assertEquals(Compat.Works, Compat.judge(KimaJson.decodeFromString(ClientInfoWire.serializer(), Fixtures.body("client.info"))))
    }

    @Test
    fun `no client info but a Kima health answer is a server from before the contract`() {
        assertEquals(Compat.ServerTooOld("1.42.0"), Compat.judge(info = null, healthVersion = "1.42.0"))
    }

    @Test
    fun `no client info and no health answer is not a Kima Hub server`() {
        assertEquals(Compat.NotKimaHub, Compat.judge(info = null, healthVersion = null))
    }

    @Test
    fun `another product is not a Kima Hub server`() {
        assertEquals(Compat.NotKimaHub, Compat.judge(server(apiLevel = 1, product = "navidrome")))
        assertEquals(Compat.NotKimaHub, Compat.judge(server(apiLevel = 1, product = "")))
    }

    @Test
    fun `a server below the app's minimum is too old`() {
        assertEquals(Compat.ServerTooOld("1.50.0"), Compat.judge(server(apiLevel = AppContract.MIN_SERVER_API_LEVEL - 1)))
    }

    @Test
    fun `a server at the app's level works`() {
        assertEquals(Compat.Works, Compat.judge(server(apiLevel = AppContract.API_LEVEL)))
        assertEquals(Compat.Works, Compat.judge(server(apiLevel = AppContract.MIN_SERVER_API_LEVEL)))
    }

    @Test
    fun `a newer server works as long as it still accepts this app`() {
        assertEquals(Compat.Works, Compat.judge(server(apiLevel = AppContract.API_LEVEL + 7, minClient = AppContract.API_LEVEL)))
        assertEquals(Compat.Works, Compat.judge(server(apiLevel = 99, minClient = 0)))
    }

    @Test
    fun `a server that retired this app's level asks for an update of the app`() {
        assertEquals(Compat.AppTooOld, Compat.judge(server(apiLevel = AppContract.API_LEVEL + 3, minClient = AppContract.API_LEVEL + 1)))
    }
}
