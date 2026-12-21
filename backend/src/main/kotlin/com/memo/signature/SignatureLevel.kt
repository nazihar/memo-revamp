package com.memo.signature

/** How far a signature goes (ADR-0077): Phase 5 signs PAdES B-B; B-T and higher come with the CA and TSA work. */
enum class SignatureLevel {
    PADES_B_B,
}
