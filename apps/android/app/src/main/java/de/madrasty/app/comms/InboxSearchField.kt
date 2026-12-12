package de.madrasty.app.comms

import androidx.compose.runtime.Composable
import de.madrasty.app.R
import de.madrasty.app.ui.SchoolSearchField

/** Existing Inbox query entry with the shared, localized no-submit Clear. */
@Composable
internal fun InboxSearchField(value: String, onChange: (String) -> Unit) {
    SchoolSearchField(R.string.chat_search_inbox,value,{onChange(it.take(120))},placeholderOnly=true)
}
