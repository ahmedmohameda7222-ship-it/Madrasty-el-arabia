package de.madrasty.app.academics
import de.madrasty.app.R
internal fun homeworkSubmissionLabel(state:String?)=when(state){
 "received"->R.string.gradebook_submission_received
 "not_received"->R.string.gradebook_submission_missing
 else->R.string.homework_submission_unknown
}
