-- Read only one private Android 15 QA trace. Do not upload process/layer text.
-- Probe whether all required track classes actually exist; not a gate.
SELECT 'app_touch_markers' AS kind, COUNT(*) AS n FROM slice
  JOIN thread_track ON thread_track.id=slice.track_id
  JOIN thread USING(utid) JOIN process USING(upid)
  WHERE process.name='de.madrasty.app.nativeqa' AND thread.tid=process.pid AND slice.name GLOB 'NativeG5ScrollEligibleMove:[0-9]*'
UNION ALL
SELECT 'app_vsync_markers', COUNT(*) FROM slice
  JOIN thread_track ON thread_track.id=slice.track_id
  JOIN thread USING(utid) JOIN process USING(upid)
  WHERE process.name='de.madrasty.app.nativeqa' AND thread.tid=process.pid
    AND slice.name GLOB 'Choreographer#doFrame [0-9]*'
UNION ALL
SELECT 'app_actual_surface_timeline', COUNT(*) FROM actual_frame_timeline_slice
  JOIN process USING(upid)
  WHERE process.name='de.madrasty.app.nativeqa'
    AND actual_frame_timeline_slice.layer_name IS NOT NULL
    AND dur>0
UNION ALL
SELECT 'display_actual_compositor_timeline', COUNT(*) FROM actual_frame_timeline_slice
  JOIN process USING(upid)
  WHERE process.name IN ('surfaceflinger','/system/bin/surfaceflinger')
    AND dur>0
UNION ALL
SELECT 'critical_trace_loss_notices', COUNT(*) FROM stats
  WHERE value>0 AND (
    severity='error' OR name IN ('traced_buf_trace_writer_packet_loss','traced_buf_chunks_discarded','traced_buf_write_wrap_count')
  );
