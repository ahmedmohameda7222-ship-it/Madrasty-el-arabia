package de.madrasty.app.school

import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.Persona
import java.security.MessageDigest

@Composable
internal fun HomeGuide(model:IdentityViewModel){
    val actor=model.session?.actor?:return
    val context=LocalContext.current.applicationContext
    val prefs=remember(context){context.getSharedPreferences("madrasty-home-guide",Context.MODE_PRIVATE)}
    val key=remember(actor.accountId,actor.persona){
        val digest=MessageDigest.getInstance("SHA-256").digest("home-guide-v1:${actor.accountId}/${actor.persona.name}".toByteArray(Charsets.UTF_8))
        digest.joinToString(""){ "%02x".format(it.toInt() and 0xff) }
    }
    var expanded by remember(actor){mutableStateOf(!prefs.getBoolean(key,false))}
    val steps=when(actor.persona){
        Persona.Admin->listOf(R.string.home_guide_admin_1,R.string.home_guide_admin_2,R.string.home_guide_admin_3)
        Persona.Teacher->listOf(R.string.home_guide_teacher_1,R.string.home_guide_teacher_2,R.string.home_guide_teacher_3)
        Persona.Guardian->listOf(R.string.home_guide_guardian_1,R.string.home_guide_guardian_2,R.string.home_guide_guardian_3)
    }
    Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(8.dp)){
        Text(stringResource(R.string.home_guide_title),modifier=Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
        if(expanded){
            steps.forEach { Text(stringResource(it),style=MaterialTheme.typography.bodyMedium) }
            TextButton(onClick={prefs.edit().putBoolean(key,true).apply();expanded=false},modifier=Modifier.heightIn(min=48.dp)){
                Text(stringResource(R.string.home_guide_hide))
            }
        }else TextButton(onClick={expanded=true},modifier=Modifier.heightIn(min=48.dp)){
            Text(stringResource(R.string.home_guide_show))
        }
    }
}
