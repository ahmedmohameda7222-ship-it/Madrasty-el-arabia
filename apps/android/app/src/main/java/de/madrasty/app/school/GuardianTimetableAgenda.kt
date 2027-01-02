package de.madrasty.app.school

import org.json.JSONObject

/** Order only actual server-returned rows; non-teaching and substitute flags remain intact. */
internal fun guardianTimetableGroups(rows:List<JSONObject>):Map<String,List<JSONObject>> =
    rows.sortedWith(compareBy<JSONObject>{it.getString("date")}
        .thenBy{it.getInt("start")}.thenBy{it.getInt("end")}.thenBy{it.getString("id")})
        .groupBy{it.getString("date")}
