/**
 * Live updates (ADR-0079): one server-sent event stream per tab carrying ids only, fanned out across nodes through
 * PostgreSQL {@code LISTEN/NOTIFY} after commit. Nothing depends on this module.
 */
@ApplicationModule(displayName = "Live")
@NullMarked
package com.memo.live;

import org.jspecify.annotations.NullMarked;
import org.springframework.modulith.ApplicationModule;
