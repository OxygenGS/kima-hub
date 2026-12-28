package io.github.oxygengs.kimahub.ui.common

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import coil3.compose.AsyncImage
import io.github.oxygengs.kimahub.ui.theme.KimaIcons

/** Turns a `coverArt` value of the API into the address of a picture on the linked server. */
fun interface CoverUrls {
    fun url(reference: String, pixels: Int): String?
}

val LocalCoverUrls = staticCompositionLocalOf { CoverUrls { _, _ -> null } }

/**
 * A cover: the picture when there is one and it loads, and otherwise a quiet tile with an icon. It is
 * decoration next to a title, so screen readers skip it.
 *
 * [size] is about how large it is drawn; it picks which of the server's sizes is asked for.
 */
@Composable
fun Cover(
    reference: String?,
    size: Dp,
    modifier: Modifier = Modifier,
    shape: Shape = MaterialTheme.shapes.extraSmall,
    fallback: ImageVector = KimaIcons.Album,
) {
    val pixels = with(LocalDensity.current) { size.roundToPx() }
    val covers = LocalCoverUrls.current
    // Working out the address hashes the reference; once per cover, not on every redraw of a scrolling list.
    val url = remember(reference, pixels, covers) { reference?.takeIf { it.isNotBlank() }?.let { covers.url(it, pixels) } }
    Box(modifier.clip(shape).background(MaterialTheme.colorScheme.surfaceContainerHigh), contentAlignment = Alignment.Center) {
        Icon(fallback, contentDescription = null, tint = MaterialTheme.colorScheme.outline, modifier = Modifier.fillMaxSize(0.4f))
        if (url != null) {
            AsyncImage(model = url, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        }
    }
}
