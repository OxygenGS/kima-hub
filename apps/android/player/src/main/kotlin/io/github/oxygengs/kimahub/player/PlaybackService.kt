package io.github.oxygengs.kimahub.player

import android.app.PendingIntent
import android.content.Intent
import android.net.ConnectivityManager
import android.os.Build
import android.os.Bundle
import android.os.Process
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSourceBitmapLoader
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.session.CacheBitmapLoader
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import com.google.common.util.concurrent.MoreExecutors
import dagger.hilt.android.AndroidEntryPoint
import io.github.oxygengs.kimahub.core.di.AppScope
import io.github.oxygengs.kimahub.core.model.Quality
import io.github.oxygengs.kimahub.core.net.Connectivity
import io.github.oxygengs.kimahub.core.net.EventStream
import io.github.oxygengs.kimahub.core.offline.Offline
import io.github.oxygengs.kimahub.core.offline.OfflineCovers
import io.github.oxygengs.kimahub.core.offline.Outbox
import io.github.oxygengs.kimahub.core.offline.SavedState
import io.github.oxygengs.kimahub.core.offline.SpokenProgress
import io.github.oxygengs.kimahub.core.session.SessionRepository
import io.github.oxygengs.kimahub.core.session.SessionState
import java.util.concurrent.Executors
import javax.inject.Inject
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import okhttp3.OkHttpClient

/**
 * Plays music, podcast episodes and audiobooks in the background. The system, the lock screen, headsets, Bluetooth and the app's own
 * screens all talk to the media session this service owns; it keeps playing when the app's screens are
 * gone, and stops itself when nothing is playing and nobody is connected.
 *
 * A car reaches the same session, and through it the library as a tree of folders ([BrowseTree]).
 */
@AndroidEntryPoint
@OptIn(UnstableApi::class)
class PlaybackService : MediaLibraryService() {
    @Inject lateinit var sessions: SessionRepository
    @Inject lateinit var settings: PlaybackSettings
    @Inject lateinit var queueStore: QueueStore
    @Inject lateinit var signals: PlayerSignals
    @Inject lateinit var sleepTimer: SleepTimer
    @Inject lateinit var log: PlaybackLog

    @Inject
    lateinit var flowMode: FlowMode
    @Inject lateinit var baseClient: OkHttpClient
    @Inject lateinit var offline: Offline
    @Inject lateinit var offlineCovers: OfflineCovers
    @Inject lateinit var outbox: Outbox
    @Inject lateinit var connectivity: Connectivity
    @Inject lateinit var spokenProgress: SpokenProgress
    @Inject lateinit var tree: BrowseTree
    @Inject lateinit var nowPlaying: NowPlaying
    @Inject lateinit var callers: Callers
    @Inject lateinit var speakerLink: SpeakerLink

    @Inject
    @AppScope
    lateinit var appScope: CoroutineScope

    private val scope = MainScope()
    private val artworkLoader = MoreExecutors.listeningDecorator(Executors.newSingleThreadExecutor())
    private var session: MediaLibrarySession? = null
    private var awakeForSpeaker: AwakeForSpeaker? = null

    /** Also read by the thread that loads the audio, to know whether waiting for a connection is any use. */
    @Volatile
    private var engine: PlaybackEngine? = null

