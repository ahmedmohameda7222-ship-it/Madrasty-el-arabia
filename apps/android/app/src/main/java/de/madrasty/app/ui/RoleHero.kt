package de.madrasty.app.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import de.madrasty.app.R

@Composable
fun RoleHero(persona: Persona, title: String, detail: String, action: String, actionEnabled:Boolean=true,onAction: () -> Unit) =
    RoleHeroContent(persona,title,detail,action,emptyList(),false,onAction,actionEnabled=actionEnabled)

@Composable
fun AdminRoleHero(title:String,detail:String,action:String,highlights:List<String>,onAction:()->Unit,
    actionModifier:Modifier=Modifier,actionEnabled:Boolean=true,primaryMetric:Boolean=false) =
    RoleHeroContent(Persona.Admin,title,detail,action,highlights,true,onAction,
        actionModifier=actionModifier,actionEnabled=actionEnabled,primaryMetric=primaryMetric)

@Composable
internal fun GuardianRoleHero(title: String, detail: String, action: String, choices: List<ScopeOption>, selectedId: String,
    choose:(String)->Unit,actionEnabled:Boolean=true,pickerEnabled:Boolean=true,onAction:()->Unit) =
    RoleHeroContent(Persona.Guardian,title,detail,action,emptyList(),false,onAction,actionEnabled=actionEnabled) {
        GuardianHomeChildPicker(choices,selectedId,title,enabled=pickerEnabled,choose=choose)
    }

@Composable
private fun RoleHeroContent(persona: Persona, title: String, detail: String, action: String,
    highlights:List<String>, emphasizeDetail:Boolean,onAction: () -> Unit,actionModifier:Modifier=Modifier,actionEnabled:Boolean=true,primaryMetric:Boolean=false,titleContent: (@Composable () -> Unit)? = null) {
    val colors = MaterialTheme.colorScheme
    val artwork = when (persona) {
        Persona.Admin -> R.drawable.notebook_admin
        Persona.Teacher -> R.drawable.notebook_teacher
        Persona.Guardian -> R.drawable.notebook_guardian
    }
    Row(
        Modifier.fillMaxWidth().background(colors.primary, RoundedCornerShape(24.dp)).padding(20.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        CompositionLocalProvider(LocalContentColor provides colors.onPrimary) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (titleContent != null) titleContent() else Text(title, Modifier.semantics { heading() }, style = MaterialTheme.typography.titleLarge)
                Text(detail,style=when{
                    primaryMetric->MaterialTheme.typography.displaySmall.copy(fontFeatureSettings="tnum")
                    emphasizeDetail->MaterialTheme.typography.titleLarge
                    else->MaterialTheme.typography.bodyLarge
                })
                highlights.forEach{Text(it,style=MaterialTheme.typography.bodyMedium)}
                Button(
                    onClick = onAction,
                    modifier=actionModifier,
                    enabled=actionEnabled,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = colors.surface,
                        contentColor = colors.onSurface,
                    ),
                ) { Text(action) }
            }
        }
        if (LocalDensity.current.fontScale < 1.5f) Image(painterResource(artwork), null, Modifier.width(94.dp))
    }
}
