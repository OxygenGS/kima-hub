package io.github.oxygengs.kimahub.core.contract

import java.io.File
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** The example answers the server's contract tests write to apps/shared/contract/fixtures. */
object Fixtures {
    private val directory = File(System.getProperty("kima.contract.fixtures") ?: error("kima.contract.fixtures is not set"))

    val names: List<String> get() = directory.listFiles { file -> file.extension == "json" }!!.map { it.nameWithoutExtension }.sorted()

    fun file(name: String): JsonObject = KimaJson.parseToJsonElement(File(directory, "$name.json").readText()).jsonObject

    /** The answer's body as text, ready for a mock server or a parser. */
    fun body(name: String): String = bodyElement(name).toString()

    fun bodyElement(name: String): JsonElement = file(name)["body"] ?: error("$name has no body")

    fun status(name: String): Int = file(name).getValue("status").jsonPrimitive.content.toInt()

    fun headers(name: String): Map<String, String> = file(name).getValue("headers").jsonObject.mapValues { it.value.jsonPrimitive.content }
}
