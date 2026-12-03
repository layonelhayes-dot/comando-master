package com.ksi.generated

import android.app.Activity
import android.os.Bundle
import android.view.Gravity
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Minimal native Android entry point. This template intentionally uses Android Views,
 * not WebView, React, Capacitor or a remote website.
 */
class MainActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(32, 32, 32, 32)
        }
        root.addView(TextView(this).apply {
            text = getString(R.string.app_name)
            textSize = 28f
            gravity = Gravity.CENTER
        })
        root.addView(TextView(this).apply {
            text = "Aplicativo Android nativo criado com o KSIC."
            textSize = 16f
            gravity = Gravity.CENTER
            setPadding(0, 16, 0, 0)
        })
        setContentView(root)
    }
}
