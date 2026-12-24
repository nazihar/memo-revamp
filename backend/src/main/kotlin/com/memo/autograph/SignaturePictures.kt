package com.memo.autograph

import org.springframework.http.CacheControl
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity

/** How every endpoint answers with a signature's picture: an inert PNG, never cached outside the page, or 404. */
object SignaturePictures {
    fun response(png: ByteArray?): ResponseEntity<ByteArray> =
        if (png == null) {
            ResponseEntity.notFound().build()
        } else {
            ResponseEntity
                .ok()
                .contentType(MediaType.IMAGE_PNG)
                .cacheControl(CacheControl.noStore())
                .header("X-Content-Type-Options", "nosniff")
                .header("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; sandbox")
                .header("Cross-Origin-Resource-Policy", "same-origin")
                .body(png)
        }
}
