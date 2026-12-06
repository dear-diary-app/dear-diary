-- status-widget-push reads status_widget_devices through PostgREST as service_role, but the table
-- was never granted to service_role, so every lookup failed with 42501 and was silently skipped:
-- no widget_refresh FCM was ever sent. Grant SELECT so the send path works. Other access stays
-- behind the security-definer RPCs.
grant select on public.status_widget_devices to service_role;
