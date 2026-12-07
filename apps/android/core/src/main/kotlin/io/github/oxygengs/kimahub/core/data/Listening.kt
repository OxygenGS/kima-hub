package io.github.oxygengs.kimahub.core.data

import io.github.oxygengs.kimahub.core.contract.Bodies
import io.github.oxygengs.kimahub.core.contract.FlowFeedbackRequest
import io.github.oxygengs.kimahub.core.contract.FlowRequest
import io.github.oxygengs.kimahub.core.contract.toArtist
import io.github.oxygengs.kimahub.core.contract.toArtists
import io.github.oxygengs.kimahub.core.contract.toDecades
import io.github.oxygengs.kimahub.core.contract.toFlowBatch
import io.github.oxygengs.kimahub.core.contract.toGenres
import io.github.oxygengs.kimahub.core.contract.toLyrics
import io.github.oxygengs.kimahub.core.contract.toMix
import io.github.oxygengs.kimahub.core.contract.toMixDetail
import io.github.oxygengs.kimahub.core.contract.toMood
import io.github.oxygengs.kimahub.core.contract.toSearchResults
import io.github.oxygengs.kimahub.core.contract.toTrack
import io.github.oxygengs.kimahub.core.model.FlowBatch
import io.github.oxygengs.kimahub.core.model.FlowChoice
import io.github.oxygengs.kimahub.core.model.Home
import io.github.oxygengs.kimahub.core.model.Lyrics
import io.github.oxygengs.kimahub.core.model.MixDetail
import io.github.oxygengs.kimahub.core.model.SearchResults
import io.github.oxygengs.kimahub.core.model.Station
import io.github.oxygengs.kimahub.core.model.StationChoices
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.Failure
import io.github.oxygengs.kimahub.core.net.KimaApi
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.core.net.attempt
import io.github.oxygengs.kimahub.core.net.map
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow

/**
 * Everything that finds or picks music: search, the home screen, radio stations, the mixes the server
 * makes, Flow, similar tracks, and a track's lyrics. The picking happens on the server; this only asks.
 */
