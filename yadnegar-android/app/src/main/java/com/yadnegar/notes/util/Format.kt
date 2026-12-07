package com.yadnegar.notes.util

import android.icu.text.SimpleDateFormat
import android.icu.util.Calendar
import android.icu.util.ULocale
import java.text.NumberFormat
import java.util.Date

/** Solar Hijri (Persian calendar) dates and Persian digits. */
object Fa {
    private val persian = ULocale("fa_IR@calendar=persian")
    private val numbers = object : ThreadLocal<NumberFormat>() {
        override fun initialValue(): NumberFormat = NumberFormat.getIntegerInstance(BaseActivity.FA)
    }

    fun full(ms: Long): String =
        SimpleDateFormat("d MMMM yyyy، HH:mm", persian).format(Date(ms))

    fun short(ms: Long): String {
        val now = Calendar.getInstance(persian)
        val then = Calendar.getInstance(persian).apply { timeInMillis = ms }
        val sameYear = now.get(Calendar.YEAR) == then.get(Calendar.YEAR)
        val sameDay = sameYear && now.get(Calendar.DAY_OF_YEAR) == then.get(Calendar.DAY_OF_YEAR)
        val pattern = when {
            sameDay -> "'امروز' HH:mm"
            sameYear -> "d MMMM"
            else -> "d MMMM yyyy"
        }
        return SimpleDateFormat(pattern, persian).format(Date(ms))
    }

    fun num(n: Number): String = numbers.get()!!.format(n)

    fun dateForFile(ms: Long): String =
        SimpleDateFormat("yyyy-MM-dd", ULocale("en_US@calendar=persian")).format(Date(ms))
}
