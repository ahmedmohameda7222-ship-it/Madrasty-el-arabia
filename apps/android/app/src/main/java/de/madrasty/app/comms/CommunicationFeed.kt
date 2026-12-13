package de.madrasty.app.comms

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import de.madrasty.app.ui.PolishGroup
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.style.TextOverflow
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.api.decodeData
import org.json.JSONObject
import de.madrasty.app.academics.academicPages
import de.madrasty.app.academics.academicRead
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.isolate

@Composable
internal fun CommunicationFeed(model:IdentityViewModel,persona:Persona,broadcasts:()->Unit,news:()->Unit,newNews:()->Unit){
    val language=if(LocalContext.current.resources.configuration.locales[0].language=="de")"de" else "ar"
    var filter by remember{mutableStateOf("all")}
    var refresh by remember{mutableStateOf(0)}
    var manage by remember{mutableStateOf(false)}
    if(persona!=Persona.Guardian){
        val options=academicRead("/school/publishing-options",refresh){decodeData(model.schoolRequest(it)){it as JSONObject}.data}
        val data=(options as? AsyncState.Ready)?.content
        val classes=data?.optJSONArray("classes")
        val canWrite=data?.optBoolean("schoolWide")==true||(classes!=null&&(0 until classes.length()).any{classes.getJSONObject(it).optBoolean("canWrite")})
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.End,verticalAlignment=Alignment.CenterVertically){
            if(canWrite)Box{
                // Resolve resources in the owning interface locale; the popup
                // is a separate Android window with its own default resources.
                val newNewsLabel=stringResource(R.string.publish_new_news)
                val broadcastsLabel=stringResource(R.string.broadcast_title)
                val managedLabel=stringResource(R.string.publish_managed)
                IconButton(onClick={manage=true},modifier=Modifier.size(48.dp)){
                    Icon(painterResource(R.drawable.ic_comms_add),contentDescription=stringResource(R.string.comms_manage))
                }
                DropdownMenu(expanded=manage,onDismissRequest={manage=false}){
                    DropdownMenuItem(text={Text(newNewsLabel)},onClick={manage=false;newNews()})
                    DropdownMenuItem(text={Text(broadcastsLabel)},onClick={manage=false;broadcasts()})
                    DropdownMenuItem(text={Text(managedLabel)},onClick={manage=false;news()})
                }
            }
            IconButton(onClick={refresh++},modifier=Modifier.size(48.dp)){
                Icon(painterResource(R.drawable.ic_comms_retry),contentDescription=stringResource(R.string.broadcast_refresh))
            }
        }
    }
    FlowRow(horizontalArrangement=Arrangement.spacedBy(4.dp)){
        for((key,label) in listOf("all" to R.string.directory_all,"announcement" to R.string.broadcast_title,"news" to R.string.school_news)){
            FilterChip(filter==key,onClick={filter=key},label={Text(stringResource(label))})
        }
    }
    if(persona==Persona.Guardian)TextButton(onClick={refresh++}){Text(stringResource(R.string.broadcast_refresh))}
    academicPages(model,"/comms/feed?limit=25&locale=$language&filter=$filter",refresh+model.attendanceNetworkRevision){items->
        for(item in items)key(item.getString("kind")+item.getString("id")){
            var expanded by remember{mutableStateOf(false)}
            val body=item.getString("body")
            val date=Instant.parse(item.getString("publishedAt")).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(LocalConfiguration.current.locales[0]))
            PolishGroup {
            Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
            Text(stringResource(if(item.getString("kind")=="news")R.string.school_news else R.string.broadcast_title)+" · "+isolate(date),style=MaterialTheme.typography.labelMedium,color=MaterialTheme.colorScheme.primary)
            Text(isolate(item.getString("title")),style=MaterialTheme.typography.titleMedium)
            Text(isolate(body),maxLines=if(expanded||body.length<=280)Int.MAX_VALUE else 4,overflow=TextOverflow.Ellipsis,style=MaterialTheme.typography.bodyMedium)
            if(body.length>280)TextButton(onClick={expanded=!expanded}){Text(stringResource(if(expanded)R.string.comms_read_less else R.string.comms_read_more))}
            }
            }
        }
    }
}
