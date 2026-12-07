package io.github.oxygengs.kimahub.ui.listen

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.navigation.toRoute
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.oxygengs.kimahub.core.data.Likes
import io.github.oxygengs.kimahub.core.data.Listening
import io.github.oxygengs.kimahub.core.data.Loaded
import io.github.oxygengs.kimahub.core.model.MixDetail
import io.github.oxygengs.kimahub.core.model.StationChoices
import io.github.oxygengs.kimahub.core.model.Track
import io.github.oxygengs.kimahub.core.net.Outcome
import io.github.oxygengs.kimahub.ui.common.LoadedSource
import io.github.oxygengs.kimahub.ui.shell.MixRoute
import io.github.oxygengs.kimahub.ui.shell.SimilarRoute
import javax.inject.Inject
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow

/**
 * Something the server makes anew every time it is asked (a mood mix, the tracks that sound like
 * another): asked once, kept while the page is open, and asked again only when the person pulls down.
 */
private fun <T> askedOnce(ask: suspend () -> Outcome<T>): (Boolean) -> Flow<Loaded<T>> {
    var kept: T? = null
    return { force ->
        flow {
            val before = kept
            if (before != null && !force) {
                emit(Loaded(before))
                return@flow
            }
            emit(Loaded(before, refreshing = true))
            when (val answer = ask()) {
                is Outcome.Ok -> {
                    kept = answer.value
                    emit(Loaded(answer.value))
                }
                is Outcome.Failed -> emit(Loaded(before, failure = answer.failure))
            }
        }
    }
}

@HiltViewModel
class LikedViewModel @Inject constructor(likes: Likes) : ViewModel() {
    val tracks = LoadedSource<List<Track>>(viewModelScope) { force -> likes.tracks(force) }.also { it.load() }
}

@HiltViewModel
class MixViewModel @Inject constructor(listening: Listening, saved: SavedStateHandle) : ViewModel() {
    private val route = saved.toRoute<MixRoute>()
    val moodId: String? = route.id.takeIf { route.mood }
    val mix = LoadedSource<MixDetail>(
        viewModelScope,
        if (route.mood) askedOnce { listening.moodMix(route.id) } else { force -> listening.mix(route.id, force) },
    ).also { it.load() }
}

@HiltViewModel
class SimilarViewModel @Inject constructor(listening: Listening, saved: SavedStateHandle) : ViewModel() {
    private val route = saved.toRoute<SimilarRoute>()
    val title: String = route.title
    val tracks = LoadedSource<List<Track>>(viewModelScope, askedOnce { listening.similar(route.trackId) }).also { it.load() }
}

@HiltViewModel
class RadioViewModel @Inject constructor(listening: Listening) : ViewModel() {
    val choices = LoadedSource<StationChoices>(viewModelScope) { force -> listening.stationChoices(force) }.also { it.load() }
}