    override fun onCreate() {
        super.onCreate()
        val source = KimaDataSource(
            connection = { connection() },
            quality = ::quality,
            fallbackClient = baseClient,
            localTrack = offline::localFile,
            localCover = offlineCovers::file,
        )
        val player = ExoPlayer.Builder(this)
            .setMediaSourceFactory(DefaultMediaSourceFactory(source.factory()).setLoadErrorHandlingPolicy(PatientLoadPolicy(moveOn = { engine?.shouldMoveOn() == true })))
            // Music: ducks or pauses for other sound, and pauses when headphones are pulled out.
            .setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true)
            .setHandleAudioBecomingNoisy(true)
            // Keeps the processor and the network awake while a stream plays with the screen off.
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .build()
        log.note("service: started")
        player.addAnalyticsListener(PlayerWitness(log))
        engine = PlaybackEngine(
            player = player,
            store = queueStore,
            preferences = settings.preferences,
            quality = ::quality,
            api = { sessions.current?.connection?.api },
            stopRequests = signals.stop,
            scope = scope,
            reports = appScope,
            sleep = sleepTimer,
            flow = flowMode,
            events = { sessions.current?.connection?.let { EventStream(it).events() } },
            // A device that is linked while the service runs is followed from then on, not from the next start.
            linked = sessions.state.map { (it as? SessionState.SignedIn)?.session },
            deviceName = { sessions.current?.account?.value?.keyName ?: Build.MODEL },
            note = log::note,
            // From what is known in memory: this is asked on the thread the player lives on.
            onDevice = { offline.trackStates.value[it] == SavedState.DONE },
            offline = { connectivity.offline.value },
            playLater = outbox::playLater,
            spoken = spokenProgress,
        ).also { it.attach() }
        // The widget and the tile follow from here on; the queue the engine just put back is the first they hear of.
        player.addListener(nowPlaying)
        nowPlaying.tell(player)
        // The session sees the player through a wrapper that turns previous and next into ten seconds
        // back and thirty forward while an episode or a book plays, and through one that shows a
        // speaker in the player's place while one plays for the account. The engine keeps the player itself.
        val seen = SpeakerSessionPlayer(SpokenSessionPlayer(player), remote = { speakerLink.remote }, fromOwnScreens = ::askedByOwnScreens, note = { log.note(it) })
        // While the speaker plays, the device stays awake behind a locked screen, so the volume keys reach it.
        val awake = AwakeForSpeaker(this).also { awakeForSpeaker = it }
        scope.launch {
            speakerLink.speaker.collect {
                seen.show(it)
                awake.show(it)
            }
        }
        val builder = MediaLibrarySession.Builder(this, seen, Callback())
            // Artwork for the notification is fetched by the app itself, with the key in a header.
            .setBitmapLoader(CacheBitmapLoader(DataSourceBitmapLoader.Builder(this).setExecutorService(artworkLoader).setDataSourceFactory(source.factory()).build()))
        packageManager.getLaunchIntentForPackage(packageName)?.let { launch ->
            builder.setSessionActivity(PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        }
        session = builder.build()
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaLibrarySession? = session

    override fun onTaskRemoved(rootIntent: Intent?) {
        // The app was swiped away: music that plays goes on, an idle player does not linger.
        log.note("service: the app was swiped away, playing $isPlaybackOngoing")
        if (!isPlaybackOngoing) pauseAllPlayersAndStopSelf()
    }

    override fun onDestroy() {
        log.note("service: stopped")
        engine?.detach()
        awakeForSpeaker?.release()
        nowPlaying.stopped()
        session?.run {
            player.release()
            release()
        }
        session = null
        scope.cancel()
        artworkLoader.shutdown()
        super.onDestroy()
    }

    /** Whether what the session is asked right now comes from the app's own screens, and not from its notification. */
    private fun askedByOwnScreens(): Boolean {
        val asking = session?.controllerForCurrentRequest ?: return false
        return asking.uid == Process.myUid() && asking.connectionHints.getBoolean(PlayerCommands.HINT_OWN_SCREENS, false)
    }

    /** The device's link. Loading starts on a background thread, which may wait a moment for the stored key to be read. */
    private fun connection() = when (val state = sessions.state.value) {
        is SessionState.SignedIn -> state.session.connection
        is SessionState.SignedOut -> null
        SessionState.Starting -> runBlocking {
            withTimeoutOrNull(5_000) { sessions.state.first { it != SessionState.Starting } }
            sessions.current?.connection
        }
    }

    private fun quality(): Quality =
        settings.preferences.value.qualityOn(metered()) ?: Quality.fromWire(sessions.current?.account?.value?.serverQuality)

    /** Whether the connection in use is paid by use: mobile data, or a Wi-Fi network marked as such (a phone's hotspot). */
    private fun metered(): Boolean = runCatching { getSystemService(ConnectivityManager::class.java)?.isActiveNetworkMetered }.getOrNull() ?: false

    /** Whether a controller may see the library: the app itself, the system, and the apps a car or a watch shows media with. */
    private fun mayBrowse(controller: MediaSession.ControllerInfo): Boolean =
        callers.trusted(controller.packageName.takeIf { controller.isPackageNameVerified }, controller.uid, vouched = controller.isTrusted)

    private inner class Callback : BrowseCallback(tree, scope, ::mayBrowse, { queueStore.read() }, { log.note(it) }) {
        override fun onConnectAsync(session: MediaSession, controller: MediaSession.ControllerInfo): ListenableFuture<MediaSession.ConnectionResult> {
            val answer = connectionFor(session, controller, ownUid = Process.myUid())
            log.note("service: ${if (controller.uid == Process.myUid()) "the app itself" else controller.packageName} connects, gets ${answer.availablePlayerCommands.size()} commands")
            return Futures.immediateFuture(answer)
        }

        override fun onDisconnected(session: MediaSession, controller: MediaSession.ControllerInfo) {
            log.note("service: ${if (controller.uid == Process.myUid()) "the app itself" else controller.packageName} disconnects")
        }

        override fun onCustomCommand(
            session: MediaSession,
            controller: MediaSession.ControllerInfo,
            customCommand: SessionCommand,
            args: Bundle,
        ): ListenableFuture<SessionResult> {
            if (customCommand.customAction != PlayerCommands.PLAY_NEXT_IN_ORDER.customAction) return super.onCustomCommand(session, controller, customCommand, args)
            engine?.playNextInOrder(args.getInt(PlayerCommands.ARG_START, -1), args.getInt(PlayerCommands.ARG_COUNT, 0))
            return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
        }

        /** A controller hands over what to play by id; where it comes from is decided here. */
        override fun onAddMediaItems(
            mediaSession: MediaSession,
            controller: MediaSession.ControllerInfo,
            mediaItems: List<MediaItem>,
        ): ListenableFuture<List<MediaItem>> =
            Futures.immediateFuture(mediaItems.filter { it.mediaId.isNotEmpty() }.map { it.buildUpon().setUri(addressOf(it)).build() })
                .also { log.note("service: ${mediaItems.size} tracks handed over") }

        /** A headset or the system asks to continue where playback stopped, possibly after the app was killed. */
        override fun onPlaybackResumption(
            mediaSession: MediaSession,
            controller: MediaSession.ControllerInfo,
            isForPlayback: Boolean,
        ): ListenableFuture<MediaSession.MediaItemsWithStartPosition> {
            val saved = queueStore.read()
            log.note("service: asked to resume by ${controller.packageName}, ${saved.tracks.size} tracks kept")
            if (saved.isEmpty) return Futures.immediateFailedFuture(UnsupportedOperationException("Nothing to resume"))
            return Futures.immediateFuture(
                MediaSession.MediaItemsWithStartPosition(saved.tracks.map { it.toMediaItem() }, saved.index, saved.positionMillis),
            )
        }
    }
}

/**
 * The in-app address an entry that a controller handed over is loaded from. Music is addressed by its
 * id alone, as before; an episode or a book file by what the app's own screens sent along with it.
 */
internal fun addressOf(item: MediaItem) = if (item.isSpoken) KimaUris.of(item.toQueueTrack()) else KimaUris.track(item.mediaId)

/**
 * What a controller that connects may do. The app itself (its screens, and the notification this service
 * shows) may do everything, and may also ask where "play next" goes with shuffle on. Anyone else gets
 * what the library gives a controller of its kind: the system and a trusted car or watch the usual
 * controls, an unknown app less.
 *
 * The library's older `onConnect` is left alone on purpose: what it returns by default is a marker
 * without any command, not the standard answer.
 */
@OptIn(UnstableApi::class)
internal fun connectionFor(session: MediaSession, controller: MediaSession.ControllerInfo, ownUid: Int): MediaSession.ConnectionResult {
    if (controller.uid != ownUid) return MediaSession.ConnectionResult.AcceptedResultBuilder(session, controller).build()
    val everything = MediaSession.ConnectionResult.AcceptedResultBuilder(session).build()
    return MediaSession.ConnectionResult.AcceptedResultBuilder(session)
        .setAvailablePlayerCommands(everything.availablePlayerCommands)
        .setAvailableSessionCommands(everything.availableSessionCommands.buildUpon().add(PlayerCommands.PLAY_NEXT_IN_ORDER).build())
        .build()
}
