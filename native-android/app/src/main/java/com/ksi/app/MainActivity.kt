package com.ksi.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val KsiGreen = Color(0xFF00FF66)
private val KsiBackground = Color(0xFF050A07)
private val KsiPanel = Color(0xFF0B1710)
private val KsiText = Color(0xFFF2FFF6)
private val KsiMuted = Color(0xFF9BB5A2)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(
                colorScheme = darkColorScheme(
                    primary = KsiGreen,
                    background = KsiBackground,
                    surface = KsiPanel,
                    onPrimary = Color.Black,
                    onBackground = KsiText,
                    onSurface = KsiText
                )
            ) {
                KsiNativeApp()
            }
        }
    }
}

@Composable
private fun KsiNativeApp() {
    Surface(
        modifier = Modifier.fillMaxSize(),
        color = KsiBackground
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 24.dp, vertical = 32.dp),
            verticalArrangement = Arrangement.spacedBy(20.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column {
                    Text(
                        text = "KSI",
                        color = KsiText,
                        fontSize = 34.sp,
                        fontWeight = FontWeight.Black,
                        letterSpacing = 7.sp
                    )
                    Text(
                        text = "KINETIC SYNTHESIS INTERFACE",
                        color = KsiGreen,
                        fontSize = 9.sp,
                        letterSpacing = 1.8.sp
                    )
                }
                Box(
                    modifier = Modifier
                        .background(KsiPanel, RoundedCornerShape(50))
                        .padding(horizontal = 12.dp, vertical = 8.dp)
                ) {
                    Text("NATIVE", color = KsiGreen, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(KsiPanel, RoundedCornerShape(20.dp))
                    .padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text("CENTRAL DE COMANDO", color = KsiGreen, fontSize = 11.sp, letterSpacing = 1.5.sp)
                Text(
                    "A nova base Android da KSI está pronta para receber os módulos nativos.",
                    color = KsiText,
                    fontSize = 19.sp,
                    fontWeight = FontWeight.SemiBold
                )
                Text(
                    "Esta é a fundação inicial em Kotlin e Jetpack Compose. A versão atual continua preservada durante a migração.",
                    color = KsiMuted,
                    fontSize = 13.sp,
                    lineHeight = 19.sp
                )
            }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(KsiPanel, RoundedCornerShape(16.dp))
                    .padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text("MIGRAÇÃO", color = KsiGreen, fontSize = 10.sp, letterSpacing = 1.5.sp)
                MigrationStatus("Interface Android", "Base Compose criada")
                MigrationStatus("Autenticação Supabase", "Próxima integração")
                MigrationStatus("Comandos e agentes IA", "A migrar")
                MigrationStatus("Memória e sincronização", "A migrar")
                MigrationStatus("Recursos do dispositivo", "A migrar")
            }
        }
    }
}

@Composable
private fun MigrationStatus(label: String, status: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(label, color = KsiText, fontSize = 12.sp)
        Text(status, color = KsiMuted, fontSize = 10.sp)
    }
}
