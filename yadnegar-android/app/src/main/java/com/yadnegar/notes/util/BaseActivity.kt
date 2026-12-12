package com.yadnegar.notes.util

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.widget.Toast
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import com.yadnegar.notes.R
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.util.Locale

/** Every screen is Persian and right-to-left, whatever the phone's language is. */
open class BaseActivity : AppCompatActivity() {

    private var pendingGalleryFile: File? = null
    private val storagePermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            val f = pendingGalleryFile
            pendingGalleryFile = null
            if (granted && f != null) saveToGallery(f)
            else if (!granted) toast(R.string.gallery_failed)
        }

    override fun attachBaseContext(newBase: Context) {
        val config = Configuration(newBase.resources.configuration)
        config.setLocale(FA)
        config.setLayoutDirection(FA)
        super.attachBaseContext(newBase.createConfigurationContext(config))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
    }

    fun toast(res: Int) = Toast.makeText(this, res, Toast.LENGTH_SHORT).show()
    fun toast(text: String) = Toast.makeText(this, text, Toast.LENGTH_SHORT).show()

    /** Copies a picture to the phone gallery, asking for storage access on Android 9 and older. */
    fun saveToGallery(file: File) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.WRITE_EXTERNAL_STORAGE) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            pendingGalleryFile = file
            storagePermission.launch(Manifest.permission.WRITE_EXTERNAL_STORAGE)
            return
        }
        lifecycleScope.launch {
            val ok = withContext(Dispatchers.IO) { Share.toGallery(this@BaseActivity, file) }
            toast(if (ok) R.string.saved_to_gallery else R.string.gallery_failed)
        }
    }

    companion object {
        val FA: Locale = Locale.forLanguageTag("fa-IR")
    }
}
