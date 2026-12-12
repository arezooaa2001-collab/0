package com.yadnegar.notes.data

import java.util.concurrent.Executors

/**
 * One background thread for all note writes, so saves happen in the order they
 * were made (older text can never overwrite newer text).
 */
object Writer {
    private val io = Executors.newSingleThreadExecutor()

    fun run(task: () -> Unit) {
        io.execute(task)
    }

    /** Blocks (call off the main thread) until every write queued so far is on disk. */
    fun awaitPending() {
        io.submit {}.get()
    }
}
