package com.memo.signature.internal

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.signature.SignableDocuments
import com.memo.signature.SignatureSubjectKind
import org.springframework.beans.factory.ObjectProvider
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The [SignableDocuments] of each subject kind (design E06 §2), found when first asked: the modules that implement the SPI
 * also call `SignatureRequests`, so they are looked up lazily rather than injected (no cycle between the beans).
 */
@Component
class SignableRegistry(
    private val all: ObjectProvider<SignableDocuments>,
) {
    private val byKind: Map<SignatureSubjectKind, SignableDocuments> by lazy {
        all
            .orderedStream()
            .toList()
            .flatMap { docs -> docs.kinds.map { it to docs } }
            .toMap()
    }

    fun of(kind: SignatureSubjectKind): SignableDocuments = byKind[kind] ?: error("no SignableDocuments for $kind")
}

/** The signed-in user acting, or null for the system. */
internal fun actorOrNull(): UUID? = (ActorContext.currentOrNull()?.actor as? Actor.User)?.userId