class Listening(
    cache: LibraryCache,
    private val api: () -> KimaApi?,
    now: () -> Long = System::currentTimeMillis,
) {
    private val documents = DocumentStore(cache.documents(), now)

    suspend fun search(query: String, limit: Int = 20): Outcome<SearchResults> =
        ask { it.search(query.trim(), limit = limit) }.map { it.toSearchResults() }

    /**
     * The home screen's four rows, asked for side by side. A row the server could not give stays empty;
     * only when none of them arrived is that a failure.
     */
    fun home(force: Boolean = false): Flow<Loaded<Home>> = documents.load(HOME, Home.serializer(), HOME_FRESH_MILLIS, force) {
        coroutineScope {
            val recent = async { ask { it.recentlyListened(HOME_ROW) }.map { it.toArtists() } }
            val added = async { ask { it.recentlyAdded(HOME_ROW) }.map { page -> page.artists.map { it.toArtist() } } }
            val mixes = async { ask { it.mixes() }.map { all -> all.map { it.toMix() } } }
            val moods = async { ask { it.moods() }.map { all -> all.map { it.toMood() } } }
            val answers = listOf(recent.await(), added.await(), mixes.await(), moods.await())
            if (answers.none { it is Outcome.Ok }) return@coroutineScope answers.first() as Outcome.Failed
            Outcome.Ok(
                Home(
                    recentArtists = recent.await().valueOrNull().orEmpty(),
                    newArtists = added.await().valueOrNull().orEmpty(),
                    mixes = mixes.await().valueOrNull().orEmpty(),
                    moods = moods.await().valueOrNull().orEmpty(),
                ),
            )
        }
    }

    /** The genres and decades a station can be started from. */
    fun stationChoices(force: Boolean = false): Flow<Loaded<StationChoices>> =
        documents.load(STATIONS, StationChoices.serializer(), STATIONS_FRESH_MILLIS, force) {
            coroutineScope {
                val genres = async { ask { it.genres() }.map { it.toGenres() } }
                val decades = async { ask { it.decades() }.map { it.toDecades() } }
                val first = genres.await()
                val second = decades.await()
                if (first is Outcome.Failed && second is Outcome.Failed) return@coroutineScope first
                Outcome.Ok(StationChoices(genres = first.valueOrNull().orEmpty(), decades = second.valueOrNull().orEmpty()))
            }
        }

    /** Tracks for a station, in a random order. Empty when nothing in the library fits. */
    suspend fun station(station: Station, limit: Int = STATION_SIZE): Outcome<List<Track>> =
        ask { it.radio(station.type, station.value, limit) }.map { answer -> answer.tracks.map { it.toTrack() } }

    /** One of the day's mixes. Its id stops working when the mixes are made anew; that reads as "not found". */
    fun mix(id: String, force: Boolean = false): Flow<Loaded<MixDetail>> =
        documents.load("mix/$id", MixDetail.serializer(), MIX_FRESH_MILLIS, force) { ask { it.mix(id) }.map { it.toMixDetail() } }

    /** A fresh mix for a mood: another one every time, so it is never kept. */
    suspend fun moodMix(moodId: String): Outcome<MixDetail> = ask { it.moodMix(moodId) }.map { it.toMixDetail() }

    /**
     * The next batch of Flow. [seedTrackId] starts from a track; without it the server starts from what
     * was played last. [alreadyQueued] is left out of the answer.
     */
    suspend fun flow(seedTrackId: String? = null, alreadyQueued: List<String> = emptyList(), limit: Int = FLOW_BATCH): Outcome<FlowBatch> =
        ask { it.flow(FlowRequest(seedTrackId = seedTrackId, limit = limit, excludeTrackIds = alreadyQueued.takeLast(FLOW_EXCLUDE_MAX))) }
            .map { it.toFlowBatch() }

    /** "More like this" or "less like this" for Flow; null takes the choice back. Not a like. */
    suspend fun flowFeedback(trackId: String, choice: FlowChoice?): Outcome<FlowChoice?> = ask {
        if (choice == null) it.removeFlowFeedback(trackId) else it.flowFeedback(FlowFeedbackRequest(trackId, choice.wire))
    }.map { FlowChoice.fromWire(it.feedback) }

    /** Tracks that sound like this one, nearest first. Empty when the server has not analysed it (yet). */
    suspend fun similar(trackId: String, limit: Int = SIMILAR_SIZE): Outcome<List<Track>> =
        when (val answer = ask { it.similar(trackId, limit) }) {
            is Outcome.Ok -> Outcome.Ok(answer.value.tracks.map { it.toTrack() })
            is Outcome.Failed -> if ((answer.failure as? Failure.Http)?.status == 404) Outcome.Ok(emptyList()) else answer
        }

    /**
     * A track's lyrics. Found lyrics do not change and are kept; "none" is asked again next time, because
     * the server keeps looking.
     */
    fun lyrics(trackId: String): Flow<Loaded<Lyrics>> = flow {
        val key = "lyrics/$trackId"
        val kept = documents.peek(key, Lyrics.serializer())
        if (kept != null && !kept.isEmpty) {
            emit(Loaded(kept))
            return@flow
        }
        emit(Loaded(refreshing = true))
        when (val answer = ask { it.lyrics(trackId) }.map { it.toLyrics() }) {
            is Outcome.Ok -> {
                if (!answer.value.isEmpty) documents.put(key, Lyrics.serializer(), answer.value)
                emit(Loaded(answer.value))
            }
            is Outcome.Failed -> emit(Loaded(failure = answer.failure))
        }
    }

    /** The account's language, for all its devices. Null: no choice, each device follows its own settings. */
    suspend fun setLanguage(language: String?): Outcome<String?> = ask { it.setLanguage(Bodies.language(language)) }.map { it.language }

    private suspend fun <T> ask(call: suspend (KimaApi) -> T): Outcome<T> {
        val signedIn = api() ?: return Outcome.Failed(Failure.Http(401))
        return attempt { call(signedIn) }
    }

    companion object {
        private const val HOME = "home"
        private const val STATIONS = "stations"
        private const val HOME_ROW = 12
        const val HOME_FRESH_MILLIS = 5 * 60_000L
        const val STATIONS_FRESH_MILLIS = 60 * 60_000L
        const val MIX_FRESH_MILLIS = 10 * 60_000L
        const val STATION_SIZE = 100
        const val FLOW_BATCH = 25
        const val SIMILAR_SIZE = 30

        /** The server takes at most 250 ids to leave out. */
        const val FLOW_EXCLUDE_MAX = 250
    }
}
